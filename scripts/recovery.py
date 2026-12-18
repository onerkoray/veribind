"""Exercise backup and restore on disposable databases, independent of configured workspaces."""

import argparse
import os
import secrets
import socket
import sqlite3
import subprocess
from contextlib import closing, contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from fastapi.testclient import TestClient

from team.api import app
from team.storage import bootstrap, migrate


@contextmanager
def pair(tmp, pg):
    if not pg:
        src, dst = tmp / "source.sqlite", tmp / "restored.sqlite"

        def copy_sqlite():
            with closing(sqlite3.connect(src)) as a, closing(sqlite3.connect(dst)) as b:
                a.backup(b)
                assert b.execute("PRAGMA integrity_check").fetchone() == ("ok",)
                assert not b.execute("PRAGMA foreign_key_check").fetchall()

        yield str(src), str(dst), copy_sqlite
        return
    # A disposable loopback-only cluster. Never consume operator connection variables.
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    for key in tuple(os.environ):
        if key.startswith("PG"):
            del os.environ[key]
    os.environ["PGPASSWORD"] = secrets.token_urlsafe(32)
    pw = tmp / "credential"
    pw.write_text(os.environ["PGPASSWORD"] + "\n")
    root = tmp / "pg"

    def run(*cmd):
        subprocess.run(
            list(map(str, cmd)), check=True, timeout=60, stdout=subprocess.DEVNULL
        )

    run(
        "initdb",
        "-D",
        root,
        "--no-locale",
        "--encoding=UTF8",
        "-A",
        "scram-sha-256",
        "--pwfile",
        pw,
        "-U",
        "vb",
    )
    pw.unlink()
    run(
        "pg_ctl",
        "-D",
        root,
        "-l",
        tmp / "log",
        "-o",
        f"-h 127.0.0.1 -k '' -p {port}",
        "start",
    )
    try:
        dsn = f"postgresql://vb@127.0.0.1:{port}/{{db}}"
        src = dsn.format(db="postgres")
        dst = dsn.format(db="restored")

        def copy_pg():
            run("pg_dump", "-Fc", "-f", tmp / "snapshot", src)
            run("createdb", "-h", "127.0.0.1", "-p", port, "-U", "vb", "restored")
            run(
                "pg_restore",
                "--exit-on-error",
                "--single-transaction",
                "-d",
                dst,
                tmp / "snapshot",
            )

        yield src, dst, copy_pg
    finally:
        run("pg_ctl", "-D", root, "-m", "fast", "stop")


def drill(pg):
    panel = Path("examples/us-brief/panel.json").read_text(encoding="utf8")
    with (
        patch.dict(os.environ),
        TemporaryDirectory() as directory,
        pair(Path(directory), pg) as (src, dst, copy),
    ):
        os.environ["VERIBIND_DB"] = src
        team = bootstrap("Disposable", "Reviewer")
        root = "/v1/workspaces/" + team["workspace"]["id"]
        headers = {"Authorization": "Bearer " + team["owner"]["token"]}

        def call(method, path, code=200, **kw):
            response = client.request(method, root + path, headers=headers, **kw)
            assert response.status_code == code, (path, response.status_code)
            return response.json()

        with TestClient(app) as client:
            key = call("POST", "/reports", json={"panel": panel})["digest"]
            path = "/reports/" + key
            decision = path + "/claims/cost_gap"
            body = {"revision": 0, "status": "escalated", "note": "Kontrol · June"}
            call("PUT", decision, json=body)
            report = call("GET", path)
            events = call("GET", "/audit")
            assert call("GET", "/audit/verify")["valid"]
        copy()
        os.environ["VERIBIND_DB"] = dst
        migrate()
        with TestClient(app) as client:
            assert call("GET", path) == report
            assert call("GET", "/audit") == events
            assert call("GET", "/audit/verify")["valid"]
            call("PUT", decision, 409, json=body)
            updated = call(
                "PUT", decision, json={**body, "revision": 1, "status": "reviewed"}
            )
            assert updated["revision"] == 2 and call("GET", "/audit/verify")["valid"]
        os.environ["VERIBIND_DB"] = src
        with TestClient(app) as client:
            assert call("GET", path) == report
    print(
        "PostgreSQL" if pg else "SQLite",
        "restore, history, conflict, new decision and source isolation passed",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--postgres",
        action="store_true",
        help="Requires local PostgreSQL tools on PATH",
    )
    drill(parser.parse_args().postgres)
