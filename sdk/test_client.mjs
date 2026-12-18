import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { Team, TeamError, check } from 'veribind-sdk';

const { URL, TOKEN, WORKSPACE, NATIVE, BUNDLE } = process.env;
const panel = readFileSync('panel.json', 'utf8');
const api = new Team(URL, TOKEN, WORKSPACE);
const local = check(panel, NATIVE);
assert.deepEqual(check(panel, BUNDLE), local);
const { digest, created } = await api.submit(panel);
assert.equal(created, false);
assert.equal((await api.reports())[0].digest, digest);
const detail = await api.report(digest);
assert.deepEqual(detail.report, local);
assert.equal(detail.decisions[0].note, 'İkinci kontrol');
await assert.rejects(
  api.decide(digest, 'sales_gap', 0, 'open'),
  (e) => e instanceof TeamError && e.status === 409,
);
assert.equal((await api.decide(digest, 'sales_gap', 1, 'reviewed', 'Confirmed')).revision, 2);
assert.equal((await api.audit()).valid, true);
assert.throws(() => new Team('http://example.org', 'fake', 'ws'));
assert.throws(() => api.report('../other'));
