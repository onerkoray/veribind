# Internal control review · 0.10.0-preview.1

The 0.10 review adds actual body-length checks, a 15-second read deadline and a UTF-8 JSON envelope check with unique keys. Tests include short and long bodies, escaped duplicate fields, invalid Unicode and non-finite literals. The body check applies to POST, PUT and PATCH. It does not replace a reverse proxy. Test restores succeeded on disposable SQLite and PostgreSQL databases with report, audit and conflict checks. See [recovery steps](RELEASE.md#restore-a-disposable-workspace). An independent assessment, deployed ingress and real backup validation remain open.

## Earlier checks · 0.8.0-preview.1

18 December 2026 · Linux x86-64. This is a developer review of the local source, tests and packaged application. It is not an independent assessment or a certification. The request handling checklist was informed by [OWASP REST Security](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html). The repository's [security policy](../SECURITY.md) defines the deployment boundary.

| Area | Action and checks | Remaining work |
| --- | --- | --- |
| Personal credentials | Added absolute expirations, one-time migration of older records, rotation and a database operator reset. Checked expiry boundary, reset, prior-key rejection and audit verification on SQLite and PostgreSQL. | External identity management and operator access review. Set rotation reminders. |
| Workspace access | Rechecked membership boundaries, role restrictions, removal, concurrent decisions, deduplication and audit-chain consistency. | No signed external audit checkpoint. A privileged database writer controls local records. |
| HTTP | Reject unsupported request media and encoding, require bounded content lengths and set response headers for normal and early rejection paths. Bound expensive verification to two simultaneous processes per API process. Tested 413, 415, 429 and successful recovery. | Require TLS and a trusted ingress that enforces actual byte counts, connection deadlines and per-client rate limits. The semaphore is not a distributed quota. |
| Verification | Subprocess timeouts, restricted environment, exact byte digests and server recomputation. Tested CLI/WASM parity and altered Markdown, document, note and ID handling. | Hashes do not establish source ownership, reviewer identity or completeness. Keep reviewer records private and inspect imported text. |
| Browser | Offline browser tests monitor network requests. The embedded examples use local assets. External source links open on user action. Review imports use text nodes and require matching filenames and line bindings. | Chromium tested locally. Manual assistive technology and additional browsers remain open. |
| Outbound channels | Reviewed operator-provided routes, signing, redirect refusal, cancellation, retry and redacted payloads with mocked transports. | No live webhooks or mail were sent. Restrict egress at deployment and maintain secrets outside Git. |
| Dependencies and packaging | OSV returned no findings for the 128 coordinates in the lockfile inventory at the recorded scan time. Extracted archives use per-file digests. CI uses pinned actions with read-only repository permissions. | Inventory excludes the base images, hosts, toolchains, browser tooling, optional extraction library and infrastructure. No signature or reproducible container attestation. |

## Repeat locally

Follow [the release build](RELEASE.md). For the two database runs use isolated test databases. Never use a production database. The Team tests insert users and workspaces. Set `VERIBIND_TEST_POSTGRES` only for the second run and remove it afterward.

~~~sh
python -m unittest discover -s team/tests -v
python -m scripts.team_smoke
python scripts/review_smoke.py
python scripts/test_gate.py
python scripts/platform_check.py
python scripts/inventory.py --scan
~~~

The scan contacts OSV with package coordinates. Keep the generated timestamp, inventory and findings together. Remaining acceptance work includes a separate reviewer, production ingress and recovery testing, container review and evidence from hosted OS jobs. A release tag should not imply those steps have occurred.
