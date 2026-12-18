import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import wasm from '../target/wasm32-unknown-unknown/release/veribind_wasm.wasm';
import { scan, discover, validateOrigins } from './engine.mjs';

const help =
  'Usage: node dist/veribind-files.cjs [--base panel.json] [--panel | --lineage] [--fail-on-flip] FILE_OR_DIRECTORY ...';
async function main() {
  const paths = [];
  let mode = 'bundle',
    basePath,
    gate = false;
  const args = process.argv.slice(2);
  // The team pilot also runs on machines without a native Rust toolchain.
  const stdinReport = args.length === 1 && args[0] === '--report';
  if (stdinReport) args.pop();
  while (args.length) {
    const a = args.shift();
    if (a === '--help') {
      console.log(help);
      return;
    }
    if (a === '--base' && !basePath && args.length) basePath = args.shift();
    else if (a === '--fail-on-flip') gate = true;
    else if (['--panel', '--lineage'].includes(a) && mode === 'bundle') mode = a.slice(2);
    else if (a.startsWith('-')) throw Error(help);
    else if (lstatSync(a).isDirectory()) {
      for (const name of readdirSync(a).sort())
        if (/\.(csv|tsv|xlsx|db|sqlite3?|parquet)$/i.test(name)) paths.push(join(a, name));
    } else paths.push(a);
  }
  const {
    instance: { exports: w },
  } = await WebAssembly.instantiate(wasm, {});
  function verify(bytes) {
    if (bytes.length > 1048576) throw Error('Panel exceeds 1 MiB');
    const ptr = w.vb_reserve(bytes.length);
    new Uint8Array(w.memory.buffer, ptr, bytes.length).set(bytes);
    const out = w.vb_run();
    const r = JSON.parse(new TextDecoder().decode(new Uint8Array(w.memory.buffer, out, w.vb_len())));
    if (r.error) throw Error(r.error);
    return r;
  }
  if (stdinReport) {
    let length = 0;
    const parts = [];
    for await (const chunk of process.stdin) {
      length += chunk.length;
      if (length > 1048576) throw Error('Panel exceeds 1 MiB');
      parts.push(chunk);
    }
    process.stdout.write(JSON.stringify(verify(Buffer.concat(parts))) + '\n');
    return;
  }
  let base,
    original,
    baseReport,
    previous = {};
  if (basePath) {
    const stat = lstatSync(basePath);
    if (!stat.isFile() || stat.size > 16777216) throw Error('Use a panel or import bundle up to 16 MiB');
    const buf = readFileSync(basePath),
      obj = JSON.parse(buf.toString());
    original = obj.veribind_import === 1 ? new TextEncoder().encode(obj.panel) : buf;
    baseReport = verify(original);
    base = JSON.parse(new TextDecoder().decode(original));
    if (base.version !== 2) throw Error('Use a v2 panel');
    if (obj.veribind_import === 1) {
      if (baseReport.input_sha256 !== obj.digest) throw Error('Incorrect import digest');
      previous = obj.cells;
      validateOrigins(base, previous);
    }
  }
  if (!paths.length && (!base || mode !== 'lineage')) throw Error(help);
  let size = 0;
  const files = paths.map((path) => {
    const stat = lstatSync(path);
    size += stat.size;
    if (!stat.isFile() || paths.length > 32 || stat.size > 16777216 || size > 33554432)
      throw Error('Use ≤32 regular files, ≤16 MiB each and ≤32 MiB total');
    return { name: basename(path), bytes: new Uint8Array(readFileSync(path)) };
  });
  if (!files.length) {
    console.log(JSON.stringify(discover(baseReport, previous), null, 2));
    if (gate && baseReport.findings.some((f) => f.flips)) process.exitCode = 1;
    return;
  }
  const result = await scan(files, verify, base, previous, original);
  const lineage = discover(result.report, result.cells);
  const fresh = new Set(result.imported);
  const ids = new Set(
    lineage.changes
      .filter((c) => fresh.has(c.source + '/' + c.date))
      .flatMap((c) => c.findings.map((f) => f.claim)),
  );
  // Backfills can change the publication snapshot or an existing later decision.
  if (baseReport) {
    for (const f of result.report.findings) {
      const old = baseReport.findings.find((a) => a.id === f.id);
      const byDay = new Map(f.timeline.map((t) => [t.date, t.inputs]));
      if (old.timeline.some((t) => JSON.stringify(t.inputs) !== JSON.stringify(byDay.get(t.date))))
        ids.add(f.id);
    }
  }
  const affected = [...ids].sort();
  const bundle = {
    veribind_import: 1,
    affected,
    panel: new TextDecoder().decode(result.bytes),
    digest: result.report.input_sha256,
    cells: result.cells,
    imported: result.imported,
    equivalent: result.equivalent,
    duplicates: result.duplicates,
  };
  if (mode === 'panel') process.stdout.write(result.bytes);
  else console.log(JSON.stringify(mode === 'lineage' ? lineage : bundle, null, 2));
  if (gate && result.report.findings.some((f) => f.flips)) process.exitCode = 1;
}
main().catch((e) => {
  console.error('veribind-files: ' + e.message);
  process.exitCode = 2;
});
