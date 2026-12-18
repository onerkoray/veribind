# Revision-50.1 · independent worksheet

Record your reviewer code and date in `review-notes.csv`. Work alone. Disclose any prior exposure to the labels and any conflicts to the coordinator. Return your completed copy privately. Do not look up existing predictions. These are constructed sentences based on attributed public releases.

1. For each folder, open `panel.json`, then the Markdown named by each claim. Check the precise sentence, comparator and unit at its one-based line. The folder name followed by a slash and the claim ID identifies the row in `annotation.csv`.
2. Check release URLs, period, units and signs against the original source. Record a specific table or paragraph and any disagreement in `review-notes.csv`. In Eurostat GDP tables use the reference quarter in the quarter-on-quarter block. Missing entries apply only to the chosen release.
3. Start at publication. For each dependency take its own source's latest full snapshot on or before that date. Repeat at every distinct subsequent date of a contributing source through the cutoff. Simultaneous updates are one step. Do not carry omitted values forward.
4. Evaluate subtraction, absolute values, arithmetic means and basis points (100 per percentage point) exactly. Compare the result with the fixed threshold. Use `supported`, `contradicted` or `insufficient_evidence`. The operators ge, gt, le, lt and eq mean ≥, >, ≤, < and =.
5. In `annotation.csv` enter initial and final numeric values using decimal points or `NA`. Enter the two statuses. For an unknown endpoint mark `indeterminate`. Otherwise choose `conclusion_changed` for opposite endpoint statuses, `value_changed` for different values with the same status, or `unchanged` for equal values with the same status. Count flips only across adjacent known opposite statuses. Missing evidence breaks adjacency.

Keep all 50 rows in both files. A second reviewer will work separately. A third reader will resolve disagreements against source material. The completed annotations and individual sign-offs belong to the coordinator. No permission to redistribute publisher material is implied.
