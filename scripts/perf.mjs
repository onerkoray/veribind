// One sample is a sequential replay of all panels. Input buffers are preloaded.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { cpus } from 'node:os';
const rounds = Number(process.argv[2] ?? 30);
assert(Number.isInteger(rounds) && rounds >= 10 && rounds <= 1000);
const manifest = readFileSync('benchmarks/revision-50/manifest.json');
const panels = Object.keys(JSON.parse(manifest).files)
  .filter((k) => k.endsWith('.json'))
  .map((k) => readFileSync(k));
const wasm = readFileSync('target/wasm32-unknown-unknown/release/veribind_wasm.wasm');
const native = 'target/release/veribind';
const {
  instance: { exports: w },
} = await WebAssembly.instantiate(wasm);
function resident(raw) {
  const p = w.vb_reserve(raw.length);
  new Uint8Array(w.memory.buffer, p, raw.length).set(raw);
  const out = w.vb_run();
  return JSON.parse(new TextDecoder().decode(new Uint8Array(w.memory.buffer, out, w.vb_len())));
}
function cli(input) {
  return JSON.parse(execFileSync(native, ['check', '-', '--json'], { input }));
}
const methods = { cli, resident };
const gold = panels.map(cli);
assert.equal(gold.flatMap((r) => r.findings).length, 50);
function sample(method) {
  const start = performance.now();
  const results = panels.map(method);
  const elapsed = performance.now() - start;
  assert.deepEqual(results, gold);
  return +elapsed.toFixed(4);
}
const samples = { cli: [], resident: [] };
for (let r = -5; r < rounds; r++) {
  const keys = Object.keys(methods);
  for (const key of r % 2 ? keys.reverse() : keys) {
    const ms = sample(methods[key]);
    if (r >= 0) samples[key].push(ms);
  }
}
function stats(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const pct = (q) => sorted[Math.ceil(q * rounds) - 1];
  return { p50_ms: pct(0.5), p95_ms: pct(0.95), samples_ms: values };
}
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
console.log(
  JSON.stringify(
    {
      engine: gold[0].engine,
      panels: panels.length,
      claims: 50,
      warmup: 5,
      rounds,
      unit: 'ms per nine panels including JSON decode',
      runtime: process.version,
      platform: process.platform,
      arch: process.arch,
      cpu: cpus()[0]?.model,
      sha256: { suite: sha(manifest), cli: sha(readFileSync(native)), wasm: sha(wasm) },
      cli: stats(samples.cli),
      resident_wasm: stats(samples.resident),
    },
    null,
    2,
  ),
);
