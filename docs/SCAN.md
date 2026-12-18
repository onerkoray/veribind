# Scan a draft

Use **Scan text** on the dashboard to locate numeric expressions in free prose. Each occurrence has its own position and decision, even when the same number appears twice in one paragraph. Source files stay local. The scanner and the Node verifier share [one implementation](../site/scan.cjs). Use [Bulletin review](REVIEW.md) for the separate, strict publication checklist.

## Reading checks in 0.10

**Needs attention** shows pending items with alternate readings, decreases or unsupported contexts. Dates, page references, approximations, currencies and ranges that the scanner recognizes remain visible for manual review. They cannot be replayed as single exact amounts. Other patterns can still be missed. Skipping records a reason and leaves the decision to the editor.

Under **Edit input → Mixed formats**, choose **Scan numbers**. Select 0.2%, then choose English and a signed change. A decrease expressed as a positive amount needs a sign decision if the direction rule fires. Choose magnitude only for a formula returning a positive magnitude. Check the comparison on the signed quantity, since a greater fall can mean a smaller signed value. The suggested GDP formula is optional. Word overlap is calculated from the preceding clause and panel subject names. Ties and empty matches yield no suggestion.

Version 2 records retain per-occurrence locale changes and sign selections. Restoration recalculates permitted readings and rejects unsupported changes. Keep 0.9 for old records. Rescan and review the original inputs for the new engine. [Prose-72.1](../benchmarks/prose/README.md) covers expressions and comparison hints. It does not measure the formula suggestion.

## Reproduce the examples

The dashboard opens a [Turkish draft](../examples/scan/tr.txt) with the [payroll panel](../examples/tr-bulten/panel.json). This is an illustrative paragraph written for this exercise. For the public sources and the limits of this historical rehearsal see [the pilot notes](PILOT-TR.md).

1. Select **139 bin**, select the payroll formula and confirm **=**. Check that the subject, unit, period and formula apply to the passage. Select **Confirm & replay**. The first contradiction is in July.
2. Select **130.000** and confirm the same formula with **>**. The first contradiction is in August. Both comparisons were supported at publication. Each timeline answers what would happen if the statement were reused with later evidence.
3. Select **Download flagged lines**. Both results share a source line. The plain text file includes it once, then lists both computations. It may contain private text from neighbouring sentences.
4. Select **Export record**. Keep the original text, format and panel for restoration. Use **Edit input → US growth** for [the second example](../examples/scan/en.txt). Select **Scan numbers** and compare the sales minus GDP formula against **≥ 2.5 pp**. It loses and regains support. Use **Inspect in Studio** for underlying evidence. Studio receives a temporary panel with identifiers such as `scan_0`. Edits there do not modify this record.

## Bring a private bulletin

Use **Edit input**, paste text or open one UTF-8 TXT or Markdown file and select one number format. Open an existing v2 JSON panel with the desired formulas and dates. Use **Scan numbers**. The selected panel supplies the calculation and unit. The selected draft occurrence supplies the threshold. Suggestions use nearby words. Check each suggestion. No calculation runs for a candidate until the editor confirms a binding. An unspecified unit needs particular care. A detected unit restricts eligible formulas.

Choose **Skip** with a reason for dates, figures outside scope and unsupported forms. **Reset** returns a candidate to the pending list. Filters apply to the register. The source text and summary always cover the entire draft. Select **Next pending** to cycle through open items. **Flagged** uses the existing engine review flag, including intermediate contradictions and missing evidence.

| Constraint | Behaviour |
| --- | --- |
| Input | One text up to 128 KiB, up to 100 numeric occurrences, one v2 panel up to 1 MiB, one record up to 4 MiB. Split longer drafts. |
| Number formats | Turkish decimal comma and period grouping, English decimal point and comma grouping. The same token `1.234` can mean 1234 or 1.234. Confirm alternate readings one occurrence at a time. |
| Units | Percent, percentage points, basis points, index points, unlabelled numbers and count scales from thousands through billions. Values are built as decimal strings. |
| Coverage | Decimal digits in source order. Headings, dates, links, markup and code can also produce candidates. Unsupported ranges and currencies may need manual exclusion. Limited phrasing rules cover selected negations and decreases. Subject, period and measure equivalence require human judgment. Words without digits are not scanned. |
| Evidence | A valid replay checks the selected calculation. A correct arithmetic result does not establish that an editor chose the correct comparison or denominator. |

## Replay from an extracted release

Run with Node 24 at the project root. The first command emits occurrences, values, unit hints and suggested comparisons. The second verifies a dashboard export.

~~~sh
node scripts/scan.cjs list tr examples/scan/tr.txt
node scripts/scan.cjs verify tr examples/scan/tr.txt examples/tr-bulten/panel.json veribind-scan.json
~~~

For **verify**, exit 0 means at least one binding replayed and no candidate is pending. Flags and skips can still exist. Exit 1 indicates pending candidates or zero bindings. Exit 2 indicates invalid input or a replay mismatch. For **list**, exit 1 means no numbers were found.

The record stores the engine, locale, SHA-256 of the exact panel bytes and SHA-256 of the UTF-8 text after removal of an initial BOM and normalization of CRLF or CR to LF. Lines start at one. Column offsets are zero-based UTF-16 code units with an exclusive end. The dashboard displays columns from one. Restoring rescans the draft, replays the choices and compares every result. Use the same inputs and engine. The JSON includes decisions, thresholds, formulas and histories. Keep it private. It omits the source paragraph, carries no signature and cannot establish authorship. A person can change choices and recompute a consistent record. Only the strict checklist can be used with the publication action.

The Revision-50.1 benchmark measures replay with supplied claims. It does not measure free-text recall, comparator accuracy or publisher time savings.
