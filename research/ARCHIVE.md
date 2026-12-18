# Research archive handoff

Use **Veribind-Revision-50.1.zip** for the dataset. The code release has its own version and citation. No record or DOI has been created. The [metadata draft](zenodo-draft.json) is deliberately incomplete and is never posted by a workflow. It uses the [Zenodo deposition field names](https://developers.zenodo.org/).

1. Review [the sampling protocol](../benchmarks/revision-50/README.md) and independently adjudicate every source and label. Retain signed-off worksheets separately from any personal information. If observations or labels change, mint a new suite version and regenerate the manifest, analysis and checksums.
2. Check reuse and attribution terms for each provider and for the original annotations. Decide the applicable dataset license, access conditions and any exclusions. The repository software license addresses the code. Verify author, ORCID and attribution before submission.
3. On a clean extraction, run `sha256sum -c SHA256SUMS`, reproduce the reference score and compare it to `dist/reference-scores.json`. Reproduce the full run including performance using the matching software release.
4. Only after approval, create a dataset draft in Zenodo. Supply the actual publication date, rights, access, creator identifiers and a link to the frozen software tag. Attach the verified dataset ZIP and its digest. Review the preview and metadata before publishing.
5. After publication, record the issued version DOI in the data citation and cite the concept DOI separately for the series. Replace the draft citation and update the methods paper with the real record URL. Keep the software citation distinct.

Suggested provisional citation — Öner, K. Revision-50.1, Quantitative claim replay across statistical releases. Unpublished dataset draft, 2026. Include the checksum of the archive used.
