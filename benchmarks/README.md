# Revision impact seed cases

These 12 dependent checks are transcribed from one US quarter. They exercise replay and boundary behavior. They cannot estimate accuracy on unseen populations. The bulletin sentences and thresholds were constructed for this example. The BEA supplied the observations.

| Release | Real final sales to private domestic purchasers | Real GDP | Real GDI | PCE price index |
| --- | ---: | ---: | ---: | ---: |
| [Advance, April 30](https://www.bea.gov/news/2025/gross-domestic-product-1st-quarter-2025-advance-estimate) | 3.0 | −0.3 | unavailable | 3.6 |
| [Second, May 29](https://www.bea.gov/news/2025/gross-domestic-product-second-estimate-corporate-profits-preliminary-estimate-1st-quarter) | 2.5 | −0.2 | −0.2 | 3.6 |
| [Third, June 26](https://www.bea.gov/news/2025/gross-domestic-product-1st-quarter-2025-third-estimate-gdp-industry-and-corporate-profits) | 1.9 | −0.5 | 0.2 | 3.7 |
| [Annual update, September 25](https://www.bea.gov/news/2025/gross-domestic-product-2nd-quarter-2025-third-estimate-gdp-industry-corporate-profits) | 1.9 | −0.6 | 1.0 | 3.4 |

All observations are annualized percentage changes from the preceding quarter. Use the first-quarter comparison table of June 26 for the first three columns of vintages. For September use the updated **First Quarter 2025** table inside the second-quarter release. All calculations use the displayed precision. A missing cell is absent from the snapshot.

The CSV holds independently specified expected values, endpoint statuses, impacts and counts of adjacent flips. NA means absent. The June 25 cutoff tests a day without a release. September's exact threshold tests equality. The Rust test reads every CSV row. Run `cargo test --locked reference_vectors`. The Python oracle uses generated decimals and is a separate engineering check.

Before publishing a research dataset, collect multiple independent periods, series and agencies. Store stable locators and hashes for permitted raw material, double-code evidence independently, adjudicate disagreements and retain decision notes. Split by underlying release family to avoid leakage. Report endpoint status accuracy, macro F1 by impact, missing-evidence recall, exact flip count and coverage. Separate ingestion failures from wrong predictions. Freeze the cases and data rights before assigning a dataset DOI.

See [Revision-25.1](international/README.md) for the international v2 suite and external CSV scorer.
