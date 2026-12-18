# Revision-50.1

Fifty constructed quantitative predicates, nine panels, six quarters and 25 selected releases. This is an open conformance set. The thresholds are illustrative and were chosen after viewing releases. Agency data and the authors' predicates have different origins. All sources are linked in [observations.csv](observations.csv), including unavailable cells. No independent human adjudication has taken place.

## Run from the extracted archive root

Python 3.10+ and its standard library are sufficient for the reference method and external scoring. The software repository adds native replay, WASM and the performance harness.

~~~sh
python scripts/reference.py > predictions.csv
python scripts/benchmark.py --predictions predictions.csv
python scripts/study.py --results predictions.csv
~~~

An external method should consume only the panel inputs. Return UTF-8 CSV using the exact header in [annotation.csv](annotation.csv). The six fields are publication value, last value, publication status, last status, endpoint impact and the count of adjacent determinate support reversals. Values use exact decimal comparison. An unavailable operand produces `NA` and `insufficient_evidence`. Missing predictions count as errors. The scorer reports coverage, exact match, field accuracy, impact confusion, macro F1 and per-panel results. The [original protocol](../international/README.md) defines the classes and scoring rules. Pass `--suite 25` for the earlier version.

The independent reference interpreter supports the names, subtraction, absolute value, two-input means and basis point conversions used here. It reads no labels. `--compare target/debug/veribind` additionally checks all event dates, values and statuses against the compiled verifier. A panel is one period. At every relevant event select the latest release per contributing source. Omitted series stay missing. Each flip needs two consecutive observations with opposite determinate statuses.

## Sampling and attribution

The first 25 IDs are unchanged from [Revision-25.1](../international/README.md). For US documentation see [BEA](../README.md) and [BLS](../../examples/us-brief/README.md). The extension uses Eurostat, Euro indicators, **Growth rates of GDP in volume**, seasonally adjusted. Within each country row take the target quarter under change from the previous quarter, the fourth numeric cell. Ignore the year-on-year block. Two selected dates per panel omit some intermediate releases. Only the supplied path is scored.

| Panel | Period | Preliminary flash | Later GDP and employment |
| --- | --- | --- | --- |
| [q252](q252.json) | 2025 Q2 | [30 Jul 2025](https://ec.europa.eu/eurostat/web/products-euro-indicators/w/2-30072025-ap) | [5 Sep 2025](https://ec.europa.eu/eurostat/web/products-euro-indicators/w/2-05092025-ap) |
| [q253](q253.json) | 2025 Q3 | [30 Oct 2025](https://ec.europa.eu/eurostat/web/products-euro-indicators/w/2-30102025-ap) | [5 Dec 2025](https://ec.europa.eu/eurostat/web/products-euro-indicators/w/2-05122025-ap) |
| [q254](q254.json) | 2025 Q4 | [30 Jan 2026](https://ec.europa.eu/eurostat/web/products-euro-indicators/w/2-30012026-ap) | [6 Mar 2026](https://ec.europa.eu/eurostat/web/products-euro-indicators/w/2-06032026-ap) |
| [q261](q261.json) | 2026 Q1 | [30 Apr 2026](https://ec.europa.eu/eurostat/web/products-euro-indicators/w/2-30042026-bp) | [5 Jun 2026](https://ec.europa.eu/eurostat/web/products-euro-indicators/w/2-05062026-ap) |
| [q262](q262.json) | 2026 Q2 | [30 Jul 2026](https://ec.europa.eu/eurostat/web/products-euro-indicators/w/2-30072026-ap) | [7 Sep 2026](https://ec.europa.eu/eurostat/web/products-euro-indicators/w/2-07092026-ap) |

Denmark has no row in these five selected flash tables. This makes no assertion about releases elsewhere. Ireland's 2026 flash releases carry a CSO Frontier Series caveat. Interpret large revisions with caution. Cross-country differences and unweighted means are arithmetic tests. They have no official aggregate interpretation. Cases share inputs, and the extension overrepresents European GDP. Do not extrapolate to other subjects or infer a population success rate.

## Human review and rights

Give each reviewer a separate copy of the panel JSON, bound Markdown, source URLs and blank annotation sheet. Withhold expected labels, this analysis, machine predictions and the other reviewer's sheet. Ask them to check the source, date, unit, sign, formula, threshold, missingness and path. Capture the location and rationale for disputed items separately. Run `python scripts/study.py --compare a.csv b.csv` on two complete files. A third reader should adjudicate disagreements against the original releases, record changes and version any corrected labels. The comparison tool cannot verify reviewer independence.

Apache-2.0 covers software. Keep source attribution with extracted figures. No blanket relicensing of agency data is asserted. Complete the rights and review checks in the [archival plan](../../research/ARCHIVE.md) before public deposition.
