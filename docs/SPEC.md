# Replay contract v1

The JSON Schemas define structural constraints. The Rust decoder is authoritative for semantic checks and UTF-8 byte limits. Serde rejects duplicate struct keys and unknown fields. The studio validates raw bytes before parsing them into an editable object. A missing or null `minus` means a direct value.

## Domain and time

One panel defines a reference period P and a context shared by all observations. Treat period as an opaque label. Panel authors must separate populations, frequencies, real and nominal values, seasonal adjustment and incompatible definitions. The engine cannot detect dishonest labels.

A release is a complete snapshot for the declared period. Release dates must be unique and increasing. Let R(d) be the last supplied release with date ≤ d. A release is visible from its date through the day before the next release. Both endpoints are knowledge dates. Dates are Gregorian days in YYYY-MM-DD form, years 0001–9999. The contract assumes a publication on release day followed the data release. Intraday ordering requires a different contract.

For a claim C, use its series x and optional y in R(d). Compute v(d) = x or x − y. Missing release or operand yields an unknown result, with the missing IDs. A newer incomplete snapshot never inherits old observations. An unknown series identifier is a configuration error. A valid identifier omitted from a snapshot is missing evidence.

## Numeric semantics

Inputs are decimal strings matching `^-?(0|[1-9][0-9]{0,17})([.][0-9]{1,9})?$`. Values use signed i128 with scale 10⁹. Magnitudes are below 10²⁷ scaled units, differences below 2 × 10²⁷ and deltas below 4 × 10²⁷. No rounding, tolerance or exponent parsing occurs. Outputs trim insignificant zeros and normalize negative zero. Percent inputs are in percentage units, so 2.5 represents 2.5%. Two percent rates subtract to pp. A change between percent rates is in pp. Other differences preserve their matching units. No implicit bps conversion is permitted.

Operators ge, gt, le, lt and eq compare v(d) with the threshold. A known true comparison is supported, a known false comparison contradicted. Otherwise it is insufficient_evidence. Malformed inputs produce a diagnostic and no report.

## Transition semantics

Choose publication day A and comparison day B with A ≤ B. Evaluate R(A) and every release in (A,B]. Evaluate R(B) for the endpoint. No release later than B supplies evidence. The input digest covers all bytes, including later releases.

| First applicable endpoint condition | impact |
| --- | --- |
| Either endpoint has unknown status | indeterminate |
| Status differs | conclusion_changed |
| Value differs | value_changed |
| Otherwise | unchanged |

Delta equals v(B) − v(A) when both exist. The flip count sums adjacent, fully known opposite statuses over the timeline. A gap blocks counting across it. The endpoint classification and flip count are independent. Review is true if any timeline point lacks support, including a publication already contradicted. A changed source observation may cancel out in a difference. The impact describes the computed value.

## Bounds and reproducibility

Input limit 1 MiB, 64 series, 128 claims and 128 releases. Maximum timeline length is 129 including an initially unknown result. Series IDs and claim IDs are unique in their respective namespaces. The engine scans at most 64 observations per operand for each claim and release. Work is bounded by O(claims × releases × series). Memory for findings scales with claims × releases.

The output preserves input claim order and includes SHA-256 of the exact input bytes, engine version, source snapshots through B, series, predicates and traces. Whitespace changes the digest. To reproduce, retain the original bytes and lockfile. Verify the saved panel on the CLI and compare parsed JSON. UI edits serialize a new panel. The digest alone proves neither origin nor accuracy.
