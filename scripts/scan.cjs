// Offline verifier for a human-selected prose scan. No implicit publication approval.
'use strict';
const { statSync, readFileSync } = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const prose = require('../site/scan.cjs');
function read(file, max) {
  const s = statSync(file);
  if (!s.isFile() || s.size > max) throw Error('Invalid file or size.');
  return readFileSync(file);
}
function replay(bytes) {
  const executable = path.resolve(__dirname, '../dist/veribind-files.cjs');
  return JSON.parse(
    execFileSync(process.execPath, [executable, '--report'], {
      input: bytes,
      maxBuffer: 64 * 1024 * 1024,
      timeout: 30000,
      stdio: ['pipe', 'pipe', 'pipe'],
    }),
  );
}
async function main(args) {
  const [cmd, lang, text, panel, record, updated, option] = args;
  if (cmd === 'compare') {
    if (args.length !== 6 && !(args.length === 7 && option === '--record'))
      throw Error('Expected compare tr|en draft.txt previous.json record.json updated.json [--record]');
    const data = await require('../site/compare.cjs').compare(
      prose.decodeText(read(text, 131072)),
      lang,
      read(panel, 1048576),
      prose.decodeText(read(record, 4194304)),
      read(updated, 1048576),
      replay,
    );
    console.log(JSON.stringify(option ? data.updated.record : data.report));
    return 0;
  }
  if (!(
    ['tr', 'en'].includes(lang) &&
    ((cmd === 'list' && args.length === 3) || (cmd === 'verify' && args.length === 5))
  )) {
    throw Error(
      'Use node scripts/scan.cjs list tr|en text.txt OR verify tr|en text.txt panel.json record.json',
    );
  }
  const draft = prose.decodeText(read(text, 131072));
  if (cmd === 'list') {
    const rows = prose.scan(draft, lang);
    console.log(JSON.stringify(rows, null, 2));
    return rows.length ? 0 : 1;
  }
  const ctx = await prose.prepare(draft, lang, read(panel, 1048576), replay);
  const {
    record: { entries },
    findings,
  } = prose.restore(ctx, prose.decodeText(read(record, 4194304)), replay);
  const pending = entries.filter((x) => x.decision === null).length;
  console.log(
    JSON.stringify({
      ...ctx.base,
      pending,
      checked: findings.length,
      skipped: entries.length - findings.length - pending,
      flagged: findings.filter((x) => x.review).length,
    }),
  );
  return pending || !findings.length ? 1 : 0;
}
if (require.main === module)
  main(process.argv.slice(2))
    .then((code) => (process.exitCode = code))
    .catch((e) => {
      console.error('Scan failed.', e.message);
      process.exitCode = 2;
    });
module.exports = { replay };
