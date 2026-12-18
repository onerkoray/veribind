# Release monitoring

A monitor job binds one reviewed v2 bulletin to a fixed set of API selections for one reference period. A local Python collector retrieves the observations. The Rust verifier inside the bundled Node CLI evaluates the previous and current panel. SQLite stores the observations and alert history. Studio opens an exported JSON file without network access.

## Start in the preview ZIP

Use Python 3.10+ and Node 24 from the project root. No pip or npm install is needed in the ZIP. In a source checkout, build [Studio and the Node bundle](../README.md#build-the-single-file-studio) first. Keep one database and one export path per job.

~~~sh
python -m monitor demo replay.json
python -m monitor poll examples/monitor/eu.json --db eu.sqlite --output bulletin.json
python -m monitor alerts --db eu.sqlite --open
python -m monitor history --db eu.sqlite
python -m monitor verify --db eu.sqlite
~~~

The first command works offline. It reconstructs two Eurostat releases using values transcribed in [Revision-25.1](../benchmarks/international/README.md). The demonstration uses synthetic HTTP response shapes and timestamps. Its four statements generate six alerts across two transitions. The GDP floor loses support and recovers. An offset appears when both rates rise together. The second command makes live calls. Results may differ from the included [17 December 2026 capture](../examples/monitor/capture.json).

Open either JSON in Studio. **Alerts** filters by check, impact and acknowledgement. Select a row to compare the two consecutive decisions. **Review current claim** goes to the latest panel in the export. **Collection history** expands to show the source selectors, reported and applied values, status flags and raw response digests. The built-in **Replay example** and **Eurostat capture** buttons each load their own panel. Save edits before switching. A review session stores notes for one panel. Use **Save monitor export** to retain exported history.

## Schedule and integrate

~~~sh
python -m monitor poll examples/monitor/eu.json --db eu.sqlite --every 3600 --output bulletin.json
~~~

The first check runs immediately. After each attempt the process waits the requested number of seconds, at least 300. Choose a cadence that respects the publisher's limits. One request per series can quickly consume an API quota. Stop with Ctrl+C. Restart the same command after a reboot. For cron or Windows Task Scheduler, use the full path to Python, set the working directory to the project root, make Node available and omit `--every`. Do not overlap jobs against the same archive.

Each check prints one JSON line including the sequence, outcome, changed IDs, linked alerts and ledger head. A single poll exits 0 on success, 2 on failure, or 1 if `--fail-on-loss` was specified and this check lost support. Scheduled mode logs failed API checks and tries again at the next interval. Configuration, database and export errors require operator attention. The command writes the archive before the optional export. Recreate a missing export with `export`. Alert output stays local. No network notification channel is configured.

~~~sh
python -m monitor alerts --db eu.sqlite --open
python -m monitor ack --db eu.sqlite 1/gap
python -m monitor export --db eu.sqlite updated.json
python -m monitor export --db eu.sqlite first.json --run 1
~~~

Use an alert ID printed by your own run. The example ID above applies to the included live capture. Acknowledging twice is safe. Re-export to refresh Studio. Acknowledgements refer to one event per claim and persist separately from the immutable replay history. The Studio review checkmark is a per-panel editorial decision. It does not write to SQLite.

## Provider contracts

All jobs are in [examples/monitor](../examples/monitor). Set keys as environment variables in the collector process. Never place them in a job file or command argument. `probe` uses the [example catalog](../examples/monitor/catalog.json) and prints a normalized receipt without creating a database.

| Provider and job | Selection | Credential | Verification in this preview |
| --- | --- | --- | --- |
| [BEA](https://apps.bea.gov/API/_pdf/bea_web_service_api_user_guide.pdf) · [bea.json](../examples/monitor/bea.json) | NIPA table, line, annual or quarterly period | BEA_API_KEY | Local response fixtures |
| [BLS](https://www.bls.gov/developers/api_signature_v2.htm) · [bls.json](../examples/monitor/bls.json) | Single series ID, M01–M12 or Q01–Q04 | Public single-series GET | Live January 2025 CPI-U check |
| [FRED](https://fred.stlouisfed.org/docs/api/fred/series_observations.html) · [fred.json](../examples/monitor/fred.json) | Exact observation date, first day of the period | FRED_API_KEY | Local response fixtures |
| [ALFRED](https://fred.stlouisfed.org/docs/api/fred/alfred.html) · [alfred.json](../examples/monitor/alfred.json) | FRED observations with both real-time bounds set to the requested vintage | FRED_API_KEY | Local response fixtures |
| [Eurostat](https://ec.europa.eu/eurostat/en/web/user-guides/data-browser/api-data-access/api-detailed-guidelines/api-statistics) · [eu.json](../examples/monitor/eu.json) | JSON-stat dataset, filters and period selecting a single cell | Public | Live EA20 and EU27_2020 checks |
| [OECD](https://www.oecd.org/en/data/insights/data-explainers/2024/09/api.html) · [oecd.json](../examples/monitor/oecd.json) | SDMX flow, series key, matched dimensions and UNIT_MULT | Public | Live 2023 productivity check |
| [TCMB EVDS 3](https://evds3.tcmb.gov.tr/igmevdsms-dis/documents/showDocument?docId=3) · [evds.json](../examples/monitor/evds.json) | Daily series code, DD-MM-YYYY request, key in header | EVDS_API_KEY | Local EVDS fixtures and an independently retrieved [TCMB baseline](https://www.tcmb.gov.tr/kurlar/202501/02012025.xml) |

~~~sh
python -m monitor probe bls
python -m monitor probe oecd
python -m monitor probe evds
python -m monitor probe alfred --vintage 2025-06-26
python -m monitor poll examples/monitor/alfred.json --vintage 2025-06-26 --db vintages.sqlite
python -m monitor poll examples/monitor/alfred.json --vintage 2025-09-25 --db vintages.sqlite
~~~

### Adapt a job

Copy a job, its base panel and the referenced Markdown files into a working folder. The base path is relative to the job. Use a complete v2 calendar through the selected cutoff. Check every claim, line binding, economic definition and unit. Verify the documents with `python scripts/check_publication.py examples/monitor/baseline.json` when using the included English sentence template and a native build. The monitor uses explicit predicates and never rewrites the text.

- Use YYYY, YYYY-Qn, YYYY-MM or YYYY-MM-DD as supported by the selected API. Every panel series must have one entry in `feeds`. The feed unit must match the panel unit. Preserve series IDs. Choose a new archive when changing any selector, unit, base bytes or mode.
- Choose one unambiguous cell per selection. Data are kept in the source's published scale. Review OECD UNIT_MULT, base year, seasonal adjustments, frequency, currency, country group and price basis. The optional OECD `places` field explicitly rounds a decimal half-even before verification. The sample uses two places. Without this option, excess precision fails the check. The original numeric text remains in the receipt. Status flags are displayed for review. A flag by itself does not generate a numerical alert.
- Current API queries use the collector's UTC day. This is the first observation by this run. It cannot establish the publisher's revision date, recover unseen revisions or reconstruct a path between polls. Every live series must finish on the same UTC day. The requests are sequential and do not provide a synchronized snapshot of remote systems.
- To replay archived knowledge, supply nondecreasing ALFRED dates, at or after the base cutoff and no later than today. Only ALFRED jobs accept a vintage. A requested date means evidence available by that day. It need not be an actual release day. The monitor does not enumerate all vintage dates automatically.

## Failure and revision semantics

A missing, ambiguous or invalid API cell fails the entire collection. The archive records the error, retains the last valid panel and emits no fabricated withdrawal. Explicit withdrawals can be represented in the [file workflow](FILES.md). Timeouts use 20 seconds per network operation. Responses are capped at 4 MiB per request. Transient errors have up to three attempts with bounded waits. Redirects are rejected.

Each successful poll records normalized observations. A source receives a complete dated snapshot only if a monitored value changes. Repeated identical values generate no alerts. A later intraday correction to a monitor-created snapshot replaces that day in the current day-level panel. Earlier run states and their alerts remain retrievable by run number. Baseline releases cannot be overwritten. Studio's day-level history may therefore show fewer transitions than the inbox. The last accepted panel cutoff can precede the latest successful check.

One affected claim generates one event per run, even if several inputs move. Kinds are `support_lost`, `support_gained`, `evidence_gap`, `evidence_available`, `value_changed` and `offset`. A joint change identifies touched inputs. It cannot establish which single input caused a change. The `offset` label means the exact computed result stayed fixed.

## Persistence and trust

SQLite stores the fixed job, deduplicated panel states, hash-linked runs and separate acknowledgements. Raw bodies, credential-bearing URLs and authorization headers are excluded. Receipts record raw response hashes and selected observations. Independent comparison with raw responses requires separate secure retention. `verify` recomputes the run chain, replays normalized changes with the bundled verifier and compares decisions and state references. It does not refetch sources. Save the printed head outside the database if rollback detection matters. Anyone with write access can rebuild an unsigned chain.

The export contains the selected state, the most recent 30 checks ending at that state and current acknowledgements for their alerts. Full history remains in SQLite. Treat exports and monitor metadata as unsigned. Studio verifies the panel digest and computes findings locally. Use trusted archives and restrict access to both the exports and database. Rotate to a reviewed new base before reaching the [v2 bounds](V2.md#limits). Back up the SQLite database while the process is stopped.
