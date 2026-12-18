"""Veribind team API. All editorial data is scoped to the current workspace."""

import json
import os
import subprocess
import time
from contextlib import asynccontextmanager, contextmanager
from pathlib import Path
from threading import BoundedSemaphore
from typing import Annotated, Literal

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field

from .body import CheckedBody
from .outbox import enqueue
from .storage import (
    create_person,
    create_workspace,
    digest,
    integrity,
    migrate,
    now,
    packed,
    record,
    replace_token,
    transaction,
)

ROOT = Path(__file__).resolve().parents[1]
PREFIX = "/v1/workspaces"
W = PREFIX + "/{ws}"
Role = Literal["viewer", "reviewer", "editor", "admin"]
Channel = Literal["email", "slack", "webhook"]
Level = {"viewer": 0, "reviewer": 1, "editor": 2, "admin": 3}
Auth = Annotated[HTTPAuthorizationCredentials, Depends(HTTPBearer())]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Name(Input):
    name: str = Field(min_length=1, max_length=90, pattern=r"^[^\x00-\x1f\x7f]+$")


class Invite(Name):
    role: Role


class Change(Input):
    role: Role


class Submission(Input):
    panel: str = Field(
        min_length=2,
        max_length=1048576,
        description="Exact v2 JSON panel text. The server computes every finding.",
    )


class Decision(Input):
    revision: int = Field(ge=0, description="Expected current revision. Use 0 for an untouched claim.")
    status: Literal["open", "reviewed", "escalated"]
    note: str = Field(default="", max_length=1500, pattern=r"^[^\x00]*$")


class Routing(Input):
    channels: list[Channel] = Field(max_length=3)


class Space(BaseModel):
    id: str
    name: str
    role: Role


class Saved(BaseModel):
    digest: str
    created: bool
    attention: int


class Review(BaseModel):
    claim: str
    actor: str
    revision: int
    status: str
    note: str
    updated: str


class Identity(BaseModel):
    id: str
    name: str


class NewMember(Identity):
    role: Role
    token: str


class Membership(BaseModel):
    person: str
    role: Role | None


class ReportSummary(BaseModel):
    digest: str
    title: str
    actor: str
    created: str
    attention: int


class ReportDetail(BaseModel):
    panel: str
    report: dict = Field(description="Rust verifier report. See schemas/report-v2.schema.json.")
    decisions: list[Review]


class Event(BaseModel):
    space: str
    seq: int
    actor: str
    at_time: str
    kind: str
    data: dict
    prev: str
    digest: str


class Delivery(BaseModel):
    id: str
    channel: Channel
    attempts: int
    state: Literal["pending", "sending", "sent", "failed", "cancelled"]
    updated: str


class Deliveries(BaseModel):
    channels: list[Channel]
    jobs: list[Delivery]


@asynccontextmanager
async def lifespan(app):
    migrate()
    yield


app = FastAPI(
    title="Veribind Team",
    version="1.0.0-rc.1",
    lifespan=lifespan,
    docs_url=None,
    redoc_url=None,
    description="Scoped editorial review. Use a personal bearer token. No outbound channels are enabled by default.",
)


app.add_middleware(CheckedBody)


@app.middleware("http")
async def limits(request: Request, call_next):
    res = await call_next(request)
    res.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    res.headers["Content-Security-Policy"] = (
        "frame-ancestors 'none'; object-src 'none'; base-uri 'none'"
    )
    res.headers["Cache-Control"] = "no-store"
    res.headers["X-Content-Type-Options"] = "nosniff"
    res.headers["Referrer-Policy"] = "no-referrer"
    res.headers["X-Frame-Options"] = "DENY"
    return res


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    return JSONResponse({"detail": "Invalid request. See the OpenAPI schema."}, status_code=422)


