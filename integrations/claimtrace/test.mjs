import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'veribind-test-'));
try {
  const path = join(dir, 'bulletin.md');
  const md = readFileSync('examples/bea/bulletin.md', 'utf8');
  const check = (body) => {
    writeFileSync(path, body);
    return spawnSync(process.execPath, [
      'integrations/claimtrace/check.mjs',
      'examples/bea/panel.json',
      path,
    ]);
  };
  const baseline = check(md);
  assert.equal(baseline.status, 0);
  const findings = JSON.parse(baseline.stdout).findings;
  assert.deepEqual(
    findings.filter((f) => f.review).map((f) => f.markdown.line),
    [5, 7],
  );
  for (const body of [
    md.replace('2.7', '2.8'),
    md.replace('at least', 'above'),
    md.replace('2.5 pp', '2.8 pp'),
  ]) {
    assert.notEqual(check(body).status, 0);
  }
  console.log('Verified Markdown locations and rejected changed number, comparator and threshold');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
