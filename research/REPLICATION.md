# Revision-50.1 · replication archive

Unpublished dataset candidate by Koray Öner. Start with the [data card](benchmarks/revision-50/README.md). The Python 3.10+ comparison needs no installed libraries or network access. Run from this directory on Linux, macOS or WSL.

~~~sh
sha256sum -c SHA256SUMS
python3 scripts/reference.py > predictions.csv
python3 scripts/benchmark.py --predictions predictions.csv > result.json
python3 scripts/study.py --results predictions.csv
~~~

Expect 50 exact matches and 29 flips. Compare the parsed JSON with `dist/reference-scores.json`. Use `--suite 25` on the scorer for the older labels with a corresponding 25-row submission. The [human review protocol](benchmarks/revision-50/README.md#human-review-and-rights) includes a blank sheet and a disagreement check. [Archive status](research/ARCHIVE.md) documents rights, citation and DOI work.

The main Veribind 1.0.0-rc.1 software ZIP contains the Rust implementation, executable WebAssembly bundle, full development environment instructions, methods draft and performance harness. The timings under `dist` describe that execution environment. All inputs for the independent reference method are included here.
