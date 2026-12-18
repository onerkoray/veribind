# Bulletin review

For unstructured paragraphs or multiple numbers per line, use [Scan text](SCAN.md). The workflow below verifies predeclared lines and keeps its own checklist.

Use **Review bulletin** in the dashboard to check a single publication against dated releases. The first run opens the embedded [US economic brief](../examples/us-brief/). It covers nine claims in two documents. Five have at least one contradiction or gap in evidence.

## Follow a claim through a revision

Select `brief.md` line 6. The gap between private final sales growth and GDP growth was at least 2.5 percentage points in May, fell below that threshold in June and recovered in September. Both endpoints support the sentence. The June estimate explains why the claim stays in the queue. **Inspect in Studio** opens the corresponding panel and claim. Scenario changes in Studio have no effect on this checklist.

1. Select **Open files → Choose files**. Select a single v2 JSON panel and all referenced Markdown files together. They must be UTF-8, up to 1 MiB each. Use at most 32 Markdown documents with distinct plain filenames and no directory prefixes. The CLI uses files next to the panel.
2. The verifier replays the original panel bytes. For every claim, the browser checks its one-based line and the English or Turkish forms supported by [the publication checker](../scripts/check_publication.py). Every location must be unique. A missing or edited line stops the import. The last accepted bulletin remains available.
3. Select **All claims** to inspect unflagged statements. Only flagged statements receive decisions. Review the timeline and formula. Select **Reviewed** to record a completed check or **Escalated** for follow-up. Both require an explanatory note. **Open** permits a draft note. **Save & next** updates memory in this tab.
4. **Export checklist** saves a JSON file containing the engine version, SHA-256 of the panel, SHA-256 of each document and exactly one decision per flagged ID. Keep this private. Notes and file names can contain sensitive information. The file contains no panel bytes or Markdown bodies.
5. To resume, load the same original files and choose **Restore**. Any byte change, including an extra newline, or an engine version change requires a fresh review. Recheck decisions after receiving a checklist from someone else. The file is editable and carries no proof of authorship. For shared identities and revision history use [Team](TEAM.md).

The checker examines declared lines only. It cannot discover an omitted claim or judge the economic appropriateness of a formula. The [ClaimTrace integration](INTEGRATIONS.md) separately checks marked numbers in its v1 example.

## Sentence binding

The browser and Python CLI use [the same language table](../scripts/language.json). A bound line consists of one exact sentence with a final period. It can be plain or begin with one Markdown bullet and a space (`- ` or `* `). Languages may be mixed across lines. The subject must match the panel exactly. Comparators, units, signs and decimal precision are checked. No free-form text inference is performed.

| Operator | English example | Turkish example |
| --- | --- | --- |
| ge | Growth was at least 2.5%. | Büyüme en az %2,5 oldu. |
| gt | Growth exceeded 2.5%. | Büyüme %2,5 eşiğini aştı. |
| le | Growth did not exceed 2.5%. | Büyüme en fazla %2,5 oldu. |
| lt | Growth was below 2.5%. | Büyüme %2,5 eşiğinin altında kaldı. |
| eq | Growth was exactly 2.5%. | Büyüme %2,5 oldu. |

Use a decimal point in panel JSON. Turkish display uses a decimal comma and optional period-separated thousands. Percent precedes the number. Percentage points and basis points use the suffixes `yüzde puan` and `baz puan`. Try **Türkçe örnek** in the review screen or open [the historical rehearsal](PILOT-TR.md). The review queue preserves the original matched sentence. The separate ClaimTrace v1 bridge keeps its original English demonstration.

## Command-line check

Use Python 3.10+ and Node 24 from an extracted release. The first command creates a blank checklist. The second can also read a dashboard export. Supply `--bin target/release/veribind` to run the matching native build.

~~~sh
python scripts/review.py examples/us-brief/panel.json --new > blank.json
python scripts/review.py examples/us-brief/panel.json --check blank.json
~~~

| Exit | Meaning |
| --- | --- |
| 0 | All flagged claims are marked reviewed, or no claims were flagged |
| 1 | At least one open or escalated item remains. The blank example returns 1 |
| 2 | Invalid inputs, stale checklist, changed text or verifier failure |

The summary prints the panel digest and counts. Rerun the verifier on the files being released. A reviewed claim can still be contradicted.

## Optional GitHub Actions check

With a trusted checkout of the project at `tools/veribind`, add the checklist to the existing [action setup](RELEASE.md). Use only a private or intentionally public checklist in the repository.

~~~yaml
- uses: ./tools/veribind
  with:
    panel: bulletin/panel.json
    checklist: bulletin/review.json
    fail-on: flip
~~~

A supplied checklist must be valid and have zero unresolved items. The action also enforces `fail-on` independently. Use `none` for checklist completion alone, `flip` to block reversals, or `review` to block any flag. The `unresolved` output is empty when no checklist is supplied. The action never prints decision notes. Keep the reviewer assignment and final publication authorization in your editorial process.
