# Local files and revision discovery

The ZIP includes a self-contained Node 24 CLI, `dist/veribind-files.cjs`. Studio runs the same readers offline. Both send a v2 panel to the Rust verifier compiled to WebAssembly. The native Rust CLI continues to accept JSON. Source checkouts need the [build steps](../README.md#build-the-single-file-studio).

## Try an audit

Open the US example in Studio and select **Lineage → Add to panel**. Select **one** file in [examples/files](../examples/files). The CSV, XLSX, SQLite and Parquet files encode the same eight releases. Expect eight equivalent snapshots and no new decisions. Use **Open** instead to start a new panel from the same file. This generates equality checks against the first available value of each series. Publication defaults to the earliest input date. A series can lack evidence at that date. The generated document name is a placeholder. For actual editorial decisions use an authored v2 panel with explicit predicates and real document locations.

~~~sh
node dist/veribind-files.cjs --base examples/us-brief/panel.json examples/files/us.xlsx > scan.json
node dist/veribind-files.cjs --base scan.json --lineage > trace.json
node dist/veribind-files.cjs --panel examples/files/us.parquet > panel.json
cargo run --locked -- check panel.json --json
~~~

Open `scan.json` directly in Studio. Use **Export → Revision lineage** to download the graph. An exported review session preserves coordinates and notes. The plain panel alone omits file coordinates. The bundled US example uses the CSV as its local transcription. Adding equivalent files retains existing coordinates and fills absent ones.

## Input table

Each record states a value for a single series, source, release day and reference period. Use an explicit empty value for unavailable evidence. For example, a synthetic inbox can contain the following two files or a single combined file with one header.

~~~csv
period,source,date,series,unit,value
2025-Q1,office,2025-05-01,sales,percent,2.5
2025-Q1,office,2025-05-01,gdp,percent,-0.2
2025-Q1,office,2025-06-01,sales,percent,1.9
2025-Q1,office,2025-06-01,gdp,percent,-0.5
~~~

| Field | Contract |
| --- | --- |
| period | One reference period matching the base, such as 2025-Q1. Alias reference_period |
| source | Owning institution ID. Alias source_id |
| date | Gregorian release date YYYY-MM-DD. Aliases vintage and release_date |
| series | Globally unique ID in the panel. Aliases series_id and indicator |
| unit | count, scalar, index, percent, pp or bps |
| value | Plain decimal with dot, optional minus, up to 18 integral and 9 fractional digits. Null or blank means missing. Enter 2.5 for 2.5 percent |
| edition, locator | Optional release label and URL or citation, consistent per release. Defaults to day and local file hash references |
| publisher, subject | Optional consistent source and series labels. Default to IDs for new panels |

IDs start with a lowercase ASCII letter and allow digits, lowercase letters, periods and underscores, up to 80 characters. Source IDs may also contain hyphens. Column names ignore case and surrounding spaces. Internal spaces map to underscores. Include one header row. Additional simple columns are ignored after structural checks. Do not use formatted thousands, percentages, decimal commas or scientific notation. Store ambiguous or high-precision numbers as text. A binary float may have lost precision before ingestion.

| Reader | Selection and limitations | Coordinate |
| --- | --- | --- |
| CSV or TSV | UTF-8, common delimiters including semicolon, quoted fields, blank records skipped | One-based logical record including header and value column |
| Excel | XLSX with a single sheet or a sheet named observations, internal sheet parts, ISO dates or five-digit Excel day serials. Supply plain cells. Selected sheet formulas, errors, booleans, external link parts and macros are rejected. Legacy XLS is unsupported | Sheet and A1 cell |
| SQLite | A standalone checkpointed database with an ordinary observations table and unshadowed rowid. Copy read in memory using query-only mode. No SQL input, joins, views or WAL recovery | Table and rowid in this file |
| Parquet | Flat primitive columns, ISO or day dates, signed DECIMAL scale 0–9. Nested and repeated fields are unsupported | One-based file row and column |

## Discovery and provenance

Pass one or more files or directories to scan their direct children. Each scan groups by source and day, sorts events by their release dates, and skips identical files by SHA-256. Distinct files may supply different cells in one release if metadata agree. Duplicate cells, conflicting historical snapshots, unknown base IDs, changed units, and mixed periods reject the batch. Equal values at an existing date reuse the original metadata. A new dated release with equal values still records a point. A new date may extend the comparison cutoff. The publication date and existing claims stay fixed on append.

**Supply complete snapshots for each source.** An omitted series or blank in a new release withdraws an earlier value. An absent file does not retract a stored release. No implicit carry-forward within a publisher's new snapshot occurs. Check the reference period, definitions, denominator and coverage before acting on alerts.

The default import bundle stores panel text, its digest, cell evidence, imported and equivalent release IDs, duplicate files and affected claim IDs. The affected list covers changed inputs on newly imported days and differences in prior evaluation inputs after backfill. Use the lineage or full report for the entire window. The CLI returns 2 for invalid input and 0 for success. With `--fail-on-flip` a valid replay with any adjacent supported/contradicted flip anywhere in the selected window returns 1 after writing output.

The version 1 lineage JSON has these joins.

- `edges` connects each input series to a claim, expression, document and line.
- `evaluations` records every claim step, exact fraction, displayed value, status and missing inputs. Each entry in `reads` links to an origin or is null before any visible release.
- `origins` keys are `source/date/series`. Each has a value or null and release metadata. Supplied cells add file name, SHA-256, format, location and trimmed reader value. Omitted cells have no coordinates.
- `changes` links earlier and current origins. It distinguishes introduction, revision, withdrawal and restoration. Counts also cover initial, unavailable and unchanged cells. History before or on publication is separate from post-publication effects. Future records beyond the cutoff are excluded.
- A linked decision reports before and after values and support. An offset means changed inputs with an identical exact result. Indeterminate means at least one result is unavailable. Joint updates reflect one atomic evaluation of multiple changes. The software does not assign unique causation.

## Watch an inbox

Use Python 3.10+, Node 24, an existing directory and one watcher per state file. On the first run choose an unused state path. Put completed releases into the inbox by atomic rename. Keep source and state separate. For example, run this from the ZIP root with a new folder.

~~~sh
mkdir incoming
python scripts/watch.py incoming --base examples/us-brief/panel.json --state review.json --seconds 5
~~~

The watcher scans file hashes twice before accepting a stable batch, checks again after parsing and atomically replaces its own state only after a valid update. It ignores hidden and Excel temporary files. Logs include the new release and affected claim IDs. Open `review.json` in Studio. Stop with Ctrl+C. Restart with the same base and state to continue. Use `--once` for a single immediate scan from a scheduler. Use a new state if the base bytes change. Remove a processed file from the inbox to archive it elsewhere without losing its stored observations. Retain original files for independent verification. The watcher cannot determine whether a publisher has finished writing a file or discover remote releases.

## Boundaries

Up to 32 files, 16 MiB each, 32 MiB combined, 16,384 input records, 64 columns. Selected Excel parts and declared Parquet row groups have a 32 MiB expansion budget per file. [V2 limits](V2.md#limits) also apply, including 1 MiB for the normalized panel. Use small trusted files. Hashes identify local bytes. They cannot authenticate a source or prove that the declaration in a saved bundle is genuine. See [security](../SECURITY.md).
