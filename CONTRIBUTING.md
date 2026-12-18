# Contributing

Start with a minimal, redistributable panel and the expected timeline. Attach the primary source, vintage, period, units and precision. Use synthetic data for private reports. Explain the intended behavior for missing values and equality.

~~~sh
cargo fmt --all -- --check
cargo clippy --locked --workspace --all-targets -- -D warnings
cargo test --locked --workspace
cargo build --locked
python scripts/oracle.py
python integrations/gird/test_export.py
~~~

For Studio changes, follow the README build and run the parity check. `node scripts/mutation.mjs [count] [seed]` replays seeded malformed and value-edited panels. Each must exit 0, 1 or 2 without a panic, and accepted reports must match WASM. Optional developer checks use Python 3.10+, jsonschema 4.x, Playwright and Chromium.

~~~sh
python scripts/schemas.py
python scripts/browser_smoke.py
~~~

Set CHROMIUM_PATH for a local browser executable or install the Playwright Chromium browser. Run the external checks described in docs/INTEGRATIONS.md when changing adapters. Avoid platform-specific path assumptions. Use Python 3.10+ for the strict zip operation in the oracle.

Update both schemas, fixtures and the specification for wire changes. Version incompatible changes. Keep the shared kit and font notices intact. Review package licenses and regenerate notices after dependency updates. The preview ZIP includes generated HTML for convenience. Commit the sources and rebuild the HTML from them.

Phase 2 adds `python scripts/v2_oracle.py` and `python scripts/check_publication.py`. Keep the independent Fraction checks and the release timeline checks separate. The browser smoke test covers both panel versions, the new release form, local source import, CSV export and session restore.

Run `python scripts/test_files.py` and `python scripts/benchmark.py` after the Studio build. Keep `dist/readers-LICENSE.txt` alongside the generated CLI when distributing it. Optional fixture regeneration uses openpyxl 3.1 and PyArrow 21 via `python scripts/fixtures.py`. Container metadata may vary. Test the normalized contents across all four files.

Run `python -m unittest discover -s tests -v` after building the Node bundle. Monitor tests use synthetic responses and archived observations. CI requires no provider credentials. Keep network probes separate from deterministic tests.

After building Studio, run `python scripts/build_site.py`. Use `python -m team schema` to regenerate `schemas/team-openapi.json` after API changes. See the [team checks](docs/TEAM.md#verification) for disposable PostgreSQL and browser tests. Never use real notification recipients in automated tests.
