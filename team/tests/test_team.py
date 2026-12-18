import json
import os
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from team.api import app
from team.outbox import deliver, step
from team.storage import bootstrap, transaction

PANEL = Path("examples/us-brief/panel.json").read_bytes().decode()


def auth(key):
    return {"Authorization": "Bearer " + key}


class Workflow(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        url = os.getenv("VERIBIND_TEST_POSTGRES", str(Path(self.tmp.name) / "test.sqlite"))
        env = patch.dict(os.environ, {"VERIBIND_DB": url})
        env.start()
        self.addCleanup(env.stop)
        self.root = bootstrap("Economics", "Owner")
        self.admin = auth(self.root["owner"]["token"])
        self.ws = self.root["workspace"]["id"]
        self.base = "/v1/workspaces/" + self.ws
        self.client = TestClient(app)
        self.call = self.client.request

    def request(self, method, path, user=None, code=200, **kw):
        res = self.call(method, self.base + path, headers=user or self.admin, **kw)
        self.assertEqual(res.status_code, code, res.text[:160])
        return res.json()

    def invite(self, role):
        return self.request("POST", "/members", code=201, json={"role": role, "name": role})

    def submit(self):
        return self.request("POST", "/reports", json={"panel": PANEL})["digest"]

    def test_auth_and_isolation(self):
        self.assertEqual(self.client.get("/v1/workspaces").status_code, 401)
        viewer = auth(self.invite("viewer")["token"])
        self.request("POST", "/reports", viewer, 403, json={"panel": PANEL})
        self.request("GET", "/audit", viewer, 403)
        self.request("GET", "/reports", auth("invalid"), 401)
        other = bootstrap("Other", "Eve")
        stranger = auth(other["owner"]["token"])
        self.request("GET", "/reports/" + self.submit(), stranger, 404)
        self.request("GET", "/members", stranger, 404)
        self.request("PUT", "/channels", stranger, 404, json={"channels": ["email"]})
        self.assertEqual(len(self.client.get("/v1/workspaces", headers=stranger).json()), 1)
        self.request("DELETE", "/members/" + self.root["owner"]["id"], code=409)

    def test_roles_revocation_and_rotation(self):
        m = self.invite("reviewer")
        h = auth(m["token"])
        self.request("POST", "/reports", h, 403, json={"panel": PANEL})
        self.request("PUT", "/members/" + m["id"], json={"role": "editor"})
        self.request("POST", "/reports", h, json={"panel": PANEL})
        self.request("DELETE", "/members/" + m["id"])
        self.request("GET", "/reports", h, 404)
        new = self.client.post("/v1/me/rotate", headers=self.admin).json()["token"]
        self.request("GET", "/reports", code=401)
        self.request("GET", "/reports", auth(new))

    def test_verified_input_and_deduplication(self):
        self.request("POST", "/reports", code=422, json={"panel": "{}"})
        self.request("POST", "/reports", code=422, json={"panel": PANEL, "result": {}})
        with ThreadPoolExecutor(2) as pool:
            values = list(
                pool.map(lambda _: self.request("POST", "/reports", json={"panel": PANEL}), range(2))
            )
        self.assertEqual(sum(x["created"] for x in values), 1)
        self.assertEqual(len(self.request("GET", "/reports")), 1)
        report = self.request("GET", "/reports/" + values[0]["digest"])["report"]
        self.assertEqual(report["review_count"], 5)
        self.assertEqual(report["findings"][0]["flips"], 3)

    def test_concurrent_review_and_integrity(self):
        h = auth(self.invite("reviewer")["token"])
        path = "/reports/" + self.submit() + "/claims/cost_gap"
        item = dict(status="escalated", revision=0, note="private note")
        self.request("PUT", path, auth(self.invite("viewer")["token"]), 403, json=item)
        with ThreadPoolExecutor(2) as pool:
            codes = list(
                pool.map(
                    lambda _: self.client.put(self.base + path, headers=h, json=item).status_code,
                    range(2),
                )
            )
        self.assertEqual(sorted(codes), [200, 409])
        self.request("PUT", path, h, json=dict(item, revision=1, status="reviewed"))
        check = self.request("GET", "/audit/verify")
        self.assertTrue(check["valid"])
        audit = json.dumps(self.request("GET", "/audit"))
        self.assertNotIn("private note", audit)
        self.assertNotIn(self.root["owner"]["token"], audit)
        with transaction(True) as s:
            s.run("UPDATE vb_events SET kind='altered' WHERE space=? AND seq=2", self.ws)
        self.assertFalse(self.request("GET", "/audit/verify")["valid"])

    def test_delivery_retry_and_cancellation(self):
        self.request("PUT", "/channels", json={"channels": ["email", "slack", "webhook"]})
        self.submit()
        self.submit()
        self.assertEqual(len(self.request("GET", "/deliveries")["jobs"]), 3)
        self.request("PUT", "/channels", json={"channels": ["email"]})

        def fail(j):
            raise ValueError("not written to logs")

        self.assertEqual(step(fail, lambda: 1)["state"], "pending")
        self.assertIsNone(step(fail, lambda: 2))
        sent = []
        self.assertEqual(step(sent.append, lambda: 40)["state"], "sent")
        self.assertEqual(len(sent), 1)
        self.assertNotIn("brief.md", sent[0]["payload"])
        self.assertTrue(self.request("GET", "/audit/verify")["valid"])

    def test_adapters_no_external_io(self):
        file = Path(self.tmp.name) / "routes.json"
        file.write_text(
            json.dumps(
                {
                    self.ws: {
                        "slack": {"url": "https://hooks.slack.com/services/fixture"},
                        "webhook": {"url": "https://hook.invalid/receive", "secret": "x" * 32},
                        "email": {
                            "host": "smtp.invalid",
                            "from": "bot@example.org",
                            "to": "team@example.org",
                        },
                    }
                }
            )
        )
        job = dict(
            id="test",
            space=self.ws,
            payload=json.dumps(dict(report="abc", counts={"review": 5, "flips": 8})),
        )
        with (
            patch.dict(os.environ, {"VERIBIND_ROUTES_FILE": str(file)}),
            patch("smtplib.SMTP_SSL") as smtp,
            patch("urllib.request.build_opener") as client,
        ):
            mail = smtp.return_value.__enter__.return_value
            mail.send_message.return_value = {}
            deliver(dict(job, channel="email"))
            mail.send_message.assert_called_once()
            http = client.return_value.open
            http.return_value.__enter__.return_value.status = 200
            deliver(dict(job, channel="slack"))
            self.assertIn("5 claims", json.loads(http.call_args.args[0].data)["text"])
            deliver(dict(job, channel="webhook"))
            req = http.call_args.args[0]
            import hashlib
            import hmac

            stamp = req.get_header("X-veribind-timestamp")
            expected = hmac.new(b"x" * 32, stamp.encode() + b"." + req.data, hashlib.sha256).hexdigest()
            self.assertEqual(req.get_header("X-veribind-signature"), "sha256=" + expected)

    def test_expiry_upgrade_and_operator_recovery(self):
        from team.storage import migrate, recover

        owner = self.root["owner"]["id"]
        with transaction(True) as s:
            s.run("DELETE FROM vb_expiry WHERE person=?", owner)
        self.request("GET", "/reports", code=401)
        with patch.dict(os.environ, {"VERIBIND_TOKEN_DAYS": "1"}):
            migrate()
            with transaction() as s:
                end = s.one("SELECT expires FROM vb_expiry WHERE person=?", owner)["expires"]
            migrate()
            with patch("team.api.time.time", return_value=end - 1):
                self.request("GET", "/reports")
            with patch("team.api.time.time", return_value=end):
                self.request("GET", "/reports", code=401)
            with transaction(True) as s:
                s.run("UPDATE vb_expiry SET expires=0 WHERE person=?", owner)
            migrate()
            self.request("GET", "/reports", code=401)
            fresh = recover(owner)["token"]
            self.request("GET", "/reports", code=401)
            self.admin = auth(fresh)
            events = self.request("GET", "/audit")
            self.assertIn("credential.operator_reset", json.dumps(events))
            self.assertNotIn(fresh, json.dumps(events))
            self.assertTrue(self.request("GET", "/audit/verify")["valid"])
        with patch.dict(os.environ, {"VERIBIND_TOKEN_DAYS": "0"}):
            with self.assertRaises(ValueError):
                migrate()

    def test_request_controls(self):
        for extra, expected in [
            ({"Content-Type": "text/plain"}, 415),
            ({"Content-Type": "application/json", "Content-Encoding": "gzip"}, 415),
            ({"Content-Length": "7000000"}, 413),
        ]:
            response = self.client.post(
                self.base + "/reports", headers={**self.admin, **extra}, content=b"{}"
            )
            self.assertEqual(response.status_code, expected)
            self.assertEqual(response.headers["cache-control"], "no-store")
            self.assertEqual(response.headers["x-frame-options"], "DENY")
            self.assertIn("frame-ancestors", response.headers["content-security-policy"])
        with patch("team.api.SLOTS") as slots:
            slots.acquire.return_value = False
            response = self.client.post(
                self.base + "/reports", headers=self.admin, json={"panel": PANEL}
            )
            self.assertEqual(response.status_code, 429)
            self.assertEqual(response.headers["retry-after"], "2")
            slots.release.assert_not_called()
        self.request("POST", "/reports", code=422, json={"panel": "{}"})
        self.submit()

    def test_measured_length_and_json_contract(self):
        for raw, declared, expected in [
            (b"{}", "1", 413),
            (b"{}", "0", 413),
            (b"{}", "3", 400),
            (b'{"name":"A","name":"B"}', None, 422),
            (b'{"name":"A","na\\u006de":"B"}', None, 422),
            (b'{"name":"\\ud800"}', None, 422),
            (b'{"name":NaN}', None, 422),
            (b'{"name":"\xff"}', None, 422),
            (b"[]", None, 422),
        ]:
            response = self.client.post(
                "/v1/workspaces",
                headers={
                    **self.admin,
                    "Content-Type": "application/json",
                    "Content-Length": declared or str(len(raw)),
                },
                content=raw,
            )
            self.assertEqual(response.status_code, expected, response.text)
            self.assertEqual(response.headers["cache-control"], "no-store")
        self.assertEqual(
            len(self.client.get("/v1/workspaces", headers=self.admin).json()), 1
        )
        self.submit()

    def test_openapi(self):
        self.assertEqual(
            self.client.get("/openapi.json").json(),
            json.loads(Path("schemas/team-openapi.json").read_bytes()),
        )
