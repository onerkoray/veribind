'use strict';
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');
function score(engine) {
  const cases = readFileSync('benchmarks/prose/cases.psv', 'utf8').replaceAll('\r\n', '\n');
  const measure = require('../site/measure.cjs');
  const excerpts = JSON.parse(readFileSync('benchmarks/prose/excerpts.json', 'utf8'));
  const result = measure(engine, cases, excerpts);
  result.sha256 = createHash('sha256').update(cases).digest('hex');
  result.excerpts_sha256 = createHash('sha256').update(JSON.stringify(excerpts)).digest('hex');
  return result;
}
if (require.main === module) {
  const result = score(require('../site/scan.cjs'));
  console.log(JSON.stringify(result, null, 2));
  if (process.argv.includes('--check'))
    assert.deepEqual(result, JSON.parse(readFileSync('benchmarks/prose/expected.json', 'utf8')));
}
module.exports = { score };
