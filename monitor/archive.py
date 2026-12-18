"""Append-only polling ledger. Only the Rust verifier decides support."""

import copy
import hashlib
import json
import sqlite3
import subprocess
import tempfile
from datetime import date, datetime, timezone
from pathlib import Path

from .providers import Problem, fetch, number, observe, require, validate

ROOT = Path(__file__).resolve().parents[1]
CLI = ROOT / "dist/veribind-files.cjs"


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def sha(text):
    return hashlib.sha256(text.encode()).hexdigest()


def graph(bundle):
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "state.json"
        path.write_text(encode(bundle), encoding="utf8")
        r = subprocess.run(["node", CLI, "--base", path, "--lineage"], capture_output=True, timeout=60)
        require(r.returncode == 0, "panel or evidence rejected by verifier. Check v2 limits and build")
        return json.loads(r.stdout)


def read_job(path, mode):
    require(path.stat().st_size <= 65536, "job exceeds 64 KiB")
    job = json.loads(path.read_bytes())
    require(set(job) == {"version", "feeds", "base"} and job["version"] == 1, "expected job v1")
    file = path.parent / job["base"]
    require(file.stat().st_size <= 1048576, "base exceeds 1 MiB")
    text = file.read_bytes().decode("utf8")
    base = json.loads(text)
    require(base["version"] == 2, "expected v2 panel")
    feeds = job["feeds"]
    require(set(feeds) == {s["id"] for s in base["series"]}, "map every series exactly once")
    for s in base["series"]:
        spec = feeds[s["id"]]
        validate(spec, base["period"])
        require(spec["unit"] == s["unit"], "unit mismatch")
        require(
            (spec["provider"] == "alfred") == (mode == "vintage"),
            "use --vintage with an ALFRED-only job",
        )
    for src in base["sources"]:
        require(src["releases"][-1]["date"] <= base["as_of"], "remove future releases before polling")
    return dict(
        mode=mode, feeds=feeds, initial=dict(veribind_import=1, panel=text, digest=sha(text), cells={})
    )


def connect(path):
    db = sqlite3.connect(path, timeout=15)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA trusted_schema=OFF")
    app_id = db.execute("PRAGMA application_id").fetchone()[0]
    if app_id != 0x56424D34:
        if app_id or db.execute("SELECT 1 FROM sqlite_schema LIMIT 1").fetchone():
            db.close()
            raise Problem("expected a dedicated Veribind monitor database")
        db.execute("PRAGMA application_id=0x56424D34")
    db.executescript("""
    CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY CHECK(id=1),job TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS states(id TEXT PRIMARY KEY, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS runs(seq INTEGER PRIMARY KEY,body TEXT NOT NULL,hash TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS acknowledgements(alert TEXT PRIMARY KEY,stamp TEXT NOT NULL);
    """)
    return db


def put(db, obj):
    data = encode(obj)
    key = sha(data)
    db.execute("INSERT OR IGNORE INTO states VALUES (?,?)", (key, data))
    return key


def get(db, key):
    row = db.execute("SELECT body FROM states WHERE id=?", (key,)).fetchone()
    require(row and sha(row[0]) == key, "state digest mismatch")
    return json.loads(row[0])


def settings(db):
    row = db.execute("SELECT job FROM settings").fetchone()
    require(row, "empty archive")
    return json.loads(row[0])


def head(db, job):
    last = db.execute("SELECT * FROM runs ORDER BY seq DESC LIMIT 1").fetchone()
    if last:
        run = json.loads(last["body"])
        require(sha(last["body"]) == last["hash"] and run["seq"] == last["seq"], "damaged archive head")
        return last["seq"], last["hash"], run["state"], run["through"]
    return 0, sha(encode(job)), sha(encode(job["initial"])), json.loads(job["initial"]["panel"])["as_of"]


def initialize(db, job):
    if not db.execute("SELECT 1 FROM settings").fetchone():
        graph(job["initial"])
        with db:
            db.execute("INSERT OR IGNORE INTO settings VALUES (1,?)", (encode(job),))
            put(db, job["initial"])
    require(settings(db) == job, "archive belongs to another base, feed selection or mode")


def update(bundle, job, day, proofs):
    """Compare complete sets. Keep earlier same-day states in the ledger."""
    panel = json.loads(bundle["panel"])
    initial = json.loads(job["initial"]["panel"])
    cells = copy.deepcopy(bundle["cells"])
    changed = []
    for source in panel["sources"]:
        sid = source["id"]
        releases = source["releases"]
        prev = releases[-1]
        ids = sorted(s["id"] for s in panel["series"] if s["source"] == sid)
        previous = {x["id"]: number(x["value"]) for x in prev["observations"]}
        diff = [k for k in ids if previous.get(k) != proofs[k]["value"]]
        if not diff:
            continue
        changed.extend(diff)
        if prev["date"] == day:
            seed = next(s for s in initial["sources"] if s["id"] == sid)
            require(
                seed["releases"][-1]["date"] < day, "cannot overwrite the baseline on its release day"
            )
            releases.pop()
        require(releases[-1]["date"] < day, "capture precedes last stored release")
        for k in ids:
            x = proofs[k]
            cells[f"{sid}/{day}/{k}"] = dict(
                file=x["provider"] + " · " + job["mode"],
                format="API",
                sha256=x["sha256"],
                where=x["where"] + " · " + panel["period"],
                raw=x["value"],
            )
        label = {"capture": "Observed UTC", "vintage": "ALFRED as of", "demo": "Example release"}[
            job["mode"]
        ]
        releases.append(
            dict(
                date=day,
                label=label + " " + day,
                source="Veribind " + job["mode"] + " " + sha(encode({k: proofs[k] for k in ids})),
                observations=[dict(id=k, value=proofs[k]["value"]) for k in ids],
            )
        )
    if not changed:
        return bundle, [], []
    panel["as_of"] = day
    text = encode(panel)
    state = dict(veribind_import=1, panel=text, digest=sha(text), cells=cells)
    old, new = graph(bundle), graph(state)

    def latest(g):
        return {x["claim"]: x for x in g["evaluations"]}

    before, after = latest(old), latest(new)
    alerts = []
    for c in panel["claims"]:
        i = c["id"]
        a, b = before[i], after[i]
        touched = sorted(set(b["reads"]) & set(changed))
        if not touched:
            continue
        if a["status"] != b["status"]:
            kind = {
                "supported": "support_gained",
                "contradicted": "support_lost",
                "insufficient_evidence": "evidence_gap",
            }[b["status"]]
            if a["status"] == "insufficient_evidence":
                kind = "evidence_available"
        elif b["exact"] is None:
            kind = "evidence_gap"
        else:
            kind = "value_changed" if a["exact"] != b["exact"] else "offset"
        alerts.append(
            dict(
                claim=i,
                document=c["document"],
                line=c["line"],
                kind=kind,
                inputs=touched,
                before=a["value"],
                after=b["value"],
                prior=a["status"],
                status=b["status"],
            )
        )
    return state, sorted(changed), alerts


