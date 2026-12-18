"""Synthetic tests only. These records are never shipped as pilot results."""

import copy
import unittest
from pathlib import Path
from unittest.mock import patch

from blind import packet
from pilot import prepare, score
from review import build

PANEL = Path("examples/tr-bulten/panel.json")


class Protocol(unittest.TestCase):
    def test_packet(self):
        files = packet()
        self.assertEqual(len([x for x in files if x.endswith("panel.json")]), 9)
        self.assertEqual(len([x for x in files if x.endswith(".csv")]), 2)
        self.assertFalse(
            any(x.endswith((".py", ".html", ".js")) or "expected" in x for x in files)
        )

    def test_scoring(self):
        blank = prepare(PANEL)
        with self.assertRaises(ValueError):
            score(PANEL, blank)
        trial = copy.deepcopy(blank)
        trial.update(
            consent_confirmed=True,
            publisher_code="TEST",
            issue_code="FIXTURE",
            paid=False,
        )
        trial["manual"].update(
            reviewer="M", setup_seconds=0, review_seconds=60, selected_ids=["announced"]
        )
        trial["assisted"].update(
            reviewer="A",
            setup_seconds=50,
            review_seconds=20,
            selected_ids=["expectation", "announced"],
        )
        trial["adjudication"].update(
            reviewer="J", complete=True, material_ids=["expectation"]
        )
        with patch("pilot.build", return_value=build(PANEL, None)):
            result = score(PANEL, trial)
            self.assertEqual(result["seconds_saved_including_setup"], -10)
            self.assertEqual(result["assisted"]["precision"], 0.5)
            self.assertEqual(result["manual"]["missed"], 1)
            self.assertIsNone(result["repeat_requested"])
            for role, key, v in [
                ("manual", "reviewer", "a"),
                ("assisted", "review_seconds", 0),
                ("adjudication", "complete", False),
                ("manual", "selected_ids", ["missing"]),
                ("assisted", "selected_ids", ["announced", "announced"]),
            ]:
                other = copy.deepcopy(trial)
                other[role][key] = v
                with self.assertRaises(ValueError):
                    score(PANEL, other)


if __name__ == "__main__":
    unittest.main()
