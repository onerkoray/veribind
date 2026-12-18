"""Exercise actual local CLI and bundled WebAssembly with UTF-8 paths on each host."""

import json
import os
import platform
import subprocess
import sys
import tempfile
from pathlib import Path

from check_publication import match, variants
from review import build, verify

binary = Path("target/debug/veribind" + (".exe" if os.name == "nt" else ""))
example = Path("examples/tr-bulten")
raw = (example / "panel.json").read_bytes()


def check(b):
    return json.loads(
        subprocess.check_output([binary, "check", "-", "--json"], input=b)
    )


def run():
    r = check(raw)
    rows = match(r, example.resolve())
    assert [x["language"] for x in rows] == ["tr", "tr"]
    assert [[p["value"] for p in f["timeline"]] for f in r["findings"]] == [
        ["139000", "144000", "19000"]
    ] * 2
    assert [[p["status"] for p in f["timeline"]] for f in r["findings"]] == [
        ["supported", "contradicted", "contradicted"],
        ["supported", "supported", "contradicted"],
    ]
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp) / "İnceleme ı ş"
        root.mkdir()
        dest = root / "panel.json"
        doc = root / "bulten.md"
        text = (example / doc.name).read_bytes().decode("utf8")
        dest.write_bytes(raw)
        doc.write_bytes(text.encode())
        orig = build(dest, binary)
        assert orig == build(dest, None)
        for edited in (
            "130.001 eşiğini aştı",
            "130.000 eşiğini aşmadı",
            "130,000 eşiğini aştı",
            "130.000 baz puan eşiğini aştı",
            "130.000 eşiğini aştı ancak kanıt yok",
        ):
            doc.write_bytes(text.replace("130.000 eşiğini aştı", edited).encode())
            try:
                build(dest, binary)
            except ValueError as e:
                assert "Sentence mismatch" in str(e)
            else:
                raise AssertionError("Unexpected changed claim accepted")
        doc.write_bytes(text.replace("\n", "\r\n").encode())
        changed = build(dest, binary)
        assert changed == build(dest, None)
        try:
            verify(changed, orig)
        except ValueError as e:
            assert "documents" in str(e)
        else:
            raise AssertionError("Stale notes accepted")
    base = {"subject": "Ölçüm", "threshold": "-2.50"}
    for unit in ("percent", "pp", "bps", "count", "index", "scalar"):
        phrases = {}
        for op in ("gt", "ge", "lt", "le", "eq"):
            options = dict(variants(dict(**base, unit=unit, op=op)))
            assert {lang for lang, _ in options.values()} == {"en", "tr"}
            assert not set(phrases).intersection(options)
            phrases.update(options)
        if unit == "percent":
            assert "Ölçüm en az %-2,50 oldu." in phrases
    for source in (["--bin", binary], ["--wasm"]):
        score = json.loads(
            subprocess.check_output([sys.executable, "scripts/benchmark.py", *source])
        )
        assert score["cases"] == 50 and score["exact_match"] == 1
    subprocess.run([sys.executable, "scripts/test_gate.py"], check=True)
    subprocess.run(["node", "scripts/parity.mjs"], check=True)
    subprocess.run(["node", "scripts/mutation.mjs"], check=True)
    subprocess.run(["node", "scripts/test_scan.cjs"], check=True)
    subprocess.run(["node", "scripts/comparison_examples.cjs"], check=True)
    subprocess.run(["node", "scripts/test_compare.cjs"], check=True)
    prose = json.loads(
        subprocess.check_output(["node", "scripts/prose_bench.cjs", "--check"])
    )
    result = {
        "prose": prose,
        "runner": os.getenv("VB_RUNNER"),
        "attempt": os.getenv("GITHUB_RUN_ATTEMPT"),
        "platform": platform.system(),
        "arch": platform.machine(),
        "python": platform.python_version(),
        "node": subprocess.check_output(["node", "-v"], text=True).strip(),
        "engine": r["engine"],
        "commit": os.environ.get("GITHUB_SHA")
        or subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip(),
        "github_run": os.getenv("GITHUB_RUN_ID"),
        "cases": 50,
        "checks": [
            "en-tr",
            "CRLF",
            "changed lines",
            "stale checklist",
            "action policy",
            "native",
            "wasm",
            "parity",
            "mutation",
            "prose replay",
            "prose-72.1",
            "release comparison",
        ],
    }
    print(json.dumps(result, indent=2))
    Path("dist/platform-check.json").write_text(
        json.dumps(result, indent=2) + "\n", encoding="utf8"
    )


if __name__ == "__main__":
    run()
