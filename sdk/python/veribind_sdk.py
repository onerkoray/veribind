"""Veribind SDK. Pass the original UTF-8 text to preserve its digest."""

from __future__ import annotations

import json
import os
import re
import subprocess
from hashlib import sha256
from typing import Literal
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener


class TeamError(RuntimeError):
    def __init__(self, status: int):
        self.status = status
        super().__init__(f"Veribind Team request failed (HTTP {status})")


class _Direct(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def check(panel: str, binary: str = "veribind") -> dict:
    raw = panel.encode()
    cmd = (
        ["node", binary, "--report"]
        if binary.endswith(".cjs")
        else [binary, "check", "-", "--json"]
    )
    proc = subprocess.run(
        cmd,
        input=raw,
        check=False,
        capture_output=True,
        timeout=30,
        env={
            k: os.environ[k]
            for k in ("PATH", "SystemRoot", "TEMP", "TMP")
            if k in os.environ
        },
    )
    if proc.returncode:
        raise ValueError("Panel verification failed")
    report = json.loads(proc.stdout)
    if (
        report.get("version") != 2
        or report.get("input_sha256") != sha256(raw).hexdigest()
    ):
        raise ValueError("Digest mismatch")
    return report


def _id(s: str) -> str:
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*", s):
        raise ValueError("Invalid path component")
    return s


class Team:
    def __init__(self, origin: str, token: str, workspace: str):
        u = urlsplit(origin)
        if (
            not u.hostname
            or u.username is not None
            or u.password is not None
            or u.path not in ("", "/")
            or u.query
            or u.fragment
            or "\\" in origin
            or any(c.isspace() or ord(c) < 32 for c in origin)
            or not (
                u.scheme == "https"
                or (
                    u.scheme == "http"
                    and u.hostname in ("localhost", "127.0.0.1", "::1")
                )
            )
        ):
            raise ValueError("Use HTTPS or a loopback HTTP origin")
        self._root = f"{u.scheme}://{u.netloc}/v1/workspaces/{_id(workspace)}"
        self._token = token
        self._opener = build_opener(_Direct())

    def _send(self, path: str, method: str = "GET", body: dict | None = None):
        req = Request(
            self._root + path,
            method=method,
            headers={
                "Authorization": "Bearer " + self._token,
                "Content-Type": "application/json",
            },
            data=json.dumps(body, ensure_ascii=False).encode()
            if body is not None
            else None,
        )
        try:
            with self._opener.open(req, timeout=30) as res:
                return json.load(res)
        except HTTPError as e:
            e.close()
            raise TeamError(e.code) from None

    def submit(self, panel: str) -> dict:
        result = self._send("/reports", "POST", {"panel": panel})
        if result["digest"] != sha256(panel.encode()).hexdigest():
            raise ValueError("Digest mismatch")
        return result

    def reports(self, offset: int = 0) -> list[dict]:
        if type(offset) is not int or offset < 0:
            raise ValueError("Invalid offset")
        return self._send(f"/reports?offset={offset}")

    def report(self, digest: str) -> dict:
        return self._send("/reports/" + _id(digest))

    def decide(
        self,
        digest: str,
        claim: str,
        revision: int,
        status: Literal["open", "reviewed", "escalated"],
        note: str = "",
    ) -> dict:
        return self._send(
            f"/reports/{_id(digest)}/claims/{_id(claim)}",
            "PUT",
            {"revision": revision, "status": status, "note": note},
        )

    def audit(self) -> dict:
        return self._send("/audit/verify")
