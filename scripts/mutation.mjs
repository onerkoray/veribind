// Seeded mutation probe. Not coverage-guided fuzzing.
// Every mutant must exit 0, 1 or 2 without a panic. Accepted mutants must match WASM exactly.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
const count = Number(process.argv[2] ?? 600);
let seed = Number(process.argv[3] ?? 8723);
const bin = resolve('target/debug/veribind' + (process.platform === 'win32' ? '.exe' : ''));
const {
  instance: { exports: w },
} = await WebAssembly.instantiate(readFileSync('target/wasm32-unknown-unknown/release/veribind_wasm.wasm'), {});
function run(input) {
  const ptr = w.vb_reserve(input.length);
  new Uint8Array(w.memory.buffer, ptr, input.length).set(input);
  const out = w.vb_run();
  return JSON.parse(new TextDecoder().decode(new Uint8Array(w.memory.buffer, out, w.vb_len())));
}
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const seeds = [
  'examples/bea/panel.json',
  'examples/us-brief/panel.json',
  'examples/tr-bulten/panel.json',
  'benchmarks/revision-50/q252.json',
  'benchmarks/international/eu.json',
].map((p) => readFileSync(p, 'utf8'));
const numbers = ['0', '-0.0', '2.5', '2.50', '-2.5', '1000000', '0.0001', '3.14159', '-99.9'];
const hostile = [
  '', '1e999', '99999999999999999999999999999999999999.9', '0.000000000000000000000000000001',
  'NaN', '2026-02-29', '2024-02-29', '0000-01-01', '9999-12-31', '2026-13-01', '\u0000', 'İı',
  'a'.repeat(5000), '((((((((((x))))))))))', 'x/0', '1/(x-x)', '--1', '+1', '.5', '1,5',
  null, true, -1, 1.5, 1e30, [], {},
];
// Structural edits, mostly rejected. Exercises the parser and validation paths.
function structural(v) {
  const r = rnd();
  if (Array.isArray(v) && v.length) {
    const i = Math.floor(rnd() * v.length);
    if (r < 0.1) v.splice(i, 1);
    else if (r < 0.2) v.splice(i, 0, structuredClone(v[i]));
    else if (r < 0.25) v.reverse();
    else v[i] = structural(v[i]);
    return v;
  }
  if (v && typeof v === 'object' && Object.keys(v).length) {
    const k = pick(Object.keys(v));
    if (r < 0.1) delete v[k];
    else if (r < 0.15) v[k + '_x'] = v[k];
    else v[k] = structural(v[k]);
    return v;
  }
  if (r < 0.6) return pick(hostile);
  if (typeof v === 'string' && v) {
    const i = Math.floor(rnd() * v.length);
    return v.slice(0, i) + pick('0123456789-./x()+*eE ') + v.slice(i + 1);
  }
  return v;
}
// Value edits keep the shape, so most inputs reach replay.
function values(v) {
  if (Array.isArray(v)) return v.map(values);
  if (v && typeof v === 'object') {
    for (const k in v) v[k] = values(v[k]);
    return v;
  }
  return typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) && rnd() < 0.3 ? pick(numbers) : v;
}
const exits = { 0: 0, 1: 0, 2: 0 };
for (let i = 0; i < count; i++) {
  let doc = JSON.parse(seeds[i % seeds.length]);
  if (i % 2) for (let n = 1 + Math.floor(rnd() * 4); n > 0; n--) doc = structural(doc);
  else doc = values(doc);
  const input = Buffer.from(JSON.stringify(doc));
  const p = spawnSync(bin, ['check', '-', '--json'], { input, timeout: 30000 });
  assert(p.status in exits && !p.stderr.includes('panicked'), `mutant ${i} exited ${p.status}`);
  exits[p.status]++;
  if (p.status !== 2) assert.deepEqual(run(input), JSON.parse(p.stdout), `mutant ${i} differs from WASM`);
}
console.log(`${count} mutants · exit codes ${JSON.stringify(exits)} · accepted reports agree across Rust CLI and WASM`);
