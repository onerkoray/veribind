# Ecosystem checks

Run from the repository root after `cargo build --locked`. The extra tools are optional for standalone replay.

## ClaimTrace 0.2.0

~~~sh
npm ci --ignore-scripts --prefix integrations/claimtrace
node integrations/claimtrace/check.mjs
node integrations/claimtrace/test.mjs
~~~

The bridge reads the BEA fixture, derives a temporary publication CSV and v1 manifest, and launches the installed ClaimTrace binary with row selectors and a difference computation. It checks each marked figure at one decimal and joins returned locations to Veribind findings by claim ID. The sample English line template also checks comparator, threshold and unit. Edited values, thresholds and comparators are negative tests. This bridge has a specific headline, publication line and precision. It covers the marked lines of this bulletin only. It does not parse arbitrary Markdown semantics. Redirect the resulting enriched report separately. Its additional markdown fields extend the strict core schema.

## asof-contract 0.4.0

~~~sh
cargo +1.90.0 install --locked asof-contract --version 0.4.0
python integrations/asof/crosscheck.py
~~~

Install Rust 1.90 first if needed. The script converts Q1 to [2025-01-01, 2025-04-01) and gives each observation a half-open knowledge interval. It checks six knowledge days and five operand lookups per day. It expects no advance GDI. This independent regression check keeps asof-contract outside the WASM dependency tree.

## GIRD SQLite schema 9

~~~sh
python integrations/gird/test_export.py
python integrations/gird/export.py --help
~~~

Supply a trusted, local schema 9 SQLite database. The public dashboard CSV ZIP has a different layout. Use a single eligible pair with matching signatures and exact release days. The positional arguments after the database are series, ISO, year, earlier vintage ID, later vintage ID, exact source unit, equivalent Veribind unit and decimal threshold. The following shell example expects these variables to be set from your catalog.

~~~sh
python integrations/gird/export.py "$DB" "$SERIES" "$ISO" "$YEAR" "$OLD" "$NEW" "$SOURCE_UNIT" "$UNIT" "$THRESHOLD" > panel.json
cargo run --locked -- check panel.json --json
~~~

Only eligible pairs and day precision are accepted. The export keeps integer nano-units exact. A reviewer must check the unit mapping, signatures, original data licenses, release identifiers and source record. No conversion occurs. Cite the [GIRD distribution](https://github.com/onerkoray/gird) and the underlying editions used. Tests use a synthetic projection of the relevant SQL columns. Full snapshot compatibility still needs a real archive run.