def identify(s, cred):
    key = cred.credentials
    person = s.one(
        "SELECT id,name FROM vb_people JOIN vb_expiry ON person=id WHERE digest=? AND expires>?",
        digest(key),
        int(time.time()),
    )
    if not person:
        raise HTTPException(401, "Invalid credential")
    return person


@contextmanager
def access(ws, cred, role="viewer", write=False):
    with transaction(write) as s:
        actor = identify(s, cred)["id"]
        if write:
            s.lock(ws)
        member = s.one("SELECT role FROM vb_members WHERE space=? AND person=?", ws, actor)
        if not member:
            raise HTTPException(404, "Workspace not found")
        if Level[member["role"]] < Level[role]:
            raise HTTPException(403, "Insufficient role")
        yield s, actor


@app.get("/health")
def health() -> dict[str, str]:
    with transaction() as s:
        s.one("SELECT id FROM vb_spaces LIMIT 1")
    return {"status": "ok"}


@app.get("/v1/me")
def me(cred: Auth) -> Identity:
    with transaction() as s:
        return identify(s, cred)


@app.post("/v1/me/rotate")
def rotate(cred: Auth) -> dict[str, str]:
    """Replace the caller's token. The new credential is returned once."""
    with transaction(True) as s:
        user = identify(s, cred)["id"]
        try:
            key = replace_token(s, user, digest(cred.credentials))
        except ValueError:
            raise HTTPException(409, "Credential already changed") from None
        for item in s.all("SELECT space FROM vb_members WHERE person=? ORDER BY space", user):
            s.lock(item["space"])
            record(s, item["space"], user, "credential.rotated", {})
        return {"token": key}


@app.get(PREFIX)
def spaces(cred: Auth) -> list[Space]:
    with transaction() as s:
        person = identify(s, cred)
        return s.all(
            "SELECT id,name,role FROM vb_spaces JOIN vb_members ON space=id WHERE person=? ORDER BY name,id",
            person["id"],
        )


@app.post(PREFIX, status_code=201)
def provision(body: Name, cred: Auth) -> Space:
    with transaction(True) as s:
        actor = identify(s, cred)["id"]
        if not s.one("SELECT 1 FROM vb_members WHERE person=? AND role='admin'", actor):
            raise HTTPException(403, "Admin required")
        return create_workspace(s, body.name, actor)


@app.get(W + "/members")
def members(ws: str, cred: Auth) -> list[Space]:
    with access(ws, cred) as (s, _):
        return s.all(
            "SELECT id,name,role FROM vb_members JOIN vb_people ON person=id WHERE space=? ORDER BY name",
            ws,
        )


@app.post(W + "/members", status_code=201)
def invite(ws: str, body: Invite, cred: Auth) -> NewMember:
    """Provision a new person. Return the bearer token only in this response."""
    with access(ws, cred, "admin", True) as (s, actor):
        person = create_person(s, body.name)
        s.run("INSERT INTO vb_members VALUES (?,?,?)", ws, person["id"], body.role)
        record(s, ws, actor, "member.created", dict(person=person["id"], role=body.role))
        return dict(person, role=body.role)


def membership(ws, person, role, cred):
    with access(ws, cred, "admin", True) as (s, actor):
        row = s.one("SELECT role FROM vb_members WHERE space=? AND person=?", ws, person)
        if not row:
            raise HTTPException(404, "No member")
        if (
            row["role"] == "admin"
            and role != "admin"
            and s.one("SELECT COUNT(*) AS n FROM vb_members WHERE space=? AND role='admin'", ws)["n"]
            == 1
        ):
            raise HTTPException(409, "Keep at least one administrator")
        if role:
            s.run("UPDATE vb_members SET role=? WHERE space=? AND person=?", role, ws, person)
        else:
            s.run("DELETE FROM vb_members WHERE space=? AND person=?", ws, person)
        record(
            s,
            ws,
            actor,
            "member.changed" if role else "member.removed",
            dict(person=person, previous=row["role"], role=role),
        )
        return dict(person=person, role=role)


