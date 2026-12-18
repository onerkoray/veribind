import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const binary = readFileSync('target/wasm32-unknown-unknown/release/veribind_wasm.wasm');
const {
  instance: { exports: w },
} = await WebAssembly.instantiate(binary, {});
function run(input) {
  const ptr = w.vb_reserve(input.length);
  new Uint8Array(w.memory.buffer, ptr, input.length).set(input);
  const out = w.vb_run();
  return JSON.parse(new TextDecoder().decode(new Uint8Array(w.memory.buffer, out, w.vb_len())));
}
const data = readFileSync('examples/bea/panel.json');
const panel = JSON.parse(data);
const inputs = [data];
for (const a of panel.releases)
  for (const b of panel.releases) {
    if (a.date <= b.date)
      inputs.push(Buffer.from(JSON.stringify({ ...panel, published: a.date, as_of: b.date })));
  }
for (const group of ['q252', 'q253', 'q254', 'q261', 'q262'])
  inputs.push(readFileSync('benchmarks/revision-50/' + group + '.json'));
const v2 = readFileSync('examples/us-brief/panel.json');
inputs.push(v2,readFileSync('examples/tr-bulten/panel.json'));
const multi = JSON.parse(v2);
const days = multi.sources.flatMap((s) => s.releases.map((r) => r.date)).sort();
for (const published of days)
  for (const as_of of days)
    if (published <= as_of) inputs.push(Buffer.from(JSON.stringify({ ...multi, published, as_of })));
for (const group of ['uk', 'ca', 'eu'])
  inputs.push(readFileSync('benchmarks/international/' + group + '.json'));
inputs.push(
  execFileSync(process.execPath, ['dist/veribind-files.cjs', '--panel', 'examples/files/us.parquet']),
);
for (const input of inputs) {
  const native = execFileSync(process.platform === 'win32' ? 'target/debug/veribind.exe' : 'target/debug/veribind', ['check', '-', '--json'], { input });
  assert.deepEqual(run(input), JSON.parse(native));
}
for (const input of [v2, data]) {
  const stdinReport = execFileSync(process.execPath, ['dist/veribind-files.cjs', '--report'], { input });
  assert.deepEqual(JSON.parse(stdinReport), run(input));
}
assert(run(Buffer.from('{}')).error);
assert.equal(w.vb_reserve(1048577), 0);
console.log(inputs.length + ' complete reports agree across Rust CLI and WASM');
