# Release candidate · 1.0.0-rc.1

[Data card](../benchmarks/revision-50/README.md) · [Python](../sdk/python/README.md) · [TypeScript](../sdk/typescript/README.md) · [Archival plan](../research/ARCHIVE.md) · [Candidate workflow](../.github/workflows/candidate.yml)

## Use the candidate ZIP

Check `SHA256SUMS` from the extracted root with `sha256sum -c SHA256SUMS`. The separate checksum list covers the ZIP, separate Revision-50.1 and Prose-72.1 archives, PDF, Home, Studio and static web bundle. A digest detects byte changes when compared with a trusted reference. There is no signature or third-party attestation.

For a trusted ZIP, run `python scripts/verify_bundle.py` with Python 3.10+ and Node 24. The check reads the manifest, opens the nested static ZIP and replays the 50 cases against expected labels and independent predictions. It also checks the sample publication, both comparison fixtures and the English comparison totals. The bundled dist/build-info.json identifies the checkout, whether tracked changes were present and the digest of the sorted source manifest. The ZIP contains installable SDKs. Run the commands in a Python virtual environment and an npm project respectively. No package registry release is required.

~~~sh
python -m pip install --no-index dist/veribind_sdk-1.0.0rc1-py3-none-any.whl
npm install --offline --ignore-scripts ./dist/veribind-sdk-1.0.0-rc.1.tgz
~~~

Both consume exact UTF-8 v2 text. Use a trusted path to `dist/veribind-files.cjs` with Node 24 or to the native executable. Both clients expose report submission, paging, detail, versioned decisions and audit verification. Local checks send nothing. The remote Team methods require a workspace and personal token. A stale revision returns 409. Fetch the current decision before retrying. See the [Team operations guide](TEAM.md).

## Use the composite action

On a Linux runner with rustup and Python 3, check out the report repository. Vendor a reviewed copy of this source tree under `tools/veribind` or check out a trusted immutable revision there. The action builds the Rust verifier from the locked workspace. A local example for the Veribind repository uses `./` instead.

~~~yaml
permissions:
  contents: read
jobs:
  bulletin:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1
        with:
          persist-credentials: false
      - uses: ./tools/veribind
        id: claims
        with:
          panel: reports/quarter/panel.json
          fail-on: flip
~~~

The panel path is relative to the runner workspace. Bound Markdown must be under the panel directory. Policy `review` blocks on editorial flags, `flip` on any support reversal and `none` reports without enforcing either policy. Invalid data or changed sentences block all policies. Outputs `report` and `review-count` contain a temporary path and a number. Avoid uploading confidential reports. The example uses the v2 sentence template. ClaimTrace remains the extraction bridge for marked Markdown, see [integrations](INTEGRATIONS.md).

The optional [checklist input](REVIEW.md) requires all flagged claims to have a completed review in addition to the selected policy.

## Rebuild from a clean Git checkout

Use Linux with Python 3.12, Node 24, pip, npm and Rust 1.88.0. The workflow runs with read-only repository permissions. Its manual and tag runs retain candidate assets for seven days. A pull request runs the checks without uploading the release. There is no publishing job.

~~~sh
rustup toolchain install 1.88.0 --profile minimal --target wasm32-unknown-unknown
cargo +1.88.0 build --locked -p veribind-cli
cargo +1.88.0 build --locked --release -p veribind-cli
cargo +1.88.0 build --locked --release -p veribind-wasm --target wasm32-unknown-unknown
npm ci --prefix adapters --ignore-scripts
python3 -m venv .venv
source .venv/bin/activate
pip install -r team/requirements.lock setuptools wheel playwright
playwright install chromium
node scripts/catalog.mjs
python scripts/build_studio.py
python scripts/build_site.py
python scripts/build_public.py
python scripts/dashboard_smoke.py
python scripts/review_smoke.py
node scripts/test_scan.cjs
node scripts/comparison_examples.cjs
node scripts/test_compare.cjs
python scripts/compare_smoke.py
VB_HOME=dist/public/index.html python scripts/compare_smoke.py
python scripts/scan_smoke.py
VB_HOME=dist/public/index.html python scripts/scan_smoke.py
VB_HOME=dist/public/index.html python scripts/review_smoke.py
bash scripts/build_sdk.sh
python -m scripts.sdk_smoke
python scripts/test_gate.py
python scripts/browser_smoke.py
node scripts/parity.mjs
python scripts/benchmark.py --suite 25
python scripts/benchmark.py > dist/scores.json
python scripts/reference.py --compare target/release/veribind > dist/reference.csv
python scripts/benchmark.py --predictions dist/reference.csv > dist/reference-scores.json
python scripts/study.py --results dist/reference.csv > dist/study.json
node scripts/perf.mjs 50 > dist/performance.json
python scripts/paper.py
python scripts/inventory.py --scan
python scripts/release.py ../candidate
~~~

