"""Exercise composite action policy, workspace boundaries and Markdown drift."""

import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

BIN = str(Path("target/debug/veribind" + (".exe" if os.name == "nt" else "")).resolve())

with tempfile.TemporaryDirectory() as temp:
    base = Path(temp)
    shutil.copytree("examples/us-brief", base / "brief")

    def run(policy, panel="brief/panel.json", checklist=""):
        output = base / "output"
        output.write_text("")
        result = subprocess.run(
            [sys.executable, "scripts/gate.py", BIN],
            check=False,
            env=dict(
                os.environ,
                POLICY=policy,
                CHECKLIST=checklist,
                PANEL=panel,
                GITHUB_WORKSPACE=temp,
                RUNNER_TEMP=temp,
                GITHUB_OUTPUT=str(output),
            ),
        )
        return result.returncode, output.read_text()

    for policy, code in [("none", 0), ("flip", 1), ("review", 1)]:
        rc, msg = run(policy)
        assert rc == code and "review-count=5" in msg
    assert run("none", str(Path("examples/us-brief/panel.json").resolve())) == (1, "")
    assert run("invalid") == (1, "")
    saved = base / "review.json"
    review = json.loads(
        subprocess.check_output(
            [
                sys.executable,
                "scripts/review.py",
                base / "brief/panel.json",
                "--new",
                "--bin",
                BIN,
            ]
        )
    )
    saved.write_text(json.dumps(review))
    rc, outputs = run("none", checklist="review.json")
    assert rc == 1 and "unresolved=5" in outputs
    for decision in review["decisions"].values():
        decision.update(status="reviewed", note="A private note")
    saved.write_text(json.dumps(review))
    rc, outputs = run("none", checklist="review.json")
    assert rc == 0 and "unresolved=0" in outputs and "private" not in outputs
    assert run("flip", checklist="review.json")[0] == 1
    assert run("review", checklist="review.json")[0] == 1
    review["decisions"]["sales_gap"]["status"] = "escalated"
    saved.write_text(json.dumps(review))
    rc, outputs = run("none", checklist="review.json")
    assert rc == 1 and "unresolved=1" in outputs
    assert run("none", checklist=str(Path("Cargo.toml").resolve())) == (1, "")
    labor = base / "brief/labor.md"
    labor.write_bytes(labor.read_bytes() + b"\n")
    assert run("none", checklist="review.json") == (1, "")
    (base / "brief/brief.md").write_text("Edited")
    assert run("none") == (1, "")
