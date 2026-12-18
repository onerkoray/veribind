# Revision-25.1

A small, versioned conformance suite for publication replay. Twenty-five illustrative predicates use official observations for 2025 Q1 across 15 releases and five publishing institutions. Each panel uses its own local definitions and release calendar. The Markdown sentences and thresholds are authored examples. They are not quotations from the agencies. Do not pool different national growth rates as a harmonized series.

| Panel | Cases | Evidence and interpretation |
| --- | ---: | --- |
| [US](../../examples/us-brief/README.md) | 9 | BEA and BLS, annualized changes. Independent calendars and reversals |
| [Euro area and EU](eu.json) | 6 | Eurostat quarter-on-quarter GDP and employment, [30 April](https://ec.europa.eu/eurostat/web/products-euro-indicators/w/2-30042025-ap), [15 May](https://ec.europa.eu/eurostat/web/products-euro-indicators/w/2-15052025-ap), [6 June](https://ec.europa.eu/eurostat/web/products-euro-indicators/w/2-06062025-ap). The initial supplied GDP release has no employment row |
| [UK](uk.json) | 5 | ONS quarter-on-quarter GDP, GDP per head and production, [15 May](https://www.ons.gov.uk/economy/grossdomesticproductgdp/bulletins/gdpfirstquarterlyestimateuk/januarytomarch2025) and [30 June](https://www.ons.gov.uk/economy/grossdomesticproductgdp/bulletins/quarterlynationalaccounts/januarytomarch2025) |
| [Canada](ca.json) | 5 | Statistics Canada quarter-on-quarter growth, [30 May](https://www150.statcan.gc.ca/n1/daily-quotidien/250530/dq250530a-eng.htm) and [29 August](https://www150.statcan.gc.ca/n1/daily-quotidien/250829/dq250829a-eng.htm). Compare the same first quarter in both releases |

## Reproduce

Run from the repository root. The first two commands use the native verifier. The external scorer requires only Python 3.10+.

~~~sh
cargo build --locked
python scripts/benchmark.py --suite 25
python scripts/benchmark.py --suite 25 --emit > predictions.csv
python scripts/benchmark.py --suite 25 --predictions predictions.csv > scores.json
~~~

Run a competing method on the panel files without using `expected.csv` as input. Supply a UTF-8 CSV with the exact header below. One ID per row, using the panel prefix and local claim ID. Dates follow [v2 replay](../../docs/V2.md). Compare data at the precision printed by each authority. NA marks an unavailable value.

~~~csv
id,before,after,initial,final,impact,flips
ca/trade,0.5,0.5,supported,supported,unchanged,0
~~~

The Canadian check subtracts imports from exports. Both 1.6 − 1.1 and 1.4 − 0.9 equal 0.5 percentage points. The lineage records a joint offset while the endpoint impact is unchanged. The Euro area GDP floor follows 0.4 → 0.3 → 0.6 against an inclusive 0.4 threshold. Both endpoints pass and the path crosses twice.

- `initial` and `final` are supported, contradicted or insufficient_evidence. A flip requires adjacent supported and contradicted observations in either direction. An evidence gap interrupts adjacency.
- `impact` compares endpoints. Missing endpoint evidence yields indeterminate. Otherwise a support change yields conclusion_changed, a numerical change with stable support yields value_changed, and equal results yield unchanged.
- Exact match requires all six fields. Decimals compare numerically. Other fields use exact tokens. Coverage divides supplied IDs by expected IDs. Missing predictions fail every field and enter the absent column. Unknown IDs, malformed rows and duplicates are errors.
- Confusion rows represent reference impacts. Per-class F1 equals twice the diagonal divided by the sum of the corresponding row and column totals. The macro average includes classes present on either side. Global and panel scores include field accuracies and failed IDs.
- The native run fails on mismatch and checks document bindings. External comparisons return a report even for incomplete predictions. The browser reruns the embedded panels and checks canonical display strings. It does not grade external CSV files.

[The manifest](manifest.json) pins inputs, documents and the hand-specified answer key by SHA-256. Preserve the current suite when adding cases to a new version. Include a source URL, release date, unit definition, missingness rationale and an independently reviewable calculation. A passing score is a regression result on public cases, with correlated claims and one reference period. Independent adjudication, a blind test set and DOI archival remain outstanding.
