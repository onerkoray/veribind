import { read, expect } from './read.mjs';
const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const byId = (a, b) => order(a.id, b.id);
const key = (source, date, id) => source + '/' + date + '/' + id;
const allUnits = ['count', 'index', 'scalar', 'percent', 'pp', 'bps'];
const validId = /^[a-z][a-z0-9._]{0,79}$/;
export function normalize(input) {
  const s = String(input).trim();
  if (s === '') return null;
  const m = /^(-?)(\d{1,18})(?:\.(\d{1,9}))?$/.exec(s);
  expect(m, 'Expected a plain decimal with ≤18 integer and ≤9 fraction digits, got ' + s.slice(0, 40));
  const a = m[2].replace(/^0+(?=\d)/, ''),
    b = (m[3] ?? '').replace(/0+$/, '');
  return (m[1] && (a !== '0' || b) ? '-' : '') + a + (b ? '.' + b : '');
}
export async function hash(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (v) =>
    v.toString(16).padStart(2, '0'),
  ).join('');
}
export const encode = (v) => new TextEncoder().encode(JSON.stringify(v, null, 2) + '\n');
function compatible(s, row) {
  return s.source === row.source && s.unit === row.unit;
}
export function validateOrigins(input, cells) {
  expect(cells && typeof cells === 'object' && !Array.isArray(cells), 'Invalid origin map');
  const index = new Map();
  for (const s of input.sources)
    for (const r of s.releases) {
      index.set(s.id + '/' + r.date, new Map(r.observations.map((o) => [o.id, o.value])));
    }
  for (const [key, c] of Object.entries(cells)) {
    const [src, day, id] = key.split('/'),
      snapshot = index.get(src + '/' + day);
    if (
      key !== src + '/' + day + '/' + id ||
      !snapshot ||
      !input.series.some((s) => s.source === src && s.id === id) ||
      !c ||
      !['file', 'where', 'format', 'sha256', 'raw'].every(
        (k) => typeof c[k] === 'string' && c[k].length < 1024,
      ) ||
      !/^[a-f0-9]{64}$/.test(c.sha256) ||
      normalize(c.raw) !== normalize(snapshot.get(id) ?? '')
    )
      throw Error('Invalid evidence entry ' + key);
  }
}
export async function scan(files, verify, base = null, previous = {}, original = null) {
  expect(
    files.length >= 1 && files.length <= 32 && files.reduce((n, f) => n + f.bytes.length, 0) <= 33554432,
    'Select 1–32 files totalling at most 32 MiB',
  );
  if (base) expect(base.version === 2, 'Append requires a v2 panel');
  const p = structuredClone(
    base ?? {
      version: 2,
      context: 'Imported observations · equality checks',
      period: '',
      published: '',
      as_of: '',
      series: [],
      sources: [],
      claims: [],
    },
  );
  const catalog = new Map(p.series.map((s) => [s.id, s])),
    sources = new Map(p.sources.map((s) => [s.id, s]));
  const groups = new Map(),
    cells = { ...previous },
    seen = new Set(),
    duplicates = [];
  let n = 0;
  for (const file of [...files].sort((a, b) => order(a.name, b.name))) {
    try {
      const digest = await hash(file.bytes);
      if (seen.has(digest)) {
        duplicates.push(file.name);
        continue;
      }
      seen.add(digest);
      for (const { row, format, where } of await read(file)) {
        try {
          expect(++n <= 16384, 'Batch exceeds 16,384 rows');
          const { period, source, series, date, unit } = row;
          expect(period && (!p.period || period === p.period), 'Use one matching period per scan');
          p.period = period;
          expect(
            validId.test(series) && /^[a-z][a-z0-9_.-]{0,79}$/.test(source),
            'Invalid source or series ID',
          );
          expect(/^\d{4}-\d\d-\d\d$/.test(date), 'Expected release date YYYY-MM-DD');
          expect(allUnits.includes(unit), 'Unknown unit ' + unit);
          if (!sources.has(source)) {
            expect(!base, 'Unknown source in append mode');
            sources.set(source, { id: source, label: row.publisher || source, releases: [] });
          }
          if (!catalog.has(series)) {
            expect(!base, 'Unknown series in append mode');
            catalog.set(series, { id: series, label: row.subject || series, unit, source });
          }
          const def = catalog.get(series);
          expect(
            compatible(def, row) &&
              (!row.subject || row.subject === def.label) &&
              (!row.publisher || row.publisher === sources.get(source).label),
            'Series owner, label or unit changed',
          );
          const group = source + '/' + date;
          if (!groups.has(group))
            groups.set(group, {
              source,
              date,
              label: row.edition || date,
              locator: row.locator || '',
              values: new Map(),
              files: new Set(),
            });
          const g = groups.get(group);
          expect(
            (row.edition || date) === g.label && (row.locator || '') === g.locator,
            'Inconsistent release metadata',
          );
          expect(!g.values.has(series), 'Duplicate observation ' + series + ' on ' + date);
          const value = normalize(row.value);
          g.values.set(series, value);
          g.files.add(digest);
          cells[key(source, date, series)] ??= {
            file: file.name,
            sha256: digest,
            format,
            where,
            raw: row.value,
          };
        } catch (e) {
          throw Error(where + ' · ' + e.message);
        }
      }
    } catch (e) {
      throw Error(file.name + ' · ' + e.message);
    }
  }
  const imported = [],
    equivalent = [];
  for (const g of [...groups.values()].sort((a, b) => order(a.date, b.date) || order(a.source, b.source))) {
    const observations = Array.from(g.values, ([id, value]) => ({ id, value }))
      .filter((o) => o.value !== null)
      .sort(byId);
    const src = sources.get(g.source),
      old = src.releases.find((r) => r.date === g.date);
    if (old) {
      expect(
        old.observations.length === observations.length &&
          old.observations.every((o) => normalize(o.value) === g.values.get(o.id)),
        g.source +
          ' ' +
          g.date +
          ' conflicts with an existing snapshot. Give the correction a new release date.',
      );
      equivalent.push(g.source + '/' + g.date);
      continue;
    }
    src.releases.push({
      date: g.date,
      label: g.label,
      source: g.locator || 'local sha256 ' + [...g.files].sort().join(' '),
      observations,
    });
    src.releases.sort((a, b) => order(a.date, b.date));
    imported.push(g.source + '/' + g.date);
    if (!p.published) p.published = g.date;
    if (g.date > p.as_of) p.as_of = g.date;
  }
  if (!base) {
    p.series = [...catalog.values()].sort(byId);
    p.sources = [...sources.values()].sort(byId);
    for (const s of p.series) {
      const first = sources
        .get(s.source)
        .releases.flatMap((r) => r.observations)
        .find((o) => o.id === s.id);
      expect(first, 'No observed value for ' + s.id);
      p.claims.push({
        id: s.id,
        document: 'generated-baselines.md',
        line: p.claims.length + 1,
        subject: s.label,
        formula: s.id,
        op: 'eq',
        threshold: first.value,
        unit: s.unit,
      });
    }
  }
  const bytes = original && !imported.length ? original : encode(p),
    report = verify(bytes);
  validateOrigins(p, cells);
  return { bytes, report, cells, imported, equivalent, duplicates };
}

