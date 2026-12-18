# US economic brief · 2025 Q1

The two documents contain nine invented statements anchored at specific lines. Observations are annualized rates of change from the previous quarter, stated in percent at published precision. The selected snapshots come from two distinct publication calendars. They need not be statistically independent. They describe different quantities. The illustrative spread is an arithmetic comparison with no causal interpretation.

The BEA values and primary links are documented in [the original reference case](../../benchmarks/README.md). BLS observations refer to the nonfarm business sector. Read the first-quarter revisions section when the release title names Q2.

| BLS publication | Productivity | Unit labor costs | Locator |
| --- | ---: | ---: | --- |
| [May 8](https://www.bls.gov/news.release/archives/prod2_05082025.htm) | −0.8 | 5.7 | Table A1, previous quarter |
| [June 5](https://www.bls.gov/news.release/archives/prod2_06052025.htm) | −1.5 | 6.6 | Table A1, previous quarter |
| [August 7](https://www.bls.gov/news.release/archives/prod2_08072025.htm) | −1.8 | 6.9 | First-quarter revisions |
| [September 4](https://www.bls.gov/news.release/archives/prod2_09042025.htm) | −1.8 | 6.9 | First-quarter values explicitly unchanged |

## Hand check for brief.md, line 5

| Knowledge date | ULC growth | PCE inflation | Spread in pp | Below 3 pp? |
| --- | ---: | ---: | ---: | --- |
| May 29 | 5.7 | 3.6 | 2.1 | Yes |
| June 5 | 6.6 | 3.6 | 3.0 | No |
| June 26 | 6.6 | 3.7 | 2.9 | Yes |
| August 7 | 6.9 | 3.7 | 3.2 | No |
| September 4 | 6.9 | 3.7 | 3.2 | No |
| September 25 | 6.9 | 3.4 | 3.5 | No |

Equality fails a strict upper bound. The last release changed the number without causing another reversal. Across both documents expect five flags, four final contradictions and eight adjacent flips. Run `python scripts/check_publication.py` from the repository root after building the CLI. This checks exact English bullet lines at the supplied locations and lists the review items. It does not infer formulas from prose or find unmarked claims. Source locators are provided with the panel. Automated remote retrieval and independent double annotation are pending.