@app.put(W + "/members/{person}")
def change_member(ws: str, person: str, body: Change, cred: Auth) -> Membership:
    return membership(ws, person, body.role, cred)


@app.delete(W + "/members/{person}")
def remove_member(ws: str, person: str, cred: Auth) -> Membership:
    return membership(ws, person, None, cred)


SLOTS = BoundedSemaphore(2)


def replay(text):
    if not SLOTS.acquire(blocking=False):
        raise HTTPException(429, "Verification capacity reached", headers={"Retry-After": "2"})
    try:
        return verify_panel(text)
    finally:
        SLOTS.release()


def verify_panel(text):
    raw = text.encode("utf8")
    if len(raw) > 1048576:
        raise HTTPException(413, "Panel exceeds 1 MiB")
    binary = os.getenv("VERIBIND_BIN")
    cmd = (
        [binary, "check", "-", "--json"]
        if binary
        else ["node", str(ROOT / "dist/veribind-files.cjs"), "--report"]
    )
    try:
        proc = subprocess.run(
            cmd,
            input=raw,
            capture_output=True,
            timeout=20,
            env={
                k: os.environ[k]
                for k in ("PATH", "SystemRoot", "SYSTEMROOT", "WINDIR", "TEMP", "TMP")
                if k in os.environ
            },
        )
    except (OSError, subprocess.TimeoutExpired):
        raise HTTPException(503, "Verifier unavailable") from None
    if proc.returncode:
        raise HTTPException(422, "Invalid panel")
    report = json.loads(proc.stdout)
    if report.get("version") != 2 or report.get("input_sha256") != digest(text):
        raise HTTPException(422, "Expected a validated v2 panel")
    return report


@app.post(W + "/reports")
def submit(ws: str, body: Submission, cred: Auth) -> Saved:
    """Verify before inserting. Retrying identical panel bytes returns the same report."""
    key = digest(body.panel)
    with access(ws, cred, "editor") as (s, _):
        old = s.one("SELECT attention FROM vb_reports WHERE space=? AND digest=?", ws, key)
        if old:
            return Saved(digest=key, created=False, attention=old["attention"])
    result = replay(body.panel)
    with access(ws, cred, "editor", True) as (s, actor):
        n = result["review_count"]
        inserted = s.run(
            "INSERT INTO vb_reports VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(space,digest) DO NOTHING",
            ws,
            key,
            result["context"],
            now(),
            actor,
            body.panel,
            packed(result),
            n,
        )
        if inserted.rowcount:
            counts = dict(review=n, flips=sum(f["flips"] for f in result["findings"]))
            record(
                s,
                ws,
                actor,
                "report.created",
                dict(
                    report=key,
                    counts=counts,
                    engine=result["engine"],
                    result_sha256=digest(packed(result)),
                ),
            )
            enqueue(s, ws, key, counts)
        return Saved(digest=key, created=bool(inserted.rowcount), attention=n)


@app.get(W + "/reports")
def reports(ws: str, cred: Auth, offset: int = 0) -> list[ReportSummary]:
    with access(ws, cred) as (s, _):
        return s.all(
            "SELECT digest,title,created,actor,attention FROM vb_reports WHERE space=? ORDER BY created DESC,digest LIMIT 100 OFFSET ?",
            ws,
            max(0, offset),
        )


@app.get(W + "/reports/{key}")
def detail(ws: str, key: str, cred: Auth) -> ReportDetail:
    with access(ws, cred) as (s, _):
        row = s.one("SELECT result,panel FROM vb_reports WHERE space=? AND digest=?", ws, key)
        if not row:
            raise HTTPException(404, "No report")
        return dict(
            panel=row["panel"],
            report=json.loads(row["result"]),
            decisions=s.all(
                "SELECT claim,revision,status,note,actor,updated FROM vb_decisions WHERE space=? AND report=? ORDER BY claim",
                ws,
                key,
            ),
        )


