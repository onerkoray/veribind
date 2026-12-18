# Team pilot

The team service adds multi-user review to the v2 verifier. Use **Studio** for local scenarios and **Team** for an authenticated shared queue. The [OpenAPI contract](../schemas/team-openapi.json) is also served at `/openapi.json`. The service exposes no registration or external invitation endpoint.

## Launch in Docker Compose

From the extracted ZIP or a source checkout, use Python 3.10+ to generate the local database password once. You can also supply a URL-safe random `POSTGRES_PASSWORD` in a private `.env`. Keep that file with the deployment. Changing the variable later does not change an existing database password.

~~~sh
python scripts/configure.py
docker compose up -d --build --wait
docker compose exec api python -m team init --workspace Research --owner Editor
~~~

Save the returned workspace ID and owner token privately. Each initialization creates a new workspace and identity. Open [the homepage](http://127.0.0.1:8080/), [the team desk](http://127.0.0.1:8080/team) or [Studio](http://127.0.0.1:8080/studio). Compose binds the service on loopback. The database uses a named volume. Run `docker compose down` to stop without removing the volume. Back up and test restoration before upgrades. This preview creates absent tables on startup. It has no automated schema upgrade across incompatible versions.

Compose builds the Rust CLI and the web pages from source. The API calls the native CLI, PostgreSQL stores shared data, and a separate worker delivers queued events. The collector on the host retains its own SQLite archive. The collector's provider keys stay on that host.

## Run directly from the ZIP

Use Python 3.12 and Node 24 from the project root. No Rust build is needed for the ZIP. A Git checkout first needs the [web build](../README.md#build-the-single-file-studio). A fresh environment keeps the optional team dependencies separate.

~~~sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r team/requirements.txt
python -m team init --workspace Research --owner Editor
python -m uvicorn team.api:app --host 127.0.0.1 --port 8080
~~~

On Windows PowerShell activate with `.\.venv\Scripts\Activate.ps1`. Use the same environment and working directory for all processes. Run `python -m team worker` separately when enabling delivery. Default storage is `veribind-team.sqlite`. Set `VERIBIND_DB` to a dedicated SQLite path or a PostgreSQL connection URI in the API, worker and admin process. Set `VERIBIND_BIN` to a built native verifier for that runtime. Without it the API calls `node dist/veribind-files.cjs --report` over standard input and uses the same WebAssembly verifier as Studio.

## First review

1. Sign in with your owner token. Choose **Load US example**. The server calculates nine claims from the submitted panel. Five need review. Select the first claim, follow the dates, add a note and choose **reviewed**. Refresh to read the saved decision.
2. In **Members**, create a reviewer and share the one-time credential through a private channel. The recipient can rotate the token with `POST /v1/me/rotate`. Signing out clears the tab's credential. Tokens are opaque bearer credentials, stored as digests in the database and valid until rotation, reset or expiry. Membership removal revokes access to the affected workspace. Enterprise SSO is outside this preview.
3. Open the same claim in two tabs. Save a decision in one tab and submit the other. A stale revision yields HTTP 409. Copy unsaved text, refresh, and reconcile the newer decision. The most recent note is stored as text. The audit event stores a digest of that note.
4. **Audit trail** verifies the workspace chain and displays up to 200 recent events. **Deliveries** lists the latest 100 jobs. Create an additional workspace from **Members** and switch workspaces with the selector. The report selector lists the latest 100 reports. The API allows paging by offset.

| Capability | Viewer | Reviewer | Editor | Admin |
| --- | --- | --- | --- | --- |
| Read reports, current notes and members | Yes | Yes | Yes | Yes |
| Review, reopen or escalate a claim | | Yes | Yes | Yes |
| Submit a panel for verification | | | Yes | Yes |
| Provision users and manage roles | | | | Yes |
| Configure channels, inspect jobs and verify audit events | | | | Yes |
| Create another workspace | | | | Yes |

Members created by an administrator are new identities, each with their own token. The workspace creator belongs to each workspace they create. The last administrator cannot be demoted or removed. If all access to a workspace is lost, recovery requires database operator intervention. Names are display labels. IDs identify people and workspaces.

## Credential expiry and recovery

The default lifetime is 30 days from issuance. Configure `VERIBIND_TOKEN_DAYS` from 1 through 365 consistently on the API and operator CLI. New settings apply to newly issued and rotated tokens. On upgrade, back up the database first and stop older API instances. The first migration adds `vb_expiry` and assigns the configured lifetime to legacy credentials once. A restart does not extend existing deadlines. Do not mix releases or roll back the API alone, because older versions ignore expiry.

Save each operator's person UUID separately. Rotate a valid token with `POST /v1/me/rotate` before expiry. For a lost or expired credential a trusted database operator can run `python -m team reset-token --person PERSON_UUID` in the same database environment. This command immediately revokes the old credential for all memberships. The operator receives the new key once. Transfer it privately. An operator reset is logged in each affected workspace, with the target account and database operator action identified. Update any collector using the old key.

Nonempty write requests require uncompressed JSON and a declared content length up to 6,500,000 bytes. The server also checks the received byte count, sets a 15-second body deadline and rejects duplicate keys, non-finite numbers and invalid UTF-8 in the JSON envelope. A panel remains limited to 1 MiB. Two concurrent verifier processes are allowed per API worker. A 429 response requests a retry after two seconds. Put a byte-limiting proxy in front of non-local deployments.

## Connect the release monitor

The CLI can submit a v2 panel or a [Phase 4 export](MONITOR.md). Configure `VERIBIND_TOKEN` with an editor's bearer token in the bridge environment. `VERIBIND_URL` defaults to loopback on port 8080. For other hosts use HTTPS. Substitute a real workspace UUID for WORKSPACE_ID. The two long-running commands belong in separate terminals.

~~~sh
python -m monitor poll examples/monitor/eu.json --db releases.sqlite --every 3600 --output bulletin.json
python -m team push bulletin.json --workspace WORKSPACE_ID --every 30
~~~

Omit `--every` from both commands for a one-time test. The bridge skips failed collection exports and checks the supplied input digest. The UI also accepts a Studio review session as a source of panel bytes. Shared submissions contain the panel alone. File coordinates, private local notes, collector acknowledgements and intraday runs stay in their originating system. The service recomputes results and ignores client conclusions. A byte-identical panel within one workspace reuses its existing report. A new digest starts a separate review with fresh decisions.

## API and integrity

All `/v1` requests use `Authorization: Bearer TOKEN`. Use JSON bodies with a content length. Panels are UTF-8 text limited to 1 MiB. Submit `{"panel":"..."}` where the value is the entire JSON document as a string. The report digest is its SHA-256. The [report schema](../schemas/report-v2.schema.json) describes the nested verifier result.

| Endpoint | Purpose |
| --- | --- |
| GET /v1/me · POST /v1/me/rotate | Read your identity or replace the token |
| GET or POST /v1/workspaces | List accessible spaces or create another |
| GET or POST /v1/workspaces/{ws}/members | List or provision members |
| PUT or DELETE /v1/workspaces/{ws}/members/{person} | Change role or revoke membership |
| POST or GET /v1/workspaces/{ws}/reports | Verify and save or list with offset |
| GET /v1/workspaces/{ws}/reports/{digest} | Panel, verification and current decisions |
| PUT /v1/workspaces/{ws}/reports/{digest}/claims/{claim} | Submit revision, status and note |
| GET /v1/workspaces/{ws}/audit?after=0 | Return up to 200 events after a sequence |
| GET /v1/workspaces/{ws}/audit/verify | Verify event order, hashes and workspace head |
| PUT /v1/workspaces/{ws}/channels · GET /v1/workspaces/{ws}/deliveries | Manage future subscriptions and inspect attempts |

Writes serialize per workspace on PostgreSQL. SQLite uses immediate write transactions. The application appends audit records inside the mutation transaction. Each event commits to its predecessor, actor, time, workspace, sequence and payload. Events include member changes, decisions, report creation, credential rotation, channel changes and delivery outcomes. Read access and unsuccessful login attempts are outside this log. Verification checks the event chain. It does not attest to the database administrator, reconcile every table or establish the truth of source observations. Protect database access and retain independent checkpoints of the head for rollback detection.

## Notifications

All channels start off. No demonstration sends a message externally. Before opting in, configure a trusted **worker-only** JSON file with destination settings keyed by workspace UUID. Omit unused channels. The following example uses placeholders only.

~~~json
{
  "WORKSPACE_ID": {
    "email": {"host":"smtp.example.org","port":465,"from":"bot@example.org","to":"desk@example.org","user":"bot","password":"REPLACE"},
    "slack": {"url":"https://hooks.slack.com/services/REPLACE"},
    "webhook": {"url":"https://receiver.example.org/review","secret":"REPLACE_WITH_RANDOM_32_OR_MORE_BYTES"}
  }
}
~~~

Set `VERIBIND_ROUTES_FILE` to that path. In Compose, set it in `.env` on the host and recreate the worker. Its container reads the mounted file at `/run/secrets/routes`. Ensure UID 10001 can read the mounted secret. Keep the file out of version control. The default mount is an empty object. Configure channels in **Deliveries** only after confirming the intended recipients. Workspace users cannot supply destinations through the API.

A new report with at least one claim marked for review enqueues one job per enabled channel. The trigger uses the entire report window, including past reversals. A new digest may repeat a historical concern. No notes, raw observations or credentials appear in the delivery payload. Slack and email receive a summary. HTTPS webhooks receive the report digest, workspace ID, event ID and counts. The signature is `sha256=` plus HMAC-SHA256 in hex over the ASCII timestamp, one dot and the raw body. Check `X-Veribind-Timestamp`, `X-Veribind-Signature` and the event ID at the receiver. Deduplicate on `Idempotency-Key`. The worker retries after 30, 60, 120 and 240 seconds, then marks the fifth unsuccessful attempt failed. A 120-second lease permits recovery after interruption. Disabling a channel cancels queued retries. A request already sent may still arrive.

## Verification

~~~sh
python -m unittest discover -s team/tests -v
python -m team schema
python -m scripts.team_smoke
~~~

The browser smoke test requires Playwright and Chromium. Set `CHROMIUM_PATH` if needed. To test PostgreSQL, point `VERIBIND_TEST_POSTGRES` at a disposable test database before running the unit tests. Test recipients are mocked. The Compose workflow is in [team.yml](../.github/workflows/team.yml). Review [security](../SECURITY.md) before any network deployment.
