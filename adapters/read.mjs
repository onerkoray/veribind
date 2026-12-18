// Strict local readers. These modules are shared by Studio and the Node CLI.
import Papa from 'papaparse';
import { unzipSync } from 'fflate';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import initSQL from 'sql.js/dist/sql-wasm-browser.js';
import sqliteWasm from 'sql.js/dist/sql-wasm-browser.wasm';
import { parquetMetadata, parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';

const decoder = new TextDecoder('utf-8', { fatal: true });
const maxRows = 16384;
const maxBytes = 16 * 1024 * 1024;
const required = ['period', 'source', 'date', 'series', 'unit', 'value'];
const aliases = {
  source_id: 'source',
  release_date: 'date',
  vintage: 'date',
  indicator: 'series',
  series_id: 'series',
  reference_period: 'period',
};
export function expect(ok, why) {
  if (!ok) throw Error(why);
}
function names(cols) {
  expect(cols.length >= 6 && cols.length <= 64, 'Expected 6–64 columns');
  const keys = Array.from(cols, (c) =>
    String(c ?? '')
      .trim()
      .toLowerCase()
      .replaceAll(' ', '_'),
  ).map((k) => (Object.hasOwn(aliases, k) ? aliases[k] : k));
  expect(
    new Set(keys).size === keys.length &&
      keys.every((k) => /^[a-z][a-z0-9_]*$/.test(k) && !Object.hasOwn(Object.prototype, k)),
    'Duplicate, empty or invalid column name',
  );
  for (const key of required) expect(keys.includes(key), 'Missing column ' + key);
  return keys;
}
function table(header, rows, format, location) {
  const keys = names(header);
  expect(rows.length > 0 && rows.length <= maxRows, 'Expected 1–16,384 data rows');
  return rows.map(({ cells, position }) => {
    const where = location(position, keys.indexOf('value'));
    expect(cells.length === keys.length, where + ' · column count mismatch');
    const row = {};
    keys.forEach((key, i) => {
      let v = cells[i];
      if (v instanceof Date) {
        expect(key === 'date' && v.toISOString().endsWith('T00:00:00.000Z'), 'Date must be a day');
        v = v.toISOString().slice(0, 10);
      }
      if (typeof v === 'number') {
        expect(
          Number.isFinite(v) && Math.abs(v) <= Number.MAX_SAFE_INTEGER,
          where + ' · unsafe number. Use text or DECIMAL',
        );
        if (!Number.isInteger(v))
          expect(
            v.toString().replace(/[-.]/g, '').length <= 15,
            where + ' · use decimal text for high precision',
          );
      }
      expect(v == null || ['string', 'number', 'bigint'].includes(typeof v), where + ' · unsupported cell');
      row[key] = String(v ?? '').trim();
    });
    return { row, where, format };
  });
}
function csv(bytes) {
  const parsed = Papa.parse(decoder.decode(bytes), {
    skipEmptyLines: 'greedy',
    delimitersToGuess: [',', ';', '\t', '|'],
  });
  expect(!parsed.errors.length, parsed.errors[0]?.message);
  const [head, ...data] = parsed.data;
  return table(
    head ?? [],
    data.map((cells, i) => ({ cells, position: i + 2 })),
    'CSV',
    (n, i) => `record ${n}, column ${i + 1}`,
  );
}
function array(v) {
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
}
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: false,
  processEntities: true,
  htmlEntities: true,
});
function xml(files, key) {
  expect(Object.hasOwn(files, key), 'Missing XLSX part ' + key);
  const s = decoder.decode(files[key]);
  expect(!/<!DOCTYPE|<!ENTITY/i.test(s) && XMLValidator.validate(s) === true, 'Invalid workbook XML');
  return parser.parse(s);
}
function plain(v) {
  return String(v?.['#text'] ?? v ?? '');
}
function rich(si) {
  return si?.t != null
    ? plain(si.t)
    : array(si?.r)
        .map((x) => plain(x.t))
        .join('');
}
function letter(n) {
  return n < 26 ? String.fromCharCode(65 + n) : letter(Math.floor(n / 26) - 1) + letter(n % 26);
}
function xlsx(bytes) {
  let size = 0,
    count = 0;
  const files = unzipSync(bytes, {
    filter: (f) => {
      expect(++count <= 1000, 'Too many XLSX parts');
      expect(!/vbaProject|externalLinks/i.test(f.name), 'Macros and external links are unsupported');
      if (
        !/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/.test(
          f.name,
        )
      )
        return false;
      size += f.originalSize;
      expect(size <= 32 * 1024 * 1024, 'Workbook expands beyond 32 MiB');
      return true;
    },
  });
  const book = xml(files, 'xl/workbook.xml').workbook;
  const sheets = array(book.sheets.sheet);
  const sheet =
    sheets.find((s) => s['@name'].toLowerCase() === 'observations') ??
    (sheets.length === 1 ? sheets[0] : null);
  expect(sheet, 'Select the input sheet by naming it observations');
  const rel = array(xml(files, 'xl/_rels/workbook.xml.rels').Relationships.Relationship).find(
    (r) => r['@Id'] === sheet['@id'],
  );
  expect(rel && rel['@TargetMode'] !== 'External', 'Expected an internal worksheet');
  const target = rel['@Target'].replace(/^\/?xl\//, '');
  const rows = array(xml(files, 'xl/' + target).worksheet.sheetData.row);
  const strings = files['xl/sharedStrings.xml']
    ? array(xml(files, 'xl/sharedStrings.xml').sst.si).map(rich)
    : [];
  const matrix = [];
  for (const row of rows) {
    const cells = [];
    for (const c of array(row.c)) {
      const ref = c['@r'],
        m = /^([A-Z]{1,2})(\d+)$/.exec(ref);
      expect(m && m[2] === row['@r'], 'Invalid Excel coordinates');
      const i = [...m[1]].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1;
      expect(i < 64 && !(i in cells), 'Duplicate or out-of-range Excel cell');
      expect(
        !Object.hasOwn(c, 'f') && !['e', 'b'].includes(c['@t']),
        ref + ' · supply values, not formulas, errors or booleans',
      );
      let v = plain(c.v);
      if (c['@t'] === 's') {
        expect(/^\d+$/.test(v) && Number(v) < strings.length, 'Invalid string reference');
        v = strings[Number(v)];
      }
      if (c['@t'] === 'inlineStr') v = rich(c.is);
      cells[i] = v;
    }
    if (cells.some((c) => c !== '')) matrix.push({ cells, position: row['@r'] });
  }
  const header = matrix.shift()?.cells ?? [];
  const dateIndex = names(header).indexOf('date');
  for (const { cells } of matrix) {
    expect(cells.length <= header.length, 'Unexpected cell beyond Excel header');
    cells.length = header.length;
    if (/^\d{5}$/.test(cells[dateIndex])) {
      const base = ['1', 'true'].includes(book.workbookPr?.['@date1904']) ? 24107 : 25569;
      cells[dateIndex] = new Date((Number(cells[dateIndex]) - base) * 86400000).toISOString().slice(0, 10);
    }
  }
  return table(header, matrix, 'XLSX', (n, i) => sheet['@name'] + '!' + letter(i) + n);
}
let ready;
async function sqlite(bytes) {
  const SQL = await (ready ??= initSQL({ wasmBinary: sqliteWasm }));
  const db = new SQL.Database(bytes);
  try {
    db.run('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;');
    const decl = db.exec("SELECT sql FROM sqlite_schema WHERE name='observations' AND type='table'")[0]
      ?.values[0][0];
    expect(
      decl && /^CREATE TABLE/i.test(decl) && !/WITHOUT\s+ROWID/i.test(decl),
      'Expected ordinary observations table with rowid',
    );
    const head = db.exec("PRAGMA table_info('observations')")[0].values.map((a) => a[1]);
    names(head);
    expect(!head.some((h) => ['rowid', '_rowid_', 'oid'].includes(h.toLowerCase())), 'Shadowed SQLite rowid');
    const q = db.prepare('SELECT rowid,* FROM observations ORDER BY rowid LIMIT 16385');
    const rows = [];
    try {
      while (q.step()) {
        const [position, ...cells] = q.get(null, { useBigInt: true });
        rows.push({ position, cells });
      }
    } finally {
      q.free();
    }
    return table(head, rows, 'SQLite', (n) => 'observations · rowid ' + n);
  } finally {
    db.close();
  }
}
// Decode signed Parquet DECIMAL storage before hyparquet converts it to binary64.
function fixed(v, scale) {
  if (v == null) return v;
  let n;
  if (v instanceof Uint8Array) {
    expect(v.length <= 32 && v.length > 0, 'Invalid decimal width');
    n = v[0] & 128 ? -1n : 0n;
    for (const b of v) n = (n << 8n) + BigInt(b);
  } else n = BigInt(v);
  const d = (n < 0n ? -n : n).toString().padStart(scale + 1, '0');
  return (n < 0n ? '-' : '') + (scale ? d.slice(0, -scale) + '.' + d.slice(-scale) : d);
}
async function parquet(bytes) {
  const file = bytes.slice().buffer,
    metadata = parquetMetadata(file);
  expect(metadata.num_rows > 0 && metadata.num_rows <= maxRows, 'Parquet exceeds row limits');
  const schema = metadata.schema.slice(1),
    head = schema.map((c) => c.name);
  names(head);
  const scales = new Map();
  for (const c of schema) {
    expect(!c.num_children && c.repetition_type !== 'REPEATED', 'Expected flat Parquet columns');
    if (c.logical_type?.type === 'DECIMAL' || c.converted_type === 'DECIMAL') {
      const scale = c.scale ?? c.logical_type?.scale ?? 0;
      expect(Number.isInteger(scale) && scale >= 0 && scale <= 9, 'Expected DECIMAL scale 0–9');
      scales.set(c.name, scale);
      delete c.logical_type;
      delete c.converted_type;
    }
  }
  expect(
    metadata.row_groups.reduce((a, g) => a + Number(g.total_byte_size), 0) <= 32 * 1024 * 1024,
    'Parquet expands beyond 32 MiB',
  );
  const data = await parquetReadObjects({ file, metadata, compressors });
  const rows = data.map((row, i) => ({
    position: i + 1,
    cells: head.map((h) => (scales.has(h) ? fixed(row[h], scales.get(h)) : row[h])),
  }));
  return table(head, rows, 'Parquet', (n, i) => 'row ' + n + ' · ' + head[i]);
}
export async function read(file) {
  const { bytes, name } = file;
  expect(
    bytes instanceof Uint8Array && bytes.length && bytes.length <= maxBytes,
    'Empty file or over 16 MiB',
  );
  const header = String.fromCharCode(...bytes.subarray(0, 16));
  if (header.startsWith('SQLite format 3\0')) return sqlite(bytes);
  if (header.startsWith('PAR1')) return parquet(new Uint8Array(bytes));
  if (header.startsWith('PK\x03\x04')) return xlsx(bytes);
  if (/\.(csv|tsv)$/i.test(name)) return csv(bytes);
  throw Error('Expected CSV, TSV, XLSX, SQLite or Parquet');
}
