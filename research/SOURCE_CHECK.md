# Revision-50.1 source cross-check · 18 December 2026

The second pass covers 25 selected releases across nine panels. It compared 92 reported values and seven absences against the panel snapshots. Replaying the reconstructed inputs with the Fraction interpreter yielded 123 claim-date pairs and 50 matching endpoint and flip records. There were zero observed discrepancies. This exercise is internal. Independent human adjudication remains pending.

## Method

The source order, series IDs and vintage keys come from [the observation index](../benchmarks/revision-50/observations.csv). The second pass extracted the numeric values from the source pages separately. It used server-rendered tables for BEA and Eurostat, Table 2 for BLS, ONS chained-volume tables and production paragraphs, and Statistics Canada narrative releases. [The ledger](source-check.csv) gives the exact source address, field locator, value or NA and a capture hash where available. NA means absent from the specified part of the release.

The HTTP download for the [30 May Canadian release](https://www150.statcan.gc.ca/n1/daily-quotidien/250530/dq250530a-eng.htm) returned status 522. Four figures were transcribed from the separately retrieved web text in the headline, exports, imports and household spending paragraphs. Its capture hash is intentionally blank. The other 24 captures were parsed locally. The package omits copies of publisher HTML. Dynamic page bytes can vary.

Run `python scripts/source_check.py` at the repository root to compare the ledger to the snapshots and reconstruct the paths offline. The script replaces source observations before evaluating formulas, then loads the expected labels. It exits 1 for disagreements. This pass shares the panel mappings, formulas and reference interpreter. It cannot establish reviewer independence, release completeness, economic interpretation, source authenticity or representative performance.

For a fresh extraction, on a disposable copy, save the trusted source HTML in the order of first unique URL in the observation index as `0.html` through `24.html`, skipping `13.html`. Install Beautiful Soup 4 in a separate environment and run `python scripts/source_check.py --capture CACHE`. This rewrites the ledger. Review the Canadian release manually, update the fixed transcription if necessary, and review changes to the source layouts before using a new ledger. Keep the original version for comparison.

## Independent review

Give each reviewer a separate copy of the blind ZIP only. The packet omits the expected labels, code, study, computed reports and cross-check. Its contents are tested against an allowlist. Use separate reviewers who have not seen the labels. Preserve their unedited submissions and any conflicts. Compare complete sheets with `python scripts/study.py --compare a.csv b.csv`. Have a third person resolve each disputed field against the source and record the rationale. Confirm both reviewers' provenance and the absence of unresolved items before describing the data as adjudicated. The comparison utility cannot verify human participation.
