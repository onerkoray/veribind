"""Offline API contract, temporal semantics, alert delivery and ledger tests."""

import io
import json
import os
import tempfile
import unittest
import urllib.error
from contextlib import closing
from pathlib import Path
from unittest.mock import MagicMock, patch

from monitor.__main__ import EXAMPLES, demo, main, save
from monitor.archive import (
    acknowledge,
    collect,
    connect,
    encode,
    export,
    inbox,
    read_job,
    verify,
)
from monitor.providers import NoRedirect, Problem, fetch, observe, request, validate


def body(obj):
    return encode(obj).encode()


def source(obj):
    return lambda *args: body(obj)


def fixed(day):
    return lambda: day + "T12:00:00Z"


def gdp(value):
    return source(
        {"BEAAPI": {"Results": {"Data": [dict(LineNumber="1", TimePeriod="2025Q1", DataValue=value)]}}}
    )


class ProviderTests(unittest.TestCase):
    def setUp(self):
        self.catalog = json.loads((EXAMPLES / "catalog.json").read_bytes())

    def check(self, name, obj, want):
        period, spec = self.catalog[name]
        v = "2025-06-26" if name == "alfred" else None
        self.assertEqual(observe(spec, period, v, source(obj))["value"], want)

    def test_shapes(self):
        self.check("evds", {"items": [{"Tarih": "02-01-2025", "TP_DK_USD_A_YTL": "35.2525"}]}, "35.2525")
        self.check(
            "bea",
            {
                "BEAAPI": {
                    "Results": [
                        {"Data": [dict(TimePeriod="2025Q1", LineNumber=1, DataValue="1,234.50")]}
                    ]
                }
            },
            "1234.5",
        )
        self.check(
            "bls",
            dict(
                status="REQUEST_SUCCEEDED",
                Results=dict(
                    series=[
                        dict(
                            seriesID="CUUR0000SA0",
                            data=[dict(year="2025", period="M01", value="317.671")],
                        )
                    ]
                ),
            ),
            "317.671",
        )
        for name in ("fred", "alfred"):
            self.check(
                name,
                dict(
                    observations=[
                        dict(
                            date="2025-01-01",
                            value="-0.5",
                            realtime_start="2025-06-26",
                            realtime_end="2025-09-24",
                        )
                    ]
                ),
                "-0.5",
            )
        p, s = self.catalog["eurostat"]
        dims = dict(s["filters"], time=p)
        obj = {
            "class": "dataset",
            "value": {"0": 0},
            "id": list(dims),
            "size": [1] * len(dims),
            "dimension": {a: {"category": {"index": {b: 0}}} for a, b in dims.items()},
        }
        self.check("eurostat", obj, "0")
        obj["size"][0] = 2
        with self.assertRaises(Problem):
            self.check("eurostat", obj, "0")

    def test_oecd_rounding(self):
        period, spec = self.catalog["oecd"]
        row = dict(
            spec["match"],
            TIME_PERIOD=period,
            DATAFLOW="OECD.SDD.TPS:DSD_PDB@DF_PDB(2.0)",
            OBS_VALUE="30921.48500000001",
        )
        raw = (",".join(row) + "\n" + ",".join(row.values())).encode()
        got = observe(spec, period, None, lambda *a: raw)
        self.assertEqual((got["reported"], got["value"]), ("30921.48500000001", "30921.49"))
        self.assertEqual(
            observe(spec, period, None, lambda *a: raw.replace(b"48500000001", b"485"))["value"],
            "30921.48",
        )
        spec.pop("places")
        with self.assertRaises(Problem):
            observe(spec, period, None, lambda *a: raw)

    def test_wrong_dates_and_nulls(self):
        for obj in [
            {"observations": [{"date": "2025-01-01", "value": "."}]},
            {"observations": [{"date": "2025-02-01", "value": "9"}]},
            {"observations": [{"date": "2025-01-01", "value": "9"}] * 2},
        ]:
            with self.assertRaises(Problem):
                self.check("fred", obj, "9")
        with self.assertRaises(Problem):
            self.check(
                "alfred",
                dict(
                    observations=[
                        dict(
                            date="2025-01-01",
                            value="1",
                            realtime_start="2025-07-01",
                            realtime_end="2026-01-01",
                        )
                    ]
                ),
                "1",
            )

    def test_key_handling_and_routes(self):
        with patch.dict(os.environ, {}, clear=True):
            for name in ("evds", "alfred", "fred", "bea"):
                period, spec = self.catalog[name]
                with self.assertRaises(Problem):
                    request(spec, period, "2025-06-26")
        keys = dict.fromkeys(("BEA_API_KEY", "EVDS_API_KEY", "FRED_API_KEY"), "test-key")
        with patch.dict(os.environ, keys):
            for name, (period, spec) in self.catalog.items():
                validate(spec, period)
                req = request(spec, period, "2025-06-26")
                self.assertTrue(req.full_url.startswith("https://"))
                if name == "evds":
                    self.assertEqual(req.get_header("Key"), "test-key")
                    self.assertNotIn("test-key", req.full_url)
                if name == "alfred":
                    self.assertIn("realtime_end=2025-06-26", req.full_url)
                with self.assertRaises(Problem):
                    validate(dict(spec, url="untrusted"), period)
        with self.assertRaises(Problem):
            NoRedirect().redirect_request()

    def test_retry_and_redaction(self):
        client = MagicMock()
        failure = urllib.error.HTTPError("secret", 429, "secret", {"Retry-After": "2"}, None)
        client.open.side_effect = [failure, urllib.error.HTTPError("secret", 403, "secret", {}, None)]
        with patch("urllib.request.build_opener", return_value=client), patch("time.sleep") as wait:
            period, spec = self.catalog["bls"]
            with self.assertRaisesRegex(Problem, "^HTTP 403$"):
                fetch(spec, period, None)
            wait.assert_called_once_with(2)


class ArchiveTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / "archive.sqlite"
        self.db = connect(self.path)
        self.addCleanup(self.db.close)
        self.job = read_job(EXAMPLES / "bea.json", "capture")

    def run_at(self, value, day="2025-06-26"):
        return collect(self.db, self.job, transport=gdp(value), clock=fixed(day))

    def test_idempotency_corrections_and_replay(self):
        run = self.run_at("-0.5")
        self.assertEqual(run["alerts"][0]["kind"], "support_lost")
        self.assertEqual(self.run_at("-0.500")["alerts"], [])
        first = export(self.db, 1)
        self.assertEqual(self.run_at("0")["alerts"][0]["kind"], "support_gained")
        self.assertNotEqual(first["digest"], export(self.db)["digest"])
        self.assertEqual(first, export(self.db, 1))
        self.assertEqual(verify(self.db)["verified"], 3)
        self.assertEqual(self.db.execute("select count(*) from states").fetchone()[0], 3)
        acknowledge(self.db, "1/output")
        acknowledge(self.db, "1/output")
        with self.assertRaises(Problem):
            acknowledge(self.db, "1/not_a_claim")
        with closing(connect(self.path)) as reopened:
            self.assertEqual(sum(not x["ack"] for x in inbox(reopened)), 1)
        with self.assertRaises(Problem):
            self.run_at("-0.5", "2025-05-30")

    def test_partial_fetch_and_selection_drift(self):
        job = read_job(EXAMPLES / "eu.json", "capture")

        def partial(spec, period, v):
            if spec["filters"]["geo"] == "EU27_2020":
                raise Problem("network or TLS failure")
            dims = dict(spec["filters"], time=period)
            return body(
                {
                    "class": "dataset",
                    "value": [0.1],
                    "id": list(dims),
                    "size": [1] * len(dims),
                    "dimension": {a: {"category": {"index": {b: 0}}} for a, b in dims.items()},
                }
            )

        failed = collect(self.db, job, transport=partial)
        self.assertIn("eu (eurostat)", failed["error"])
        self.assertEqual(failed["observations"], {})
        self.assertEqual(export(self.db)["digest"], job["initial"]["digest"])
        self.assertEqual(verify(self.db)["verified"], 1)
        with self.assertRaises(Problem):
            self.run_at("-0.7")

    def test_ledger_tampering(self):
        self.run_at("-0.5")
        self.db.execute("UPDATE runs SET body=replace(body,'support_lost','support_gained')")
        with self.assertRaises(Problem):
            verify(self.db)

    def test_alfred(self):
        job = read_job(EXAMPLES / "alfred.json", "vintage")
        response = source(
            dict(
                observations=[
                    dict(
                        date="2025-01-01",
                        value="-0.5",
                        realtime_start="2025-06-26",
                        realtime_end="2025-06-26",
                    )
                ]
            )
        )
        r = collect(self.db, job, "2025-06-26", response, fixed("2026-01-01"))
        self.assertNotEqual(r["day"], r["finished"][:10])
        self.assertEqual(r["status"], "revised")
        self.assertEqual(verify(self.db)["through"], "2025-06-26")

    def test_demo_and_exports(self):
        demo(self.db)
        self.assertEqual(len(list(inbox(self.db))), 6)
        self.assertEqual(verify(self.db)["verified"], 2)
        out = self.path.with_suffix(".json")
        out.write_text("{}")
        with self.assertRaises(Problem):
            save(self.db, out)
        self.assertEqual(out.read_text(), "{}")
        items = list(inbox(self.db))
        self.assertEqual(sum(x["kind"] == "support_lost" for x in items), 3)
        self.assertTrue(any(x["kind"] == "offset" for x in items))

    def test_capture_replay(self):
        from monitor.archive import update

        capture = json.loads((EXAMPLES / "capture.json").read_bytes())
        job = read_job(EXAMPLES / "eu.json", "capture")
        run = capture["monitor"]["runs"][0]
        result, changes, alerts = update(job["initial"], job, run["day"], run["observations"])
        self.assertEqual(
            (result["digest"], changes, alerts), (capture["digest"], run["changes"], run["alerts"])
        )
        self.assertEqual(result["cells"], capture["cells"])

    def test_unrelated_db_is_rejected(self):
        import sqlite3

        db = Path(self.tmp.name) / "other.sqlite"
        with closing(sqlite3.connect(db)) as c:
            c.execute("create table keep(x)")
            c.commit()
        with self.assertRaises(Problem):
            connect(db)

    def test_scheduled_poll(self):
        old = collect

        def fake(db, job, vintage):
            return old(db, job, transport=gdp("-0.5"), clock=fixed("2025-06-26"))

        with (
            patch("monitor.__main__.collect", side_effect=fake),
            patch("sys.stdout", new_callable=io.StringIO) as out,
            patch(
                "sys.argv",
                [
                    "monitor",
                    "poll",
                    str(EXAMPLES / "bea.json"),
                    "--db",
                    str(self.path),
                    "--every",
                    "3600",
                ],
            ),
            patch("monitor.__main__.time", MagicMock(sleep=MagicMock(side_effect=[None, KeyboardInterrupt]))),
        ):
            with self.assertRaises(KeyboardInterrupt):
                main()
            self.assertEqual(
                [json.loads(line)["status"] for line in out.getvalue().splitlines()],
                ["revised", "unchanged"],
            )
