// Regenerate only the two curated demonstration baselines after an engine change.
'use strict';
const fs = require('node:fs');
const { prepare, evaluate } = require('../site/scan.cjs');
const { replay } = require('./scan.cjs');
async function build(lang, source, draft, bindings) {
  const panel = JSON.parse(fs.readFileSync('examples/' + source + '/panel.json'));
  panel.as_of = panel.published;
  for (const s of panel.sources) s.releases = s.releases.filter((r) => r.date <= panel.published);
  const encode = (obj) => Buffer.from(JSON.stringify(obj, null, 2) + '\n');
  const before = encode(panel);
  const ctx = await prepare(fs.readFileSync('examples/' + draft, 'utf8'), lang, before, replay);
  const { record } = evaluate(
    ctx,
    bindings.map(([claim, op]) => ({ claim, op })),
    replay,
  );
  const prefix = 'examples/compare/' + (lang === 'tr' ? 'tr-' : '');
  for (const [file, data] of [
    ['previous.json', before],
    ['record.json', encode(record)],
  ]) {
    if (process.argv[2] === '--write') fs.writeFileSync(prefix + file, data);
    else if (!fs.readFileSync(prefix + file).equals(data)) throw Error('Stale example ' + prefix + file);
  }
}
async function main() {
  await build('en', 'us-brief', 'compare/draft.txt', [
    ['sales_gap', 'ge'],
    ['output', 'lt'],
    ['prices', 'ge'],
    ['cost_gap', 'lt'],
  ]);
  await build('tr', 'tr-bulten', 'scan/tr.txt', [
    ['announced', 'eq'],
    ['expectation', 'gt'],
  ]);
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
