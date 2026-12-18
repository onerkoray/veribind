'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync: read } = require('node:fs');
const { compare } = require('../site/compare.cjs');
const { prepare, evaluate, restore } = require('../site/scan.cjs');
const { replay } = require('./scan.cjs');
const text = read('examples/compare/draft.txt', 'utf8');
const previous = read('examples/compare/previous.json');
const record = read('examples/compare/record.json', 'utf8');
const latest = read('examples/us-brief/panel.json');
const bytes = (x) => Buffer.from(JSON.stringify(x));
const run = (updated = latest, base = previous, raw = record, draft = text) =>
  compare(draft, 'en', base, raw, updated, replay);
test('full history and renewed scan are independently replayable', async () => {
  const { report, updated, current } = await run();
  assert.deepEqual(report.counts, {
    bound: 4,
    pending: 0,
    skipped: 0,
    changed: 4,
    attention: 3,
    reversals: 6,
  });
  assert.deepEqual(
    report.items.map((x) => [x.outcome, x.flips]),
    [
      ['recovered', 2],
      ['number', 0],
      ['lost', 1],
      ['lost', 3],
    ],
  );
  assert.deepEqual(
    report.items[0].points.map((t) => t.value),
    ['2.7', '2.4', '2.5'],
  );
  assert.deepEqual(restore(current, JSON.stringify(updated.record), replay).record, updated.record);
  assert.ok(!JSON.stringify(report).includes('Private final'));
});
test('a second review counts only new transitions', async () => {
  const mid = JSON.parse(latest);
  mid.as_of = '2025-06-26';
  for (const s of mid.sources) s.releases = s.releases.filter((r) => r.date <= mid.as_of);
  const first = await run(bytes(mid));
  const second = await run(latest, bytes(mid), JSON.stringify(first.updated.record));
  assert.equal(first.report.counts.reversals, 3);
  assert.equal(second.report.counts.reversals, 3);
  assert.deepEqual(second.updated.record, (await run()).updated.record);
});
test('no release, pending and skipped decisions', async () => {
  const ctx = await prepare(text, 'en', previous, replay);
  const choices = JSON.parse(record).entries.map((e) => e.decision);
  choices[0] = null;
  choices[2] = { skip: 'context' };
  const current = bytes({ ...JSON.parse(previous), as_of: '2025-05-30' });
  const { report, updated } = await run(
    current,
    previous,
    JSON.stringify(evaluate(ctx, choices, replay).record),
  );
  assert.deepEqual(report.counts, {
    bound: 2,
    pending: 1,
    skipped: 1,
    changed: 0,
    attention: 0,
    reversals: 0,
  });
  assert.deepEqual(
    updated.record.entries.map((e) => e.decision),
    choices,
  );
  assert.deepEqual(
    report.items.map((e) => e.index),
    [1, 3],
  );
  const empty = evaluate(
    ctx,
    choices.map(() => null),
    replay,
  );
  await assert.rejects(run(current, previous, JSON.stringify(empty.record)), /at least one/);
});
test('a missing observation creates a gap, never an inferred reversal', async () => {
  const panel = JSON.parse(latest);
  const r = panel.sources[0].releases[2];
  r.observations = r.observations.filter((o) => o.id !== 'sales');
  const item = (await run(bytes(panel))).report.items[0];
  assert.equal(item.outcome, 'resolved');
  assert.equal(item.flips, 0);
  assert.deepEqual(
    item.transitions.map((t) => t.change),
    ['gap', 'resolved'],
  );
  assert.equal(item.attention, true);
});
test('reject stale or edited inputs', async () => {
  await assert.rejects(run(previous), /later/);
  await assert.rejects(run(latest, previous, record, text + '!'), /text_sha256/);
  await assert.rejects(run(latest, bytes(JSON.parse(previous))), /panel_sha256/);
  await assert.rejects(run(latest, previous, record.replace('"2.7"', '"2.8"')), /differ/);
  await assert.rejects(run(latest, previous, record.replace(JSON.parse(record).engine, 'older')), /engine/);
});
test('reject revised history, changed definitions and retroactive insertions', async () => {
  const p = JSON.parse(latest);
  p.sources[0].releases[0].observations[0].value = '3.9';
  await assert.rejects(run(bytes(p)), /history changed/);
  const q = JSON.parse(latest);
  q.claims.find((c) => c.id === 'sales_gap').formula = 'gdp - sales';
  await assert.rejects(run(bytes(q)), /definitions changed/);
  const r = JSON.parse(latest);
  r.sources[1].releases[1].date = '2025-05-28';
  await assert.rejects(run(bytes(r)), /Backdated/);
});