The release builder requires a Git index to select tracked sources. Use a clean checkout and review staged files first. For the ZIP alone the benchmark scorer and built apps work without Git. The archive contains the reference CSV, both scores, the raw timing distribution, the paper, the dataset ZIP and the [static web ZIP](PORTFOLIO.md). It omits platform binaries, development caches, credentials and live databases. PDF metadata, measurements and scan timestamps can differ between runs.

## Platform evidence

The Replay workflow runs native checks, a Node and WASM build, controlled language cases, UTF-8 paths, CRLF input, chained release comparisons, policy checks, a seeded mutation probe and benchmark parity on Ubuntu 24.04, macOS 15 and Windows 2025. A successful job uploads a per-OS JSON result keyed to the Git commit. Compare the same commit and run ID across all three results. Locally, run `python scripts/platform_check.py` after building the debug CLI and Studio. A local result has no GitHub run ID and cannot count as hosted evidence. The independent annotation archive is built by `scripts/blind.py` through the release script.

The hosted evidence job checks three runner labels, OS identities, engine, Git SHA, run and attempt, interpreter versions and scanner results. Rerun all jobs together if a runner fails. For a manual check, unpack the three trusted artifacts into separate subdirectories under a single folder. Run `python scripts/matrix.py checks --commit FULL_SHA --run RUN_ID --attempt ATTEMPT` with Python 3.12. The verifier checks consistency. Verify artifact origin in Actions separately. Synthetic negative tests use `python scripts/test_matrix.py` and generate no hosted artifacts.

## Restore a disposable workspace

With the Team requirements and verifier installed, run `python -m scripts.recovery` for SQLite and `python -m scripts.recovery --postgres` for PostgreSQL. The second command needs PostgreSQL server and client tools on PATH and a non-root account. Both create temporary databases, submit a report and decision, back up, restore into a new database, verify the audit chain, reject a stale decision and confirm an independent new write. No configured workspace is used. Production backups and key recovery still require a separate deployment exercise.

## What is measured

A round includes the nine preloaded panels and output decoding. The CLI starts once per panel. The resident WASM implementation reuses one Node instance. Five warm-ups precede 50 sequential samples per mode. Order alternates, and output equality is checked outside the timed interval. Median and 95th percentile use nearest ranks. Results depend on machine load, process startup, runtime and build. These measurements do not establish a service latency target.

## Dependency review

`dist/bom.cdx.json` is a flat CycloneDX 1.6 inventory of third-party Cargo, npm and Python packages. Scope includes adapter and ClaimTrace dependency trees, the TypeScript build tree and the Linux Team lock. Dev and platform packages are included. The Python wheel has no runtime dependencies. Container base layers, browser binaries, fonts, compilers, Python tooling, Actions and infrastructure are outside this scan.

`scripts/inventory.py` works offline. Adding `--scan` sends public package names, ecosystems and versions to [OSV](https://google.github.io/osv.dev/post-v1-querybatch/). A finding, incomplete response or network failure fails the scan. Packaging requires a matching report less than a day old, passing scores and matching binary digests. An empty advisory report cannot rule out undisclosed issues. Before release, run the hosted matrix, review third-party notices, verify the working name and complete [the research review](../research/ARCHIVE.md).
