"""Local administration, collector bridge and outbox drain."""

import argparse
import json
import os
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit
from uuid import UUID

from .storage import bootstrap, digest, migrate, packed


def push(path, ws):
    import httpx

    base = os.environ.get("VERIBIND_URL", "http://127.0.0.1:8080").rstrip("/")
    url = urlsplit(base)
    if (
        url.username
        or url.password
        or url.query
        or url.fragment
        or not (
            url.scheme == "https"
            or url.scheme == "http"
            and url.hostname in ("127.0.0.1", "localhost", "::1")
        )
    ):
        raise ValueError("Use HTTPS or loopback HTTP")
    if path.stat().st_size > 16 * 1024 * 1024:
        raise ValueError("File too large")
    raw = path.read_bytes().decode("utf8")
    obj = json.loads(raw)
    if obj.get("veribind_import") == 1:
        raw = obj["panel"]
        if digest(raw) != obj["digest"]:
            raise ValueError("Panel digest mismatch")
        if "monitor" in obj and obj["monitor"]["runs"][0]["status"] == "failed":
            raise ValueError("Latest collection failed")
    res = httpx.post(
        f"{base}/v1/workspaces/{UUID(ws)}/reports",
        headers={"Authorization": "Bearer " + os.environ["VERIBIND_TOKEN"]},
        json={"panel": raw},
        timeout=30,
        follow_redirects=False,
        trust_env=url.hostname not in ("localhost", "127.0.0.1", "::1"),
    )
    if res.status_code != 200:
        raise ValueError(f"API returned {res.status_code}")
    return res.json()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="cmd", required=True)
    init = sub.add_parser("init")
    init.add_argument("--workspace", required=True)
    init.add_argument("--owner", required=True)
    worker = sub.add_parser("worker")
    worker.add_argument("--once", action="store_true")
    post = sub.add_parser("push")
    post.add_argument("path", type=Path)
    post.add_argument("--workspace", required=True)
    post.add_argument("--every", type=int)
    reset = sub.add_parser(
        "reset-token", help="Database operator recovery. Immediately invalidates the old credential."
    )
    reset.add_argument("--person", type=UUID, required=True)
    sub.add_parser("schema")
    if (a := parser.parse_args()).cmd == "init":
        if not all(0 < len(x.strip()) <= 90 and x.isprintable() for x in (a.workspace, a.owner)):
            parser.error("Provide two short printable names")
        print(packed(bootstrap(a.workspace, a.owner)))
    elif a.cmd == "reset-token":
        from .storage import recover

        migrate()
        print(packed(recover(str(a.person))))
    elif a.cmd == "schema":
        from .api import app

        print(json.dumps(app.openapi(), indent=2, sort_keys=True))
    elif a.cmd == "worker":
        from .outbox import step

        migrate()
        while True:
            result = step()
            if result:
                print(packed(result), flush=True)
            if a.once:
                break
            if not result:
                time.sleep(3)
    else:
        if a.every is not None and a.every < 10:
            parser.error("Minimum interval is 10 seconds")
        previous = None
        while True:
            try:
                stamp = a.path.stat().st_mtime_ns
                if stamp != previous:
                    print(packed(push(a.path, a.workspace)), flush=True)
                    previous = stamp
            except Exception as e:
                print(
                    "Push failed. Check export, URL, role and token.", type(e).__name__, file=sys.stderr
                )
                if not a.every:
                    sys.exit(2)
            if not a.every:
                break
            time.sleep(a.every)


if __name__ == "__main__":
    main()
