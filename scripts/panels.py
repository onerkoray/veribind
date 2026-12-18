"""Versioned panel membership. No reference labels are loaded here."""

from pathlib import Path

LEGACY = Path("benchmarks/international")
ROOT = Path("benchmarks/revision-50")
ORIGINAL = {
    "us": Path("examples/us-brief/panel.json"),
    **{k: LEGACY / (k + ".json") for k in ("eu", "uk", "ca")},
}
PANELS = ORIGINAL | {
    k: ROOT / (k + ".json") for k in ("q252", "q253", "q254", "q261", "q262")
}
