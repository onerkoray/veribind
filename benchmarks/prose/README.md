# Prose-72.1 · Text scanner development cases

This suite exercises the candidate reader before a formula is selected. The separate Revision-50.1 suite starts from defined predicates and tests arithmetic and release history. Neither measures publication quality in the field.

## Reproduce

From the project root with Node 24, run `node scripts/prose_bench.cjs --check`. The dashboard runs the same 72 cases under **Scan text → Text benchmark → Run locally**. It never passes the current draft to this benchmark. The CLI also scores the attributed public excerpts.

- [cases.psv](cases.psv) contains 36 illustrative lines per language. Twenty-four lines each have one target occurrence, twelve have none. The empty span is a control. An empty unit means the text gives no explicit supported unit. Dates, currencies, ranges, approximations and identifiers in controls should remain visible for manual handling but must not offer a default binding.
- [excerpts.json](excerpts.json) contains short excerpts with source URLs from TÜİK, TCMB, BLS and BEA. Line wraps were joined. The expected fields are literal expression, unsigned or explicitly signed numeric value, and unit. For the decrease, 0.5 is the displayed magnitude. The operator for a stated exact amount is equality. A direction decision may still be required.
- [expected.json](expected.json) is the reviewed regression snapshot of the scorer output including data digests. A changed output fails the check. [baseline-0.9.json](baseline-0.9.json) was produced with the same scorer and the scanner from local commit 0933835. The suite was written after that version. Both examples and errors informed development. These are internal labels, with no blinded or held-out evaluation.
- To reproduce the baseline in a checkout with history, run `git show 0933835:site/scan.cjs > previous.cjs` in a POSIX shell, then `node -e "console.log(require('./scripts/prose_bench.cjs').score(require('./previous.cjs')))"` from the project root. The ZIP omits Git history.

## Counting

The scorer counts candidates with a value in the default number format. It matches the exact start and end, original token, decimal string and unit. A wrong value or unit counts as one extra and one miss. Each target also has an operator. A missing or wrong hint cannot contribute to the operator hits. Precision is hits on expressions divided by all default bindings. Recall is hits on expressions divided by all targets. A control passes when the default binding list is empty. Error rows use one-based file lines including the header.

| Development cases | 0.9 | 0.10 |
| --- | ---: | ---: |
| Exact numeric expressions | 48/48 | 48/48 |
| Extra eligible occurrences | 22 | 0 |
| Exact expressions with correct comparator | 28/48 | 48/48 |
| Controls with no eligible occurrence | 12/24 | 24/24 |

The public subset adds 12 expressions in eight short passages. The current scanner found 12, yielded no extra eligible expressions, and proposed eight correct comparisons. It left four comparisons open. It asked for direction on one decline. These excerpts were selected for inspection and also informed improvements. A small set of short excerpts cannot establish robustness on novel prose. Formula ranking, mixed-format overrides, reviewer agreement and omissions in complete documents require separate evaluation.

## Use and attribution

The synthetic cases and scorer are distributed with the project. The short quotations in excerpts.json retain their original attribution and are excluded from the code license. The statistical agencies have no role in this evaluation. For a new study, freeze the implementation, independently annotate full documents, preserve omitted items and report agreement before adjudication.
