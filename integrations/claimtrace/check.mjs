// Run the actual ClaimTrace CLI on a disposable, publication-only snapshot.
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const [file = 'examples/bea/panel.json', doc = 'examples/bea/bulletin.md'] = process.argv.slice(2);
const bin = process.env.VERIBIND || 'target/debug/veribind';
const bytes = readFileSync(file);
const report = JSON.parse(
  execFileSync(bin, ['check', '-', '--json'], { input: bytes, maxBuffer: 32 * 1024 * 1024 }),
);
const p = JSON.parse(bytes),
  md = readFileSync(doc, 'utf8').replaceAll('\r\n', '\n');
const snap = p.releases.findLast((r) => r.date <= p.published);
assert(snap, 'No release at publication');
const source = 'publication';
const operand = (id) => ({ source, selector: { kind: 'row', key: 'id', equals: id, column: 'value' } });
const claims = p.claims.map((c) => ({
  id: c.id,
  document: 'bulletin.md',
  type: 'number',
  ...(c.minus
    ? { compute: { op: 'difference', args: [operand(c.left), operand(c.minus)] } }
    : operand(c.left)),
}));
const root = mkdtempSync(join(tmpdir(), 'veribind-'));
try {
  writeFileSync(join(root, 'bulletin.md'), md);
  writeFileSync(
    join(root, 'values.csv'),
    'id,value\n' + snap.observations.map((o) => o.id + ',' + o.value).join('\n') + '\n',
  );
  writeFileSync(
    join(root, 'claimtrace.json'),
    JSON.stringify({
      version: 1,
      locale: 'en-US',
      sources: {
        publication: {
          kind: 'csv',
          path: 'values.csv',
          rule: { kind: 'formatted_number', fractionDigits: 1 },
        },
      },
      claims,
    }),
  );
  const exe = fileURLToPath(new URL('./node_modules/claimtrace/dist/src/cli.js', import.meta.url));
  execFileSync(process.execPath, [exe, '--fail-on', 'any'], {
    cwd: root,
    stdio: ['ignore', 'stderr', 'stderr'],
  });
  const trace = JSON.parse(readFileSync(join(root, 'report.json')));
  assert.equal(trace.summary.ok, p.claims.length);
  const label = (id) => p.series.find((s) => s.id === id).label;
  const words = { ge: 'at least', gt: 'above', le: 'at most', lt: 'below', eq: 'exactly' };
  const lines = md.split('\n');
  assert.equal(lines[0], '# US economy / ' + p.period);
  assert.equal(
    lines[2],
    'Illustrative bulletin, ' + p.published + '. Annualized changes from the preceding quarter.',
  );
  for (const [i, c] of p.claims.entries()) {
    const hit = trace.results.find((x) => x.id === c.id);
    const unit = c.unit === 'percent' ? '%' : ' ' + c.unit;
    const subject =
      label(c.left) + (c.minus ? ' minus ' + label(c.minus).replace(/^Real /, 'real ') : '');
    const expected =
      '- ' +
      subject +
      ' was ' +
      words[c.op] +
      ' ' +
      c.threshold +
      unit +
      ' (<!-- claim:' +
      c.id +
      ' -->' +
      hit.published.text +
      '<!-- /claim -->' +
      unit +
      ').';
    assert.equal(lines[hit.location.line - 1], expected, 'Bulletin predicate differs for ' + c.id);
    report.findings[i].markdown = { file: doc, line: hit.location.line, status: hit.status };
  }
  console.log(JSON.stringify(report, null, 2));
} finally {
  rmSync(root, { recursive: true, force: true });
}
