"""Composite action entry point. Keep report contents out of workflow commands."""

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import review
from check_publication import match


def main(binary):
    root = Path(os.environ["GITHUB_WORKSPACE"]).resolve()
    panel = (root / os.environ["PANEL"]).resolve(strict=True)
    policy = os.environ["POLICY"]
    if (
        not panel.is_relative_to(root)
        or not panel.is_file()
        or policy not in ("flip", "review", "none")
    ):
        raise ValueError("Invalid workspace panel or policy")
    check = subprocess.run(
        [binary, "check", panel, "--json", "--fail-on", policy],
        check=False,
        capture_output=True,
        timeout=30,
    )
    if check.returncode not in (0, 1):
        raise ValueError("Invalid panel")
    result = json.loads(check.stdout)
    checklist = os.environ.get("CHECKLIST")
    unresolved = None
    if checklist:
        path = (root / checklist).resolve(strict=True)
        if not path.is_relative_to(root):
            raise ValueError("Invalid checklist path")
        expected = review.from_report(panel, result)
        counts = review.check(expected, path)
        count = len(expected["decisions"])
        unresolved = counts["open"] + counts["escalated"]
    else:
        count = len(match(result, panel.parent))
    with tempfile.NamedTemporaryFile(
        dir=os.environ["RUNNER_TEMP"], suffix=".json", delete=False
    ) as f:
        f.write(check.stdout)
    with open(os.environ["GITHUB_OUTPUT"], "a") as out:
        print(f"report={f.name}\nreview-count={count}", file=out)
        if unresolved is not None:
            print(f"unresolved={unresolved}", file=out)
    print(f"Veribind: {count} claims require review. Policy: {policy}.")
    return check.returncode or int(bool(unresolved))


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1]))
    except (ValueError, OSError, RecursionError, subprocess.SubprocessError):
        sys.exit(
            "Veribind could not validate the panel, Markdown bindings or checklist."
        )
