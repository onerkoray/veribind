"""Install the actual distribution files offline and share an ephemeral workspace."""

import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import tomllib
from pathlib import Path
from threading import Thread

import uvicorn

from team.api import app
from team.storage import bootstrap


def main(tmp):
    os.environ["VERIBIND_DB"] = str(tmp / "sdk.sqlite")
    owner = bootstrap("SDK", "Editor")

    wheel = tomllib.loads(Path("sdk/python/pyproject.toml").read_text())["project"][
        "version"
    ]
    npm = json.loads(Path("sdk/typescript/package.json").read_text())["version"]
    for pattern in (f"veribind_sdk-{wheel}-*.whl", f"veribind-sdk-{npm}.tgz"):
        [artifact] = Path("dist").glob(pattern)
        if pattern.endswith("whl"):
            cmd = [
                sys.executable,
                "-m",
                "pip",
                "install",
                "--no-index",
                "--no-deps",
                "--target",
                ".",
            ]
        else:
            cmd = [
                "npm",
                "install",
                "--offline",
                "--ignore-scripts",
                "--no-fund",
                "--no-audit",
            ]
        subprocess.run(cmd + [str(artifact.resolve())], cwd=tmp, check=True)
    shutil.copy("examples/us-brief/panel.json", tmp)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        srv = uvicorn.Server(uvicorn.Config(app, log_level="error", access_log=False))
        thread = Thread(target=srv.run, kwargs={"sockets": [sock]}, daemon=True)
        thread.start()
        try:
            for _ in range(100):
                if srv.started:
                    break
                time.sleep(0.05)
            env = dict(
                os.environ,
                PYTHONPATH=str(tmp),
                URL=f"http://127.0.0.1:{sock.getsockname()[1]}",
                WORKSPACE=owner["workspace"]["id"],
                TOKEN=owner["owner"]["token"],
                BUNDLE=str(Path("dist/veribind-files.cjs").resolve()),
                NATIVE=str(Path("target/debug/veribind").resolve()),
            )
            for exe, test in (
                (sys.executable, "test_client.py"),
                ("node", "test_client.mjs"),
            ):
                shutil.copy(Path("sdk", test), tmp)
                subprocess.run([exe, test], cwd=tmp, check=True, env=env, timeout=60)
        finally:
            srv.should_exit = True
            thread.join(5)
    print(
        "Python wheel ↔ TypeScript tarball: digest, parity, deduplication, conflict and audit passed"
    )


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        main(Path(tmp))