def collect(db, job, vintage=None, transport=fetch, clock=now):
    initialize(db, job)
    seq, prev, key, through = head(db, job)
    state = get(db, key)
    started = clock()
    day = vintage or started[:10]
    require(
        date.fromisoformat(day).isoformat() == day and through <= day <= started[:10],
        "expected a nondecreasing capture date through today",
    )
    require((job["mode"] == "capture") == (vintage is None), "date override forbidden for live captures")
    proofs = {}
    period = json.loads(state["panel"])["period"]
    run = dict(
        seq=seq + 1,
        previous=prev,
        day=day,
        through=through,
        state=key,
        started=started,
        changes=[],
        alerts=[],
        observations={},
        status="failed",
    )
    try:
        for k, s in sorted(job["feeds"].items()):
            try:
                proofs[k] = observe(s, period, vintage, transport)
            except Problem as e:
                raise Problem(f"{k} ({s['provider']}) · {e}") from None
        if not vintage:
            require(clock()[:10] == day, "collection crossed UTC midnight, retry")
        updated, changed, alerts = update(state, job, day, proofs)
        run.update(
            status="revised" if changed else "unchanged",
            through=day,
            observations=proofs,
            changes=changed,
            alerts=alerts,
        )
    except Problem as exc:
        run["error"] = str(exc)
        updated = state
    run["finished"] = clock()
    with db:
        db.execute("BEGIN IMMEDIATE")
        require(head(db, job)[1] == prev, "concurrent update, retry")
        run["state"] = put(db, updated)
        body = encode(run)
        db.execute("INSERT INTO runs VALUES(?,?,?)", (seq + 1, body, sha(body)))
    return run


def events(db, upto=None):
    for row in db.execute("SELECT * FROM runs WHERE seq<=? ORDER BY seq DESC", (upto or 2**62,)):
        require(sha(row["body"]) == row["hash"], "damaged event")
        yield json.loads(row["body"])


def inbox(db, upto=None, minimum=1):
    ack = dict(db.execute("SELECT alert,stamp FROM acknowledgements"))
    for run in events(db, upto):
        if run["seq"] < minimum:
            break
        for a in run["alerts"]:
            ref = str(run["seq"]) + "/" + a["claim"]
            yield dict(a, id=ref, day=run["day"], ack=ack.get(ref))


def acknowledge(db, ref):
    require(any(a["id"] == ref for a in inbox(db)), "unknown alert")
    with db:
        db.execute("INSERT OR IGNORE INTO acknowledgements VALUES(?,?)", (ref, now()))


def export(db, upto=None):
    job = settings(db)
    recent = []
    for r in events(db, upto):
        recent.append(r)
        if len(recent) == 30:
            break
    require(recent and (upto is None or recent[0]["seq"] == upto), "no such run")
    state = get(db, recent[0]["state"])
    alerts = list(inbox(db, upto, recent[-1]["seq"]))
    return dict(
        state,
        monitor=dict(version=1, mode=job["mode"], digest=state["digest"], runs=recent, alerts=alerts),
    )


def verify(db):
    job = settings(db)
    state = job["initial"]
    graph(state)
    prev = sha(encode(job))
    through = json.loads(state["panel"])["as_of"]
    seq = 0
    for row in db.execute("SELECT * FROM runs ORDER BY seq"):
        seq += 1
        run = json.loads(row["body"])
        require(
            run["seq"] == seq == row["seq"]
            and run["previous"] == prev
            and sha(row["body"]) == row["hash"],
            "broken ledger link",
        )
        require(through <= run["day"], "out of order events")
        if run["status"] == "failed":
            changes, alerts = [], []
            require(not run["observations"] and "error" in run, "invalid failure")
        else:
            require(set(run["observations"]) == set(job["feeds"]), "incomplete observation set")
            state, changes, alerts = update(state, job, run["day"], run["observations"])
            require(run["status"] == ("revised" if changes else "unchanged"), "status mismatch")
            through = run["day"]
        require(
            (changes, alerts, state, through)
            == (run["changes"], run["alerts"], get(db, run["state"]), run["through"]),
            "replay mismatch",
        )
        prev = row["hash"]
    return dict(verified=seq, head=prev, through=through)
