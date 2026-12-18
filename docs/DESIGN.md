# Design and decision record

See [research and release checks](RELEASE.md) for Phase 6, [the team pilot](TEAM.md) for Phase 5, [the release monitor](MONITOR.md) for Phase 4 and [the file and lineage guide](FILES.md) for Phase 3 and [the Phase 2 contract](V2.md) for the current multi-source engine. The original roadmap below tracks capabilities separately from release numbers.

## Question

When a source is revised, which published predicates lose support, gain support or change only in their numerical evidence? The intended first user is an editor reviewing recurrent economic bulletins. A review item needs a source vintage, operands, formula, threshold and location. A severity label alone cannot explain how the sentence changed.

## Workspace

| Boundary | Responsibility | Excluded work |
| --- | --- | --- |
| veribind-spec | Strict wire types, Gregorian dates, bounded decimals, identifiers and dimensions | I/O and policy |
| veribind-core | Time selection, predicate replay, transition classification, evidence and SHA-256 | Parsing free text and network access |
| veribind-cli | Files, stdin, JSON, text and process status | Business arithmetic |
| veribind-wasm | Prefix-scoped, synchronous memory interface | Filesystem, threads and JS callbacks |
| team | Authentication, shared reports, role checks, review decisions, audit records and deliveries | Provider polling and formula evaluation |
| site | Local demo, offline bulletin review and same-origin team interface | Long-term credential storage |
| monitor | Time-stamped provider reads, SQLite history and local alerts | Source authentication, cross-period transformations and message delivery |
| adapters | Local readers, snapshot grouping and provenance joins | Economic assumptions and predicate arithmetic |
| web | List, scenario editor, release trace and local downloads | Deciding verification statuses |
| integrations | Publication checks, temporal cross-checks and SQLite extraction | Mutating upstream data |

The WASM module owns two buffers. The host calls vb_reserve, writes exactly that many bytes, calls vb_run, then copies vb_len bytes from the returned address. Views must be recreated after memory growth. Only one request may be active. No raw pointer from JavaScript is dereferenced in Rust. The offline page pins its inline script with a CSP hash and prohibits connections. The host is trusted and can replace the module. Browser integrity is outside the verifier's guarantees.

## Decisions

Use an explicit predicate contract so a reviewer can audit the threshold and comparator. Choose one panel per period to avoid implicit joins. Whole-release snapshots prevent an old value silently entering new evidence. Release dates, prediction direction and missingness are distinct. An annual update can reverse a prior decision. This motivates both endpoint classification and the complete path.

Use a single Rust engine. Compare JSON across native and WebAssembly builds and independently test decimals in Python. Preserve the original input hash alongside a trace. Hashes help detect changed files. A signer could still choose an inappropriate denominator. Authentication and semantic validity require separate controls.

The project makes no priority claim. ClaimTrace already traces marked numbers, asof-contract exposes past knowledge, and GIRD studies statistical revisions. [ALFRED](https://fred.stlouisfed.org/docs/api/fred/alfred.html) provides vintage data. The proposed contribution to evaluate is the reproducibility and usefulness of explicit sentence-level transitions through a sequence of releases.

## Milestones and acceptance criteria

| Phase | Acceptance criterion | Preview status |
| --- | --- | --- |
| 1 | Specify versioned inputs and outputs and reject malformed input | Implemented for v1 |
| 2 | Reproduce reported-precision calculations in native Rust | Exact v2 rational expressions and v1 differences |
| 3 | Prevent lookahead and compare knowledge dates with asof-contract | Daily Q1 cross-check |
| 4 | Expose statuses, impacts and intermediate reversals | Implemented |
| 5 | Link review items to verified ClaimTrace locations | One English template |
| 6 | Support scripts and exit policies | Implemented |
| 7 | Replay traceable releases | Four BEA and four BLS vintages |
| 8 | Freeze multi-agency independently annotated data | 50 provisional cases, human adjudication pending |
| 9 | Test boundaries, properties and malformed data | Regression suite, independent oracle and a seeded mutation probe on three OSes. Coverage-guided fuzzing pending |
| 10 | Compare a standalone WASM verifier with the CLI | Fixture parity |
| 11 | Deliver a working offline Studio | Automated contrast checks on initial views, manual accessibility review pending |
| 12 | Run hosted OS matrix and validate downstream use | Three OS jobs include native and WASM replay, hosted run pending |
| 13 | Publish a reproducible methods paper | Three-page working paper, unpublished |
| 14 | Archive the adjudicated dataset, attribution and DOI | Replication archive and metadata draft |
| 15 | Review security, performance, naming and upgrade policy before 1.0 | Pending |

## Prose and explicit bindings

[Scan text](SCAN.md) shares one local candidate parser across the web dashboard and Node. The Rust core only receives v2 predicates after editorial selection. Scan records are excluded from the strict gate. The separate ClaimTrace bridge retains its own marked example.

## Pilot protocol

Take one consenting publisher's bulletin and a subsequent release. Time the manual review, then replay the same release with a separately assigned reviewer. Record false alerts, omitted material changes, setup minutes, review minutes and explicit requests for reuse on the next issue. Keep all private material local. A repeat paid review would be stronger evidence than a demo click. No customer outcome has been measured.

For the next build, prioritize a reviewed multi-document ClaimTrace mapping, a real GIRD snapshot and additional reference periods. Require a reproducible counterexample before expanding the formula grammar. General query engines, MCP, signing and automated text rewriting remain deferred.
