'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { replay } = require('./scan.cjs');
const v = require('../site/scan.cjs');
const one = (s, lang = 'tr') => {
  const r = v.scan(s, lang);
  assert.equal(r.length, 1);
  return r[0];
};
const tr = readFileSync('examples/tr-bulten/panel.json');
const draft = readFileSync('examples/scan/tr.txt', 'utf8');
const bind = { claim: 'announced', op: 'eq' };
const context = () => v.prepare(draft, 'tr', tr, replay);
test('locale, suffixes and preserved precision', () => {
  for (const [s, lang, val, unit] of [
    ['1.234.567,80 baz puan', 'tr', '1234567.80', 'bps'],
    ['exactly 1,234,567.80 bps', 'en', '1234567.80', 'bps'],
    ['en az %−2,3', 'tr', '-2.3', 'percent'],
    ['yüzde 0,50', 'tr', '0.50', 'percent'],
    ['1.234', 'en', '1.234', null],
    ['1.234', 'tr', '1234', null],
    ['above +3.2%', 'en', '3.2', 'percent'],
    ['0.75 percentage points', 'en', '0.75', 'pp'],
    ['2,50 yüzde puan', 'tr', '2.50', 'pp'],
    ['3 index points', 'en', '3', 'index'],
    ['- 139 binlik artış', 'tr', '139000', 'count'],
    ['1,3 milyona ulaştı', 'tr', '1300000', 'count'],
    ['2 milyarın üzerinde', 'tr', '2000000000', 'count'],
    ['1.5 million', 'en', '1500000', 'count'],
    ['-0,0025 bin', 'tr', '-2.5', 'count'],
    ['1,23456789 milyar', 'tr', '1234567890', 'count'],
    ['9007199254740993', 'en', '9007199254740993', null],
  ]) {
    const r = one(s, lang);
    assert.deepEqual([r.value, r.unit], [val, unit], s);
  }
});
test('comparator hints can be absent', () => {
  for (const [s, op] of [
    ['%2,5’in üzerinde', 'gt'],
    ['en fazla 300', 'le'],
    ['en az %2', 'ge'],
    ['%3 oldu', 'eq'],
    ['below 500', 'lt'],
    ['not above 100', ''],
    ['not at least 100', ''],
    ['en az %3 olmadı', ''],
    ['yaklaşık 5', ''],
    ['9', ''],
    ['139 bin olarak açıklandı', 'eq'],
  ])
    assert.equal(one(s).hint, op, s);
});
test('unsupported and ambiguous formats stay visible without a value', () => {
  for (const s of [
    '2025-08-01',
    '11:30',
    '1/2',
    '%3–4',
    '5 - 7',
    '5% to 7%',
    '2e6',
    '1 234',
    '€19',
    '0,0000000001',
    '1.23',
    '100 bin TL',
    '1 trilyon',
    '++10',
    '%.4',
    '5%pp',
    'USD 15',
    '1234567890123456789',
  ]) {
    const rows = v.scan(s, 'tr');
    assert.ok(rows.length && rows.every((r) => r.value === null), s);
  }
  assert.equal(one('3,4%', 'en').value, null);
});
test('stable offsets and duplicate numbers', () => {
  const s = '📊 %2,1 ve %2,1\r\nBüyüme %2,1 oldu.';
  const r = v.scan(s, 'tr');
  assert.deepEqual(
    r.map((x) => [x.line, x.start, x.end]),
    [
      [1, 3, 7],
      [1, 11, 15],
      [2, 7, 11],
    ],
  );
  assert.equal(v.scan('No values.', 'en').length, 0);
});
test('bounds and invalid controls', () => {
  assert.throws(() => v.scan('1\n'.repeat(101), 'tr'), /100/);
  assert.throws(() => v.scan('a'.repeat(131073), 'en'), /128/);
  assert.throws(() => v.scan('text\u202e99', 'tr'), /control/);
  assert.throws(() => v.scan('1', 'de'), /English/);
  assert.throws(() => v.decodeText(new Uint8Array([255])), /utf-8/i);
});
test('two claims on one line first lose support on different dates', async () => {
  const ctx = await context();
  assert.deepEqual(
    ctx.rows.map((r) => r.hint),
    ['eq', 'gt'],
  );
  const choices = [bind, { claim: 'announced', op: 'gt' }];
  const { record } = v.evaluate(ctx, choices, replay);
  assert.deepEqual(
    record.entries.map((e) => e.result.timeline.find((t) => t.status === 'contradicted').date),
    ['2025-07-03', '2025-08-01'],
  );
  const windows = await v.prepare(draft.replaceAll('\n', '\r\n'), 'tr', tr, replay);
  assert.deepEqual(v.restore(windows, JSON.stringify(record), replay).record, record);
});
test('recovery between supported endpoints, units and rejects', async () => {
  const ctx = await v.prepare(
    readFileSync('examples/scan/en.txt', 'utf8'),
    'en',
    readFileSync('examples/us-brief/panel.json'),
    replay,
  );
  const choices = [{ claim: 'sales_gap', op: 'ge' }, null, { skip: 'context' }];
  const { record } = v.evaluate(ctx, choices, replay);
  assert.equal(record.entries[0].result.flips, 2);
  assert.ok(record.entries[0].result.review);
  assert.throws(() => v.evaluate(ctx, [{ claim: 'prices', op: 'gt' }, null, null], replay), /Unit/);
  assert.throws(() => v.evaluate(ctx, [null, null, { skip: 'bad' }], replay), /Invalid/);
  assert.throws(() => v.evaluate(ctx, [], replay), /mismatch/);
});
test('stale input and edited timeline rejected', async () => {
  const ctx = await context();
  const { record } = v.evaluate(ctx, [bind, null], replay);
  const raw = JSON.stringify(record);
  assert.throws(() => v.restore(ctx, '{"engine":"fake",' + raw.slice(1), replay), /Duplicate/);
  assert.throws(() => v.restore(ctx, raw.replace('"supported"', '"contradicted"'), replay), /differ/);
  assert.throws(() => v.restore(ctx, raw.replace('"start":42', '"start":1'), replay), /differ/);
  const edit = await v.prepare(draft + ' ', 'tr', tr, replay);
  assert.throws(() => v.restore(edit, raw, replay), /text_sha/);
  const other = await v.prepare(draft, 'tr', Buffer.concat([tr, Buffer.from('\n')]), replay);
  assert.throws(() => v.restore(other, raw, replay), /panel_sha/);
});
test('locale overrides and signed direction require explicit choices', async () => {
  const ctx = await v.prepare(
    readFileSync('examples/scan/mixed.txt', 'utf8'),
    'tr',
    readFileSync('examples/us-brief/panel.json'),
    replay,
  );
  const choices = [
    null,
    null,
    { claim: 'output', op: 'eq', locale: 'en', direction: 'negative' },
    null,
    null,
  ];
  const { record } = v.evaluate(ctx, choices, replay);
  assert.equal(record.entries[2].result.threshold, '-0.2');
  assert.equal(record.entries[2].result.timeline[0].status, 'supported');
  assert.equal(v.suggest(ctx, 2).id, 'output');
  assert.equal(v.suggest(ctx, 3).id, 'prices');
  assert.throws(
    () => v.restore(ctx, JSON.stringify(record).replace('"negative"', '"magnitude"'), replay),
    /differ/,
  );
  delete choices[2].direction;
  assert.throws(() => v.evaluate(ctx, choices, replay), /decrease/);
  choices[2] = null;
  choices[4] = { claim: 'sales_gap', op: 'eq' };
  assert.throws(() => v.evaluate(ctx, choices, replay), /Invalid binding/);
});
test('disambiguation does not mutate other occurrences', async () => {
  const ctx = await v.prepare('1.234 ve 1.234', 'tr', tr, replay);
  const { record } = v.evaluate(ctx, [bind, { ...bind, locale: 'en' }], replay);
  assert.deepEqual(
    record.entries.map((x) => x.result.threshold),
    ['1234', '1.234'],
  );
  assert.throws(() => v.evaluate(ctx, [bind, { ...bind, locale: 'de' }], replay), /format override/);
  assert.equal(one('Reel GSYH %0,5 daraldı').decline, true);
  assert.equal(one('2025 yılında').reason, 'date');
  assert.equal(one('150 bin dolar').reason, 'currency');
  assert.equal(one('approximately 20%', 'en').reason, 'approximate');
});
