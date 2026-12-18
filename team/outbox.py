"""Transactional delivery queue. Only an operator can configure recipients."""

import hashlib
import hmac
import json
import os
import smtplib
import ssl
import time
import urllib.parse
import urllib.request
from email.message import EmailMessage
from pathlib import Path

from .storage import now, packed, record, transaction, uid


def enqueue(s, ws, report, counts):
    if not counts["review"]:
        return
    channels = json.loads(s.one("SELECT channels FROM vb_spaces WHERE id=?", ws)["channels"])
    for channel in channels:
        job = uid()
        payload = packed(
            dict(event="report.review_requested", id=job, workspace=ws, report=report, counts=counts)
        )
        s.run(
            "INSERT INTO vb_jobs VALUES (?,?,?,?,'pending',0,0,'',?)", job, ws, channel, payload, now()
        )


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        raise ValueError("redirect blocked")


def deliver(job):
    config = json.loads(Path(os.environ["VERIBIND_ROUTES_FILE"]).read_bytes())
    channel = job["channel"]
    opts = config[job["space"]][channel]
    data = job["payload"].encode()
    event = json.loads(data)
    summary = f"Veribind · {event['counts']['review']} claims need review · {event['counts']['flips']} reversals · report {event['report'][:12]}"
    if channel == "email":
        msg = EmailMessage()
        msg["Subject"] = "Veribind publication review"
        msg["From"] = opts["from"]
        msg["To"] = opts["to"]
        msg["Message-ID"] = f"<{job['id']}@veribind.local>"
        msg.set_content(summary)
        with smtplib.SMTP_SSL(
            opts["host"], int(opts.get("port", 465)), timeout=12, context=ssl.create_default_context()
        ) as smtp:
            if "user" in opts:
                smtp.login(opts["user"], opts["password"])
            if smtp.send_message(msg):
                raise ValueError("recipient refused")
        return
    url = opts["url"]
    u = urllib.parse.urlsplit(url)
    if u.scheme != "https" or not u.hostname or u.username or u.password or u.fragment:
        raise ValueError("expected operator HTTPS endpoint")
    headers = {"Content-Type": "application/json", "Idempotency-Key": job["id"]}
    if channel == "slack":
        if (
            u.hostname != "hooks.slack.com"
            or u.port not in (None, 443)
            or not u.path.startswith("/services/")
        ):
            raise ValueError("expected Slack incoming webhook")
        data = packed({"text": summary}).encode()
    elif channel == "webhook":
        key = opts["secret"].encode()
        if len(key) < 32:
            raise ValueError("short signing key")
        stamp = str(int(time.time()))
        headers["X-Veribind-Timestamp"] = stamp
        headers["X-Veribind-Signature"] = (
            "sha256=" + hmac.new(key, stamp.encode() + b"." + data, hashlib.sha256).hexdigest()
        )
    else:
        raise ValueError("unknown channel")
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    with urllib.request.build_opener(NoRedirect).open(req, timeout=12) as result:
        if not 200 <= result.status < 300:
            raise ValueError("delivery failed")


def step(send=deliver, clock=time.time):
    """Claim one delivery and release the transaction before network I/O."""
    with transaction(True) as s:
        suffix = " FOR UPDATE SKIP LOCKED" if s.pg else ""
        job = s.one(
            "SELECT * FROM vb_jobs WHERE state IN ('pending','sending') AND due<=? ORDER BY due,updated LIMIT 1"
            + suffix,
            int(clock()),
        )
        if not job:
            return None
        lease = uid()
        s.run(
            "UPDATE vb_jobs SET state='sending',lease=?,attempts=attempts+1,due=?,updated=? WHERE id=?",
            lease,
            int(clock()) + 120,
            now(),
            job["id"],
        )
    attempt = job["attempts"] + 1
    try:
        send(job)
        state = "sent"
    except Exception:
        # Never include transport exceptions or secret URLs in application logs.
        state = "failed" if attempt >= 5 else "pending"
    with transaction(True) as s:
        s.lock(job["space"])
        n = s.run(
            "UPDATE vb_jobs SET state=?,due=?,lease='',updated=? WHERE id=? AND lease=?",
            state,
            int(clock()) + 30 * 2 ** min(attempt - 1, 5),
            now(),
            job["id"],
            lease,
        ).rowcount
        if n:
            record(
                s,
                job["space"],
                "worker",
                "delivery." + state,
                dict(job=job["id"], channel=job["channel"], attempt=attempt),
            )
    return dict(id=job["id"], state=state if n else "expired")
