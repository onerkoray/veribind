// Adapter for the unmodified portfolio kit. Never updates the upstream catalogue.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { FAMILY, config, regions, faviconSvg, ogSvg, ico, crawl } from './kit/kit.mjs';
const entry = JSON.parse(readFileSync('integrations/oss/veribind.json'));
const original = FAMILY.find((p) => p.id === entry.id);
if (!original) FAMILY.push(entry);
const c = config('web');
assert.equal(c.mark, entry.mark);
assert.equal(c.url, entry.url);
assert.equal(
  createHash('sha256').update(readFileSync('web/kit.css')).digest('hex'),
  '7fca25e9f31fc9b73e9e09e6e725d7adfdedb3b98eedc9e1f0b11595a4563e9b',
);
const section = regions({ ...c, note: '@@NOTE@@' });
// No public source repository or canonical project host is assumed for offline previews.
const foot = section.foot
  .split('\n')
  .filter((line) => !line.includes('>Source</a>') && !line.includes('aria-current="page"'))
  .join('\n')
  .replaceAll('<a href=', '<a target="_blank" rel="noopener" href=');
const mode = process.argv[2];
if (mode === 'icons') {
  const pngs = [16, 32, 48].map((size) => [size, readFileSync(`dist/ico-${size}.png`)]);
  writeFileSync('dist/public/favicon.ico', ico(pngs));
} else if (mode === 'write') {
  writeFileSync('web/foot.html', foot + '\n');
  writeFileSync('brand/logo.svg', faviconSvg(c));
} else {
  assert.equal(readFileSync('brand/logo.svg', 'utf8'), faviconSvg(c));
  assert.equal(readFileSync('web/foot.html', 'utf8'), foot + '\n');
  if (mode === 'public') {
    console.log(JSON.stringify({ head: section.head, og: ogSvg(c), favicon: faviconSvg(c), ...crawl(c) }));
  } else console.log('Site kit, project entry, logo and family menu agree.');
}
