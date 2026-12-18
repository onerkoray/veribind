# Follow a published draft across releases

Choose **Compare releases** in the dashboard. These are illustrative statements on archived releases. The four English readings include a threshold that loses support in June and recovers in September. Selecting only the endpoints would miss both reversals. Choose **Türkçe örnek** to compare two statements on the same line about US employment. The equality fails in July, the lower bound in August.

## Review your own draft

1. Open **Scan text → Edit input**. Load the original UTF-8 text, its number format and the original v2 panel. Select **Scan numbers**.
2. Restore the original scan record or confirm the relevant numbers. Check the period, threshold, direction, operator, unit and formula. Export this baseline before proceeding.
3. Choose **Compare update** and select the later panel. Open **Needs attention** and inspect each marked number and release. **Inspect in Studio** opens the recalculated panel. Multiple readings may share a line.
4. **Export changes** saves a report for this interval. **Save updated record** saves decisions and the full replay for the next update. Returning to Scan text leaves the original scan in place.
5. For the next cycle use the same text, the exact later panel file and the updated record. Keep each pair together. Preserve earlier files for audit.

The old record must match the running engine, normalized draft, locale and exact original panel bytes. Records from 0.10 require a fresh scan and confirmation here. Keep the original application for historical replay. An edited article, corrected historical data, a changed definition or an added source requires a new baseline. The comparison accepts an advancing `as_of` with unchanged definitions and source order. Each release list must preserve its original prefix. Newly appended releases must postdate the old cutoff. Object key order in the new panel is immaterial. A complete historical replay must match before new results are returned.

## Offline command line

Use Node 24 from the extracted package root. Write to fresh filenames to preserve your original files.

~~~sh
node scripts/scan.cjs compare en examples/compare/draft.txt examples/compare/previous.json examples/compare/record.json examples/us-brief/panel.json > changes.json
node scripts/scan.cjs compare en examples/compare/draft.txt examples/compare/previous.json examples/compare/record.json examples/us-brief/panel.json --record > next.json
node scripts/scan.cjs verify en examples/compare/draft.txt examples/us-brief/panel.json next.json
node scripts/scan.cjs compare tr examples/scan/tr.txt examples/compare/tr-previous.json examples/compare/tr-record.json examples/tr-bulten/panel.json
~~~

The compare command exits 0 on successful computation, including flagged or partial reviews. It exits 2 for invalid input or no confirmed reading. A successful comparison conveys no publication approval. The [strict bulletin check](REVIEW.md) uses a separate contract.

## Read the result

- `veribind_comparison: 1` includes hashes, cutoffs, counts and one item per confirmed reading. Index and UTF-16 offsets are zero-based, with an exclusive end. Line numbers start at one. Pending and skipped readings stay in the new scan record.
- The first point holds the last applicable evidence at the old cutoff. Each transition follows a later relevant release. Only direct supported ↔ contradicted steps count toward `reversals`. An evidence gap breaks the chain.
- `attention` includes any contradiction or gap from the baseline onward, even when support returns. A previously disputed reading can require attention without changing. `changed` includes changes in evidence or formula inputs, even if the exact result stays the same.
- The summary prioritizes changes of support and evidence over numeric movement. Check `transitions` for each step and `points` for exact values and affected inputs. Previous cycles are excluded from this interval.
- Both JSON downloads omit the draft paragraphs but retain identifiers, hashes and financial or statistical values. Handle them as sensitive. The browser comparison reads local files without contacting a data provider. It cannot authenticate a source or infer editorial intent.

## Maintaining the examples

After rebuilding the WebAssembly runner for a new version, run `node scripts/comparison_examples.cjs --write` and review the changes to the two demonstration pairs. Run it without arguments to check the files. Build Home again after changing examples. The command uses explicit decisions for the two bundled drafts only.
