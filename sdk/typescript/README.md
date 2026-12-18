# Veribind SDK · TypeScript

Install the bundled tgz on Node 22+ (tested on Node 24). ESM with declarations and no runtime packages. Pass the trusted native verifier path or the release's Node 24 bundle. The synchronous check verifies the digest of the original UTF-8 v2 panel.

~~~js
import {readFileSync} from 'node:fs';
import {check, Team, TeamError} from 'veribind-sdk';
const panel = readFileSync('examples/us-brief/panel.json','utf8');
const report = check(panel,'dist/veribind-files.cjs');
console.log(report.findings.filter(f=>f.review).map(f=>[f.id,f.flips]));
~~~

For a configured Team server, set the environment privately. Submission stores the exact panel in the workspace.

~~~js
const {VERIBIND_URL, VERIBIND_TOKEN, VERIBIND_WORKSPACE} = process.env;
const api = new Team(VERIBIND_URL, VERIBIND_TOKEN, VERIBIND_WORKSPACE);
const saved = await api.submit(panel);
console.log((await api.report(saved.digest)).decisions, (await api.audit()).valid);
~~~

Page with `await api.reports(0)`. For an untouched claim call `await api.decide(saved.digest, 'sales_gap', 0, 'escalated', 'Verify recovery')`. Pass the latest revision for later edits. On `TeamError` with `status === 409` fetch the current report and reconcile the competing decision. Use HTTPS or loopback HTTP. Redirects are rejected.