@app.put(W + "/reports/{key}/claims/{claim}")
def decide(ws: str, key: str, claim: str, body: Decision, cred: Auth) -> Review:
    """Append a review event and replace the current decision only if the revision still matches."""
    with access(ws, cred, "reviewer", True) as (s, actor):
        row = s.one("SELECT result FROM vb_reports WHERE space=? AND digest=?", ws, key)
        if not row or not any(f["id"] == claim for f in json.loads(row["result"])["findings"]):
            raise HTTPException(404, "No claim")
        old = s.one(
            "SELECT revision FROM vb_decisions WHERE space=? AND report=? AND claim=?", ws, key, claim
        )
        if body.revision != (old["revision"] if old else 0):
            raise HTTPException(409, "Review changed. Reload before saving.")
        result = Review(
            claim=claim,
            actor=actor,
            revision=body.revision + 1,
            status=body.status,
            note=body.note,
            updated=now(),
        )
        s.run(
            """INSERT INTO vb_decisions VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(space,report,claim)
            DO UPDATE SET revision=excluded.revision,status=excluded.status,note=excluded.note,
            actor=excluded.actor,updated=excluded.updated""",
            ws,
            key,
            claim,
            result.revision,
            body.status,
            body.note,
            actor,
            result.updated,
        )
        record(
            s,
            ws,
            actor,
            "claim.decided",
            dict(
                report=key,
                claim=claim,
                revision=result.revision,
                status=body.status,
                note_sha256=digest(body.note),
            ),
        )
        return result


@app.get(W + "/audit")
def events(ws: str, cred: Auth, after: int = 0) -> list[Event]:
    with access(ws, cred, "admin") as (s, _):
        result = s.all(
            "SELECT * FROM vb_events WHERE space=? AND seq>? ORDER BY seq LIMIT 200", ws, after
        )
        for e in result:
            e["data"] = json.loads(e["data"])
        return result


@app.get(W + "/audit/verify")
def check_audit(ws: str, cred: Auth) -> dict:
    with access(ws, cred, "admin") as (s, _):
        return integrity(s, ws)


@app.put(W + "/channels")
def channels(ws: str, body: Routing, cred: Auth) -> Routing:
    """Opt in to operator-defined recipients. Deactivation cancels pending retries."""
    with access(ws, cred, "admin", True) as (s, actor):
        selected = sorted(set(body.channels))
        s.run("UPDATE vb_spaces SET channels=? WHERE id=?", packed(selected), ws)
        for channel in {"email", "slack", "webhook"} - set(selected):
            s.run(
                "UPDATE vb_jobs SET state='cancelled',lease='',updated=? WHERE space=? AND channel=? AND state IN ('pending','sending')",
                now(),
                ws,
                channel,
            )
        record(s, ws, actor, "channels.changed", dict(channels=selected))
        return dict(channels=selected)


@app.get(W + "/deliveries")
def deliveries(ws: str, cred: Auth) -> Deliveries:
    with access(ws, cred, "admin") as (s, _):
        return dict(
            channels=json.loads(s.one("SELECT channels FROM vb_spaces WHERE id=?", ws)["channels"]),
            jobs=s.all(
                "SELECT id,channel,state,attempts,updated FROM vb_jobs WHERE space=? ORDER BY updated DESC LIMIT 100",
                ws,
            ),
        )


def page(name):
    return FileResponse(ROOT / "dist" / name, media_type="text/html")


@app.get("/", include_in_schema=False)
def site():
    return page("home.html")


@app.get("/team", include_in_schema=False)
def team():
    return page("team.html")


@app.get("/studio", include_in_schema=False)
def studio():
    return page("index.html")


@app.get("/sample", include_in_schema=False)
def sample():
    return FileResponse(ROOT / "examples/us-brief/panel.json", media_type="application/json")
