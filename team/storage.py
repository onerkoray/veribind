"""Workspace transactions shared by the API, administration CLI and outbox worker."""

import hashlib
import json
import os
import secrets
import sqlite3
import time
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS vb_spaces (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, seq INTEGER NOT NULL, head TEXT NOT NULL, channels TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS vb_people (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, digest TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS vb_expiry (
 person TEXT PRIMARY KEY REFERENCES vb_people(id), expires BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS vb_members (
 space TEXT REFERENCES vb_spaces(id), person TEXT REFERENCES vb_people(id),
 role TEXT NOT NULL CHECK(role IN ('admin','editor','reviewer','viewer')), PRIMARY KEY(space,person));
CREATE TABLE IF NOT EXISTS vb_reports (
 space TEXT REFERENCES vb_spaces(id), digest TEXT NOT NULL, title TEXT NOT NULL, created TEXT NOT NULL,
 actor TEXT NOT NULL, panel TEXT NOT NULL, result TEXT NOT NULL, attention INTEGER NOT NULL,
 PRIMARY KEY(space,digest));
CREATE TABLE IF NOT EXISTS vb_decisions (
 space TEXT, report TEXT, claim TEXT, revision INTEGER NOT NULL, status TEXT NOT NULL,
 note TEXT NOT NULL, actor TEXT NOT NULL, updated TEXT NOT NULL,
 FOREIGN KEY(space,report) REFERENCES vb_reports(space,digest), PRIMARY KEY(space,report,claim));
CREATE TABLE IF NOT EXISTS vb_events (
 space TEXT REFERENCES vb_spaces(id), seq INTEGER, actor TEXT NOT NULL, at_time TEXT NOT NULL,
 kind TEXT NOT NULL, data TEXT NOT NULL, prev TEXT NOT NULL, digest TEXT NOT NULL, PRIMARY KEY(space,seq));
CREATE TABLE IF NOT EXISTS vb_jobs (
 id TEXT PRIMARY KEY, space TEXT REFERENCES vb_spaces(id), channel TEXT NOT NULL,
 payload TEXT NOT NULL, state TEXT NOT NULL, attempts INTEGER NOT NULL, due BIGINT NOT NULL,
 lease TEXT NOT NULL, updated TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS vb_ready ON vb_jobs(state,due);
CREATE INDEX IF NOT EXISTS vb_by_space ON vb_jobs(space,updated);
"""


def uid():
    return str(uuid.uuid4())


def now():
    return datetime.now(timezone.utc).isoformat(timespec="microseconds")


def packed(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":"))


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def token():
    return "vb_" + secrets.token_urlsafe(32)


class Session:
    def __init__(self):
        db = os.getenv("VERIBIND_DB", "veribind-team.sqlite")
        self.pg = db.startswith(("postgresql://", "postgres://"))
        if self.pg:
            import psycopg
            from psycopg.rows import dict_row

            self.conn = psycopg.connect(db, row_factory=dict_row, connect_timeout=5)
        else:
            self.conn = sqlite3.connect(Path(db), timeout=15)
            self.conn.row_factory = sqlite3.Row
            self.conn.execute("PRAGMA foreign_keys=ON")

    def run(self, q, *args):
        return self.conn.execute(q.replace("?", "%s") if self.pg else q, args)

    def one(self, q, *args):
        r = self.run(q, *args).fetchone()
        return dict(r) if r else None

    def all(self, q, *args):
        return [dict(r) for r in self.run(q, *args)]

    def lock(self, ws):
        self.one("SELECT id FROM vb_spaces WHERE id=?" + (" FOR UPDATE" if self.pg else ""), ws)


@contextmanager
def transaction(write=False):
    s = Session()
    try:
        if not s.pg:
            s.run("BEGIN IMMEDIATE" if write else "BEGIN")
        elif not write:
            s.run("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        yield s
        s.conn.commit()
    except BaseException:
        s.conn.rollback()
        raise
    finally:
        s.conn.close()


def migrate():
    days = token_days()
    with transaction(True) as s:
        if s.pg:
            s.run("SELECT pg_advisory_xact_lock(5592316)")
        for statement in SCHEMA.split(";"):
            if statement.strip():
                s.run(statement)
        # Backfill legacy credentials once. Restarting must not extend a deadline.
        s.run(
            "INSERT INTO vb_expiry SELECT id, ? FROM vb_people WHERE true ON CONFLICT(person) DO NOTHING",
            int(time.time()) + days * 86400,
        )


def record(s, ws, actor, kind, details):
    # Writers hold the workspace row lock for the entire mutation.
    space = s.one("SELECT seq,head FROM vb_spaces WHERE id=?", ws)
    item = dict(
        space=ws,
        seq=space["seq"] + 1,
        actor=actor,
        at_time=now(),
        kind=kind,
        data=packed(details),
        prev=space["head"],
    )
    fingerprint = digest(packed(item))
    s.run("INSERT INTO vb_events VALUES (?,?,?,?,?,?,?,?)", *item.values(), fingerprint)
    s.run("UPDATE vb_spaces SET seq=?,head=? WHERE id=?", item["seq"], fingerprint, ws)


def integrity(s, ws):
    seq, prev = 0, "0" * 64
    for raw in s.run("SELECT * FROM vb_events WHERE space=? ORDER BY seq", ws):
        item = dict(raw)
        seq += 1
        stored = item.pop("digest")
        if item["seq"] != seq or item["prev"] != prev or stored != digest(packed(item)):
            return dict(valid=False, first_bad=seq)
        prev = stored
    current = s.one("SELECT seq,head FROM vb_spaces WHERE id=?", ws)
    return dict(valid=current == dict(seq=seq, head=prev), events=seq, head=prev)


def token_days():
    days = int(os.getenv("VERIBIND_TOKEN_DAYS", "30"))
    if not 1 <= days <= 365:
        raise ValueError("VERIBIND_TOKEN_DAYS must be between 1 and 365")
    return days


def renew(s, person):
    deadline = int(time.time()) + token_days() * 86400
    s.run(
        "INSERT INTO vb_expiry VALUES (?,?) ON CONFLICT(person) DO UPDATE SET expires=excluded.expires",
        person,
        deadline,
    )
    return deadline


def replace_token(s, person, old_digest):
    key = token()
    changed = s.run(
        "UPDATE vb_people SET digest=? WHERE id=? AND digest=?", digest(key), person, old_digest
    )
    if changed.rowcount != 1:
        raise ValueError("Credential already changed")
    renew(s, person)
    return key


def recover(person):
    with transaction(True) as s:
        old = s.one("SELECT digest FROM vb_people WHERE id=?", person)
        if not old:
            raise ValueError("Unknown person")
        key = replace_token(s, person, old["digest"])
        for item in s.all("SELECT space FROM vb_members WHERE person=? ORDER BY space", person):
            s.lock(item["space"])
            record(
                s,
                item["space"],
                person,
                "credential.operator_reset",
                {"initiator": "database operator"},
            )
        return {"id": person, "token": key}


def create_person(s, name):
    person, key = uid(), token()
    s.run("INSERT INTO vb_people VALUES (?,?,?)", person, name, digest(key))
    renew(s, person)
    return dict(id=person, name=name, token=key)


def create_workspace(s, name, owner):
    ws = uid()
    s.run("INSERT INTO vb_spaces VALUES (?,?,0,?,'[]')", ws, name, "0" * 64)
    s.run("INSERT INTO vb_members VALUES (?,?,'admin')", ws, owner)
    record(s, ws, owner, "workspace.created", dict(name=name))
    return dict(id=ws, name=name, role="admin")


def bootstrap(name, owner):
    migrate()
    with transaction(True) as s:
        person = create_person(s, owner)
        return dict(workspace=create_workspace(s, name, person["id"]), owner=person)
