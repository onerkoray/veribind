"""Only synthetic fixtures. Never write these as evidence."""

import json
import tomllib
import unittest
from pathlib import Path

from matrix import CHECKS, SYSTEMS, verify


class Matrix(unittest.TestCase):
    def test_join(self):
        version = tomllib.loads(Path("Cargo.toml").read_text())["workspace"]["package"][
            "version"
        ]
        rows = [
            {
                "commit": "a" * 40,
                "github_run": "123",
                "attempt": "2",
                "engine": version,
                "runner": r,
                "platform": k,
                "cases": 50,
                "python": "3.12.1",
                "node": "v24.2.0",
                "arch": "fixture",
                "checks": CHECKS,
                "prose": json.loads(
                    Path("benchmarks/prose/expected.json").read_bytes()
                ),
            }
            for k, r in SYSTEMS.items()
        ]

        def check(data):
            return verify(data, "a" * 40, "123", "2")

        self.assertEqual(check(rows)["platforms"], sorted(SYSTEMS))
        for bad in [rows[:2], rows + [rows[0]], [rows[1], *rows[1:]]]:
            with self.assertRaises(ValueError):
                check(bad)
        for k, v in [
            ("commit", "b" * 40),
            ("attempt", "1"),
            ("github_run", None),
            ("engine", "stale"),
            ("cases", 49),
            ("prose", {}),
            ("checks", CHECKS[:-1]),
        ]:
            with self.assertRaises(ValueError):
                check([{**rows[0], k: v}, *rows[1:]])


if __name__ == "__main__":
    unittest.main()
