# Veribind

<img src="brand/logo.svg" width="54" alt="Veribind">

**Which statements in a published report need another look after a data revision?**

Veribind replays an explicit quantitative claim against the evidence available on the publication date, then follows it through later releases. A number can change while a sentence remains supported. A sentence can also lose support and recover before the next editorial review.

**1.0.0-rc.1** · Rust 2024 · CLI and offline WebAssembly · Apache-2.0 code

[Bulletin review](docs/REVIEW.md) · [Team pilot](docs/TEAM.md) · [OpenAPI](schemas/team-openapi.json) · [Release monitor](docs/MONITOR.md) · [File adapters](docs/FILES.md) · [International benchmark](benchmarks/revision-50/README.md) · [Phase 2 guide](docs/V2.md) · [Legacy specification](docs/SPEC.md) · [Architecture and roadmap](docs/DESIGN.md) · [Reference cases](benchmarks/README.md) · [Integrations](docs/INTEGRATIONS.md) · [Türkçe başlangıç](docs/BASLANGIC.md)

[Release and GitHub Actions](docs/RELEASE.md) · [Python SDK](sdk/python/README.md) · [TypeScript SDK](sdk/typescript/README.md) · [Dataset handoff](research/ARCHIVE.md)

The repository tracks sources only. Paths under `dist/` come from the release ZIP or from [Build the single-file Studio](#build-the-single-file-studio).

## Compare releases · 1.0 release candidate

Open **dist/home.html → Compare releases**. In the first reading, the gap moves from 2.7 to 2.4 to 2.5 percentage points. The sentence regains support exactly at the inclusive threshold. Choose **Türkçe örnek** for two different reversal dates in a single sentence.

[Compare your own draft](docs/COMPARE.md) from **Scan text → Compare update**. Export the interval report and save the updated scan separately. Keep 0.10 records with their matching build and confirm the original readings again in this version.

External benchmark review, a live publisher pilot, an independent security assessment and hosted cross-platform evidence remain open. The bundled cases are internal checks.

## Phase 10 · Review ambiguous numbers

Open **Scan text → Edit input → Mixed formats → Scan numbers**. Select **0.2%**, choose English number format, select a signed change and confirm GDP growth with equality. Check **Needs attention** for contextual dates, ambiguous readings and approximate statements. A suggested formula displays its matching words. You decide whether it applies.

Use **Text benchmark → Run locally** to reproduce the [72 development cases](benchmarks/prose/README.md). The [scan guide](docs/SCAN.md) explains record version 2. Old scan records require the matching 0.9 release for replay. See [operational checks](docs/RELEASE.md#platform-evidence) for the database recovery drill and hosted matrix requirements.

## Phase 9 · Scan text

Open the dashboard and select **Scan text**. In the [Turkish draft](examples/scan/tr.txt), choose payroll for both numbers. Confirm equality for **139 bin** and a strict lower bound for **130.000**. The first contradiction falls in a different month for each. Select **Edit input** to paste a draft, load a local text file or try an English example. [The scan guide](docs/SCAN.md) covers the flagged-lines report, restoring work and verifying a record with Node 24.

The editor selects the meaning and formula. Scan results are separate from the strict publication checklist. The 50 benchmark cases measure calculation and revision tracking only.

## Phase 8

Select **Review bulletin → Türkçe örnek** to replay a [Turkish publication](docs/PILOT-TR.md) against three historical payroll releases. Run `python scripts/source_check.py` for the internal [source cross-check](research/SOURCE_CHECK.md). The main ZIP includes a separate blind reviewer packet, with no reference labels. Human review, publisher participation and hosted matrix results remain pending.

[Internal control review](docs/SECURITY-REVIEW.md) · [Team upgrade and token expiry](docs/TEAM.md#credential-expiry-and-recovery)

## Review a bulletin offline

Open `dist/home.html` and select **Review bulletin**. The US example verifies nine sentences in two Markdown files. Select line 6 of the brief to see how a supported claim lost support and later recovered. Choose **Open files** for your own v2 panel and Markdown, or **Inspect in Studio** for the selected formula. Export your checklist before closing. The [review guide](docs/REVIEW.md) explains the exact template, restoring notes, and the optional CI check.

To verify a trusted extracted ZIP locally with Python 3.10+ and Node 24, run the following commands in the project root. They need no compilation or network access.

~~~sh
python scripts/verify_bundle.py
python scripts/benchmark.py --wasm
~~~

## Reproduce the study

In Studio, open **Benchmark → See these cases**. Four of 50 example claims flip during the supplied path without a supported-to-contradicted or contradicted-to-supported endpoint pair. Two recover and two begin with insufficient evidence. Export **Predictions CSV** for external scoring.

~~~sh
python scripts/reference.py > predictions.csv
python scripts/benchmark.py --predictions predictions.csv
python scripts/study.py --results predictions.csv
~~~

The subset interpreter and scorer need only Python 3.10+. The software ZIP includes a methods draft in `dist/paper.pdf` and a standalone dataset archive. The cases share inputs and are awaiting independent human review.

## Try the interactive example

Open `dist/home.html` from the ZIP. Filter 50 example claims by source, quarter or outcome. On the default **Release path**, select the May, June and September BEA estimates. Move the threshold to replay the claim with the Rust verifier. **Open in Studio** carries the selected claim and threshold into the embedded app. **Export CSV** keeps the original thresholds for reproducibility.

The dashboard and standalone Studio (`dist/index.html`) work offline. The dashboard is published at [veribind.korayoner.dev](https://veribind.korayoner.dev/). See [portfolio design and static hosting](docs/PORTFOLIO.md) for the web bundle and OSS catalogue entry.

## Run the team pilot

Use the ZIP or Git checkout with Docker Compose. Generate the private local configuration once and keep the returned owner token private.

~~~sh
python scripts/configure.py
docker compose up -d --build --wait
docker compose exec api python -m team init --workspace Research --owner Editor
~~~

Open [the team desk](http://127.0.0.1:8080/team), sign in and select **Load US example**. Review a claim, save a note, then inspect the audit trail. The shared service uses PostgreSQL. The [team guide](docs/TEAM.md) also covers a direct Python and Node setup using SQLite, the monitor bridge, member management, notification routes and verification. All external delivery channels default to off.

## Monitor an economic bulletin

Open the standalone Studio and choose **Alerts → Replay example**. In the historical Eurostat example, the same GDP claim loses support in May and regains it in June. Filter **Support lost** to see three alerts. **Eurostat capture** opens a separate real API snapshot collected on 17 December 2026. Both are embedded for offline use.

For live checks use Python 3.10+ and Node 24 in the extracted ZIP. From a source checkout first follow the build below.

~~~sh
python -m monitor poll examples/monitor/eu.json --db eu.sqlite --output bulletin.json
python -m monitor verify --db eu.sqlite
python -m monitor alerts --db eu.sqlite --open
~~~

Open `bulletin.json` in Studio. Add `--every 3600` to the poll command to repeat hourly while the process runs. The collector supports selected series from BEA, BLS, FRED, ALFRED, Eurostat, OECD and TCMB EVDS. Live polls record observation time. Use a dated ALFRED query for historical availability. See [provider credentials, sample jobs, archive semantics and limits](docs/MONITOR.md).

## Trace a revision in Studio

Open the standalone HTML or `dist/index.html` from the candidate ZIP. Select **Benchmark → Canada → Inspect panel** and open **Lineage**. In the export revision, compare two linked decisions. The export claim crosses its threshold, while the export–import gap stays at 0.5 pp because both rates moved by the same amount. Select the document line to inspect the claim.

**Lineage → Add to panel** attaches complete releases to a v2 report. **Open** can also create a new exploration with equality checks from CSV, Excel XLSX, SQLite or Parquet files. Each file in [examples/files](examples/files) represents the same eight US releases in a different format. Try one at a time. The [file guide](docs/FILES.md) covers input columns, local folder monitoring, source coordinates and missing values.

~~~sh
node dist/veribind-files.cjs --base examples/us-brief/panel.json examples/files/us.xlsx > scan.json
node dist/veribind-files.cjs --base scan.json --lineage > lineage.json
~~~

The ZIP includes the Node 24 command above. Open `scan.json` in Studio for interactive inspection. In **Benchmark**, compare 50 constructed claims across nine panels. Use the [external scorer](benchmarks/revision-50/README.md) to evaluate another implementation.

## Review the US economic brief

Open `dist/index.html` in the candidate ZIP or the standalone HTML. The first screen puts two illustrative bulletins and nine predicates against eight official releases from the BEA and BLS. Five claims need review. Four are contradicted at the cutoff and one recovered after an intermediate reversal. The first spread crosses its strict upper bound three times. [Check the source table and arithmetic](examples/us-brief/README.md).

- **Review** filters by document, source and finding. Inspect exact results, missing evidence and release dates. Record notes and export a review session before closing the tab.
- **Sources** lists releases and linked statements. Add a complete release or import a same-period v1 source into a v2 panel.
- **Formula lab** evaluates nested, unit-checked expressions and can append new claims. Test `bps(ulc - pce)` against 300 bps.

~~~sh
cargo build --locked
cargo run --locked -- check examples/us-brief/panel.json --json
python scripts/check_publication.py
~~~

The last command validates the two template-based Markdown documents against their declared line locations. Bulletin review checks the Markdown documents selected by the user. Studio alone reads the panel metadata. See [the v2 input schema](schemas/panel-v2.schema.json) and [report schema](schemas/report-v2.schema.json).

## Replay the legacy BEA example

The [example bulletin](examples/bea/bulletin.md) is hypothetical. Its observations come from the [US Bureau of Economic Analysis](benchmarks/README.md). For 2025 Q1, did real final sales growth for private domestic purchasers exceed real GDP growth by **at least 2.5 percentage points**?

| Vintage | Calculation, pp | Support |
| --- | --- | --- |
| 29 May 2025 | 2.5 − (−0.2) = 2.7 | Yes |
| 26 June 2025 | 1.9 − (−0.5) = 2.4 | No |
| 25 September 2025 | 1.9 − (−0.6) = 2.5 | Yes |

The May and September results agree on the predicate. The June reversal stays visible in the timeline. These values use the precision in the releases.

**In the candidate ZIP**, open `dist/index.html` directly. Select **BEA example** at the bottom, then **25 Sept 2025** under **Compare through**. Expand **Release trace**. Choose **Edit formula**, change the threshold to 2.4, recalculate and save the edited panel. The generated HTML is also distributed separately. Source checkouts require the build below.

**In a terminal**, use Rust 1.88+ from the workspace root.

~~~sh
cargo run --locked -- check examples/bea/panel.json
cargo run --locked -- check examples/bea/panel.json --json
cargo test --locked --workspace
~~~

The default window flags two of four statements. The spread crosses its threshold and real GDI growth switches sign. The GDP and price observations change without crossing their respective limits.

| Option | Behavior |
| --- | --- |
| `check -` | Read a UTF-8 JSON panel from stdin |
| `--json` | Include predicates, operands, dates, sources, evidence gaps and the exact input hash |
| `--fail-on none` | Return 0 for every valid report, the default |
| `--fail-on flip` | Return 1 for any adjacent change between supported and contradicted |
| `--fail-on review` | Return 1 if any evaluated point is contradicted or missing |

Invalid input, invalid usage and read errors return 2. Policy failures still print the complete report. The demo deliberately triggers both gates.

## Build the single-file Studio

Use a matching Rust toolchain and target, Python 3.10+ and Node 24 for the readers and parity check.

~~~sh
rustup target add wasm32-unknown-unknown
cargo build --locked
cargo build --locked --release -p veribind-wasm --target wasm32-unknown-unknown
npm ci --ignore-scripts --prefix adapters
python scripts/build_studio.py
python scripts/build_site.py
node scripts/parity.mjs
python scripts/test_files.py
python -m unittest discover -s tests -v
python scripts/benchmark.py
~~~

The generated page embeds the example, WASM, fonts and license texts. It works from disk without a server. Choose **Open** to inspect a v2 panel or [v1 panel](schemas/panel.schema.json). **Export** returns the corresponding verification report, including [v1 reports](schemas/report.schema.json) for legacy inputs. Save both for replay. The CLI and Studio use the same Rust verifier. Chart coordinates are display approximations.

## Keep the tools separate

- [ClaimTrace](https://github.com/onerkoray/claimtrace) checks the marked figures. The included bridge pairs the BEA sentences with predicates and returns Markdown line locations.
- [asof-contract](https://github.com/onerkoray/asof-contract) independently checks which release could have supplied each value.
- [GIRD](https://github.com/onerkoray/gird) can supply a comparable observation pair from a local schema 9 SQLite snapshot.
- [Koray Öner’s open-source directory](https://oss.korayoner.dev/) provides the surrounding project context. The preview has no remote deployment or registry dependency on a published Veribind package.

## Scope

A panel describes one reference period, one consistently defined series catalog and up to 16 independent source calendars in v2. The v1 format uses a synchronized calendar. Both support five comparisons. Editors select the formula and threshold. Veribind does not infer meaning from free prose, recover unrounded inputs, certify source authenticity or track undisclosed vintages. Review is a request for human attention. The software never edits the original publication.

See [contributing](CONTRIBUTING.md), [security](SECURITY.md) and [third-party notices](THIRD-PARTY.txt). Keep the [site kit notice](web/LICENSE-ClaimTrace.txt) and the font licenses with redistributed web assets.