export function discover(r, cells = {}) {
  expect(r.version === 2, 'Lineage requires v2');
  const changes = [],
    edges = [],
    origins = {},
    byDay = new Map(),
    evaluations = [];
  const owners = new Map(r.series.map((s) => [s.id, s.source]));
  for (const f of r.findings) {
    for (const id of f.dependencies)
      edges.push({
        series: id,
        claim: f.id,
        formula: f.predicate.formula,
        document: f.predicate.document,
        line: f.predicate.line,
      });
    f.timeline.forEach((t, i) => {
      const reads = Object.fromEntries(
        f.dependencies.map((id) => {
          const source = owners.get(id),
            day = t.vintages[source];
          return [id, day ? key(source, day, id) : null];
        }),
      );
      evaluations.push({
        claim: f.id,
        date: t.date,
        reads,
        status: t.status,
        exact: t.exact,
        value: t.value,
        reason: t.reason,
        missing: t.missing,
      });
      if (!i) return;
      const prev = f.timeline[i - 1];
      for (const id of t.changed_inputs) {
        const k = t.date + '/' + id;
        if (!byDay.has(k)) byDay.set(k, []);
        byDay
          .get(k)
          .push({
            claim: f.id,
            from: prev.value,
            to: t.value,
            before: prev.status,
            after: t.status,
            impact:
              !prev.exact || !t.exact
                ? 'indeterminate'
                : prev.status !== t.status
                  ? 'conclusion_changed'
                  : prev.exact !== t.exact
                    ? 'value_changed'
                    : 'offset',
            joint: t.changed_inputs.length > 1,
            inputs: t.changed_inputs,
          });
      }
    });
  }
  const counts = {
    initial: 0,
    unavailable: 0,
    unchanged: 0,
    revised: 0,
    withdrawn: 0,
    restored: 0,
    introduced: 0,
  };
  for (const source of r.sources) {
    for (const series of r.series.filter((s) => s.source === source.id)) {
      let last = null,
        had = false,
        prior = null;
      for (const [i, release] of source.releases.entries()) {
        const cell = release.observations.find((x) => x.id === series.id);
        const value = normalize(cell?.value ?? '');
        const id = key(source.id, release.date, series.id);
        const evidence = cells[id];
        if (evidence) expect(normalize(evidence.raw) === value, 'Origin mismatch at ' + id);
        origins[id] = {
          source: source.id,
          date: release.date,
          series: series.id,
          unit: series.unit,
          value,
          locator: release.source,
          edition: release.label,
          evidence: evidence ?? null,
        };
        const lateStart = !i && release.date > r.published && value !== null;
        const category = lateStart
          ? 'introduced'
          : !i
            ? value === null
              ? 'unavailable'
              : 'initial'
            : value === last
              ? 'unchanged'
              : value === null
                ? 'withdrawn'
                : last === null
                  ? had
                    ? 'restored'
                    : 'introduced'
                  : 'revised';
        counts[category]++;
        if ((i || lateStart) && category !== 'unchanged')
          changes.push({
            id,
            previous: prior,
            category,
            source: source.id,
            series: series.id,
            date: release.date,
            before: last,
            after: value,
            unit: series.unit,
            in_window: release.date > r.published,
            findings: byDay.get(release.date + '/' + series.id) ?? [],
          });
        if (value !== null) had = true;
        last = value;
        prior = id;
      }
    }
  }
  changes.sort((a, b) => order(b.date, a.date) || order(a.id, b.id));
  return { version: 1, panel_sha256: r.input_sha256, counts, changes, origins, edges, evaluations };
}
