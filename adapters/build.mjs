import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
mkdirSync('dist', { recursive: true });
const common = {
  bundle: true,
  target: 'es2022',
  minify: true,
  legalComments: 'none',
  loader: { '.wasm': 'binary' },
  charset: 'ascii',
};
await build({
  ...common,
  entryPoints: ['adapters/engine.mjs'],
  platform: 'browser',
  format: 'iife',
  globalName: 'VbFiles',
  outfile: 'dist/readers.js',
});
await build({
  ...common,
  entryPoints: ['adapters/cli.mjs'],
  platform: 'node',
  format: 'cjs',
  outfile: 'dist/veribind-files.cjs',
});
let notices = '';
const lock = JSON.parse(readFileSync('adapters/package-lock.json', 'utf8'));
for (const [dir, meta] of Object.entries(lock.packages)) {
  if (!dir || dir.startsWith('node_modules/@esbuild/')) continue;
  const file =
    dir === 'node_modules/@nodable/entities'
      ? 'adapters/entities-LICENSE.txt'
      : ['LICENSE', 'LICENSE.md', 'LICENSE.txt'].map((k) => 'adapters/' + dir + '/' + k).find(existsSync);
  if (!file) throw Error('No license for ' + dir);
  notices += '\n' + dir.slice(13) + ' ' + meta.version + '\n' + readFileSync(file, 'utf8') + '\n';
}
writeFileSync('dist/readers-LICENSE.txt', notices);
