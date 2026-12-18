'use strict';
const $ = (id) => document.getElementById(id),
  all = (selector) => [...document.querySelectorAll(selector)];
const utf8 = new TextDecoder('utf-8', { fatal: true });
const decode = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const multi = decode('@@MULTI@@'),
  legacy = decode('@@BEA@@');
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const iconPaths = {
  bell: 'M6 9a6 6 0 0 1 12 0c0 6 3 6 3 8H3c0-2 3-2 3-8M10 21h4',
  branch:
    'M6 8v8m0 0c0-6 12 0 12-8M9 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M9 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0M21 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  database: 'M3 5a9 3 0 1 0 18 0a9 3 0 1 0-18 0 M3 5v14a9 3 0 0 0 18 0V5 M3 12a9 3 0 0 0 18 0',
  flask: 'M9 3h6 M10 3v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3 M8 14h8',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1M18 18l1 1M5 19l1-1M18 6l1-1',
  folder: 'M3 19V6q0-2 2-2h5l2 3h8v4M3 20h16l3-9H6z',
  download: 'M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5',
  reset: 'M4 5v6h6M4 11a8 8 0 1 1 2 7',
  file: 'M5 3h10l5 5v13H5zM14 3v6h6M9 13h7M9 17h5',
  flag: 'M5 21V4q3-2 7 0t8 0v10q-4 2-8 0t-7 0',
  path: 'M2 16h4l4-10 4 13 3-8h5',
  check: 'M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9M8 12l3 3 5-6',
};
const icon = (name) =>
  `<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${iconPaths[name]}"/></svg>`;
all('[data-icon]').forEach((b) => b.insertAdjacentHTML('afterbegin', icon(b.dataset.icon)));
const words = { ge: 'at least', le: 'at most', gt: 'above', lt: 'below', eq: 'exactly' };
const ops = { ge: '≥', le: '≤', gt: '>', lt: '<', eq: '=' };
const units = { percent: '%', pp: ' pp', bps: ' bps', count: '', scalar: '', index: ' idx' };
const date = (s, short = false) =>
  s
    ? new Date(s + 'T00:00:00Z').toLocaleDateString('en-GB', {
        timeZone: 'UTC',
        day: 'numeric',
        month: 'short',
        year: short ? undefined : 'numeric',
      })
    : 'Unavailable';
const nice = (s) => s.charAt(0).toUpperCase() + s.slice(1).replaceAll('_', ' ');
let wasm,
  original,
  active,
  p,
  report,
  rows,
  sources,
  visible = [],
  current = 0,
  tab = 'review',
  sort = '',
  direction = 1;
const sessions = new Map();
const notes = () => sessions.get(report.input_sha256);
const done = (f) => !!notes().get(f.id)?.done;
const fmt = (v, u) => (v === null ? '—' : v + units[u]);
const changed = (f) => !!f.flips;
const gap = (f) => f.timeline.some((t) => t.status === 'insufficient_evidence');
const outcome = (f) =>
  gap(f)
    ? ['warn', 'Evidence gap']
    : f.after.status === 'contradicted'
      ? ['bad', f.before.status === 'contradicted' ? 'Unsupported' : 'Lost support']
      : f.flips
        ? ['warn', f.before.status === 'contradicted' ? 'Gained support' : 'Restored']
        : ['good', 'Supported'];
const chip = (f) => `<span class="chip ${outcome(f)[0]}">${outcome(f)[1]}</span>`;
const predicates = {
  all: () => true,
  changed,
  gap,
  done,
  stable: (f) => !f.review,
  open: (f) => f.review && !done(f),
  number: (f) => f.impact === 'value_changed',
};
function verify(bytes) {
  if (bytes.length > 1048576) throw Error('Panel exceeds 1 MiB');
  const ptr = wasm.vb_reserve(bytes.length);
  new Uint8Array(wasm.memory.buffer, ptr, bytes.length).set(bytes);
  const out = wasm.vb_run();
  const r = JSON.parse(utf8.decode(new Uint8Array(wasm.memory.buffer, out, wasm.vb_len())));
  if (r.error) throw Error(r.error);
  return r;
}
const encoded = (x) => new TextEncoder().encode(JSON.stringify(x, null, 2) + '\n');
function normalize(f, index) {
  const c = f.predicate;
  if (p.version === 2) return { ...f, ...c, index };
  const name = (id) => p.series.find((s) => s.id === id).label;
  const timeline = f.timeline.map((x, i) => ({
    ...x,
    date: i ? x.release : p.published,
    events: ['panel'],
    vintages: { panel: x.release },
    inputs: { [c.left]: x.left, ...(c.minus ? { [c.minus]: x.right } : {}) },
    changed_inputs: [],
    reason: x.missing.length ? 'missing_observation' : null,
  }));
  return {
    ...f,
    ...c,
    index,
    subject: name(c.left) + (c.minus ? ' minus ' + name(c.minus) : ''),
    formula: c.left + (c.minus ? ' - ' + c.minus : ''),
    source_ids: ['panel'],
    document: 'Legacy panel',
    line: null,
    timeline,
  };
}
function menus(id, list, label) {
  const select = $(id),
    old = select.value;
  select.replaceChildren(new Option(label, ''));
  for (const v of list) select.add(new Option(v, v));
  if (list.includes(old)) select.value = old;
}
function load(bytes, reset = false, saved = null, origins = null) {
  const r = verify(bytes);
  const input = JSON.parse(utf8.decode(bytes));
  let restored;
  if (saved) {
    if (saved.digest !== r.input_sha256 || !Array.isArray(saved.entries) || saved.entries.length > 128)
      throw Error('Session does not match its panel');
    restored = new Map();
    for (const { id, note, done } of saved.entries) {
      if (
        !r.findings.some((f) => f.id === id) ||
        typeof note !== 'string' ||
        note.length > 600 ||
        typeof done !== 'boolean' ||
        restored.has(id)
      )
        throw Error('Invalid review entry');
      restored.set(id, { note, done });
    }
  }
  const nextCells = origins ?? saved?.cells ?? (reset ? (bytes === multi ? sampleCells : {}) : cellMap);
  if (r.version === 2) VbFiles.validateOrigins(input, nextCells);
  if (reset) {
    archive = null;
    originalCells = nextCells;
    $('scanInfo').hidden = true;
    original = bytes;
    current = 0;
    sort = '';
    tab = 'review';
    clearFilters();
  }
  cellMap = nextCells;
  active = bytes;
  report = r;
  p = input;
  if (!sessions.has(r.input_sha256) || restored) sessions.set(r.input_sha256, restored || new Map());
  sources = p.version === 2 ? p.sources : [{ id: 'panel', label: 'Legacy panel', releases: p.releases }];
  rows = r.findings.map(normalize);
  $('workspace').hidden = false;
  $('error').textContent = '';
  $('context').textContent = p.context;
  $('period').textContent = p.period;
  $('scenario').textContent = bytes === original ? 'Original panel' : 'Edited scenario';
  $('version').textContent = 'v' + r.engine;
  $('fingerprint').textContent = 'SHA-256 ' + r.input_sha256.slice(0, 12) + '…';
  $('fingerprint').title = r.input_sha256;
  const days = [
    ...new Set([...sources.flatMap((s) => s.releases.map((x) => x.date)), p.published, p.as_of]),
  ].sort();
  for (const k of ['published', 'as_of']) {
    $(k).replaceChildren(
      ...days.filter((d) => k === 'published' || d >= p.published).map((d) => new Option(date(d), d)),
    );
    $(k).value = p[k];
  }
  menus('document', [...new Set(rows.map((f) => f.document))], 'All documents');
  menus(
    'source',
    sources.map((s) => s.id),
    'All sources',
  );
  render();
}
function fail(e) {
  $('error').textContent = (report ? 'The last valid panel remains active. ' : '') + e.message;
  $('error').scrollIntoView({ block: 'nearest' });
}
function change(fn) {
  try {
    const t = structuredClone(p);
    fn(t);
    load(encoded(t));
  } catch (e) {
    fail(e);
  }
}
function clearFilters() {
  $('filter').value = 'all';
  $('source').value = '';
  $('document').value = '';
  $('search').value = '';
}
function render() {
  $('title').textContent = {
    review: 'Publication review',
    sources: 'Source history',
    lab: 'Formula lab',
    lineage: 'Revision lineage',
    monitor: 'Release monitor',
    bench: 'International benchmark',
  }[tab];
  all('[data-tab]').forEach((b) => {
    b.setAttribute('aria-current', b.dataset.tab === tab);
    $(b.dataset.tab).hidden = b.dataset.tab !== tab;
  });
  document.querySelector('.dates').hidden = tab === 'bench' || tab === 'monitor';
  document.querySelector('.subhead').hidden = tab === 'bench' || tab === 'monitor';
  if (tab === 'monitor') monitorView();
  else if (tab === 'lineage') lineageView();
  else if (tab === 'bench') benchView();
  else if (tab === 'review') register();
  else if (tab === 'sources') historyView();
  else lab();
}
function register() {
  const pending = rows.filter(predicates.open).length;
  const metrics = [
    ['all', 'Total claims', 'file', 'violet'],
    ['open', 'Needs review', 'flag', 'bad'],
    ['changed', 'Claims with flips', 'path', 'warn'],
    ['done', 'Reviewed', 'check', 'good'],
  ];
  $('summary').innerHTML = metrics
    .map(
      ([key, title, symbol, color]) =>
        `<button class="metric" data-show="${key}" aria-pressed="${$('filter').value === key}"><span class="symbol ${color}">${icon(symbol)}</span><span>${title}<b>${rows.filter(predicates[key]).length}</b></span></button>`,
    )
    .join('');
  const query = $('search').value.toLowerCase().trim(),
    doc = $('document').value,
    source = $('source').value;
  visible = rows.filter(
    (f) =>
      (!doc || doc === f.document) &&
      (!source || f.source_ids.includes(source)) &&
      predicates[$('filter').value](f) &&
      [f.subject, f.formula, f.id, f.document, ...f.source_ids].join(' ').toLowerCase().includes(query),
  );
  if (sort)
    visible.sort((a, b) => {
      if (sort === 'status') return direction * outcome(a)[1].localeCompare(outcome(b)[1]);
      if (sort === 'subject') return direction * a.subject.localeCompare(b.subject);
      const av = a[sort].value,
        bv = b[sort].value;
      return av === null || bv === null
        ? Number(av === null) - Number(bv === null)
        : direction * (Number(av) - Number(bv));
    });
  all('[data-sort]').forEach((b) => {
    b.textContent =
      b.textContent.replace(/ [↑↓]$/, '') + (b.dataset.sort === sort ? (direction > 0 ? ' ↑' : ' ↓') : '');
  });
  if (visible.length && !visible.some((f) => f.index === current)) current = visible[0].index;
  $('total').textContent = visible.length + ' / ' + rows.length;
  $('list').innerHTML =
    visible
      .map(
        (f) => `<button class="regrow item" data-index="${f.index}" aria-current="${current === f.index}">
 <span>${esc(f.subject)} <span class="muted">${ops[f.op]} ${fmt(f.threshold, f.unit)}</span>
 <small>${done(f) ? '<span class="good">✓ Reviewed </span>' : ''}${esc(f.document)}${f.line ? ' · L' + f.line : ''} · ${f.source_ids.join(' + ').toUpperCase()}</small></span>
 <span class="num">${fmt(f.before.value, f.unit)}</span><span class="num ${f.after.status}">${fmt(f.after.value, f.unit)}</span><span>${chip(f)}</span></button>`,
      )
      .join('') ||
    '<div class="empty">No matching claims. <button class="plain" id="showall">Show all</button></div>';
  $('progress').textContent =
    report.review_count - pending + ' of ' + report.review_count + ' flagged claims reviewed';
  $('bar').style.width = (report.review_count ? 100 * (1 - pending / report.review_count) : 100) + '%';
  $('next').disabled = !pending;
  $('detail').innerHTML = visible.length
    ? inspector(rows[current])
    : '<div class="empty">Select a claim to see its evidence.</div>';
}
function plot(f) {
  const data = f.timeline;
  if (
    data.length > 12 ||
    !data.some((e) => e.value !== null) ||
    [f.threshold, ...data.map((x) => x.value ?? '')].some((n) => n.length > 8)
  )
    return '<p class="muted">See exact values in the release trace.</p>';
  const values = data.filter((e) => e.value !== null).map((v) => Number(v.value));
  const hi = Math.max(...values, +f.threshold),
    lo = Math.min(...values, +f.threshold);
  const x = (i) => (data.length === 1 ? 210 : 30 + (i * 348) / (data.length - 1)),
    y = (v) => (hi === lo ? 79 : 126 - 96 * ((+v - lo) / (hi - lo)));
  const threshold = y(f.threshold);
  let svg = `<svg class="plot" viewBox="0 0 436 168" role="img" aria-label="Values at successive releases. Read the release trace for exact figures."><defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="var(--violet)" stop-opacity=".26"/><stop offset="1" stop-color="var(--violet)" stop-opacity="0"/></linearGradient></defs>`;
  for (const yy of [30, 62, 94, 126]) svg += `<path d="M12 ${yy}H402" stroke="var(--line)"/>`;
  let path = '';
  const dots = [];
  data.forEach((t, i) => {
    const xx = x(i),
      yy = y(t.value);
    if (data.length <= 6 || i % 2 === 0 || i === data.length - 1)
      svg += `<text x="${xx}" y="157" fill="var(--muted)" text-anchor="middle">${data.length > 6 ? '#' + (i + 1) : date(t.date, true)}</text>`;
    if (t.value === null) return;
    if (i && data[i - 1].value !== null) {
      const prevY = y(data[i - 1].value);
      path += `M${x(i - 1)} ${prevY}L${xx} ${yy}`;
      svg += `<path d="M${x(i - 1)} 138V${prevY}L${xx} ${yy}V138Z" fill="url(#shade)"/>`;
    }
    const color = t.status === 'supported' ? 'var(--mint)' : 'var(--red)';
    dots.push(
      `<g><title>${date(t.date)} · ${fmt(t.value, f.unit)} · ${nice(t.status)}</title><circle cx="${xx}" cy="${yy}" r="5" fill="${color}" stroke="var(--panel)" stroke-width="2"/>${data.length <= 6 ? `<text x="${xx}" y="${yy - 12}" text-anchor="middle" fill="var(--text)">${t.value}</text>` : ''}</g>`,
    );
  });
  return (
    svg +
    `<path d="M10 ${threshold}H402" stroke="var(--amber)" stroke-dasharray="4 4"/><text x="433" y="${threshold + 4}" text-anchor="end" fill="var(--amber)">${f.threshold}</text><path d="${path}" stroke="var(--violet)" fill="none" stroke-width="2.3"/>${dots.join('')}</svg>`
  );
}

function trace(f) {
  return `<details id="trace"><summary>Release trace · ${f.timeline.length} points</summary>${f.timeline
    .map((t) => {
      const releases = Object.entries(t.vintages)
        .map(([k, v]) => {
          const meta = sources.find((s) => s.id === k).releases.find((r) => r.date === v);
          return `<div class="muted">${k.toUpperCase()} · ${date(v)} · ${esc(meta?.label ?? 'No vintage')}</div>`;
        })
        .join('');
      return `<div class="trace"><div class="row between"><b>${date(t.date)}</b><span class="${t.status}">${nice(t.status)}</span></div>
 <code>${Object.entries(t.inputs)
   .map(([k, v]) => (t.changed_inputs.includes(k) ? 'Δ ' : '') + k + ' = ' + (v ?? 'missing'))
   .join(' · ')}</code>
 <div>${t.reason ? nice(t.reason) : 'Result ' + fmt(t.value, f.unit) + (t.exact ? ' · Exact ' + t.exact : '')}</div>${releases}</div>`;
    })
    .join('')}</details>`;
}
function insight(f) {
  if (gap(f))
    return (
      'Evidence gap on ' +
      date(f.timeline.find((t) => t.reason)?.date) +
      '. Inspect the trace before making a decision.'
    );
  const changes = f.timeline.filter((t, i) => i && t.status !== f.timeline[i - 1].status);
  if (!changes.length)
    return f.before.status === 'contradicted'
      ? 'The publication data already contradicted this claim.'
      : f.impact === 'value_changed'
        ? 'The value changed. Every observed release still supports the claim.'
        : 'The conclusion held throughout the selected releases.';
  const last = changes.at(-1);
  return `${changes.length} status change${changes.length > 1 ? 's' : ''}. ${last.status === 'supported' ? 'Support returned' : 'Support was lost'} on ${date(last.date)} after the ${last.events.join(' + ').toUpperCase()} release.`;
}
function evidence(f) {
  const card = (name, v) =>
    `<div><small>${name}</small><strong>${fmt(v.value, f.unit)}</strong><small class="${v.status}">${nice(v.status)}</small></div>`;
  return `<div class="stats">${card('Published', f.before)}${card('Revised', f.after)}<div><small>Net change</small><strong>${Number(f.delta) > 0 ? '+' : ''}${fmt(f.delta, f.delta_unit)}</strong><small>${f.flips} status change${f.flips === 1 ? '' : 's'}</small></div></div>
 ${plot(f)}<div class="notice">${insight(f)}</div>${trace(f)}`;
}
function inspector(f) {
  return `<div class="row between"><span class="kicker">Claim inspector</span>${chip(f)}</div>
 <h2>${esc(f.subject)} was ${words[f.op]} ${fmt(f.threshold, f.unit)}.</h2>
 <span class="muted">${esc(f.document)}${f.line ? ' · Line ' + f.line : ''} · ${f.source_ids.join(' + ').toUpperCase()}</span>
 <div class="row between formula"><code>${esc(f.formula)} ${ops[f.op]} ${fmt(f.threshold, f.unit)}</code><button id="edit" class="plain">Edit formula</button></div>
 ${evidence(f)}
 <div class="divider reviewbox"><label for="note">Editorial note</label>
 <textarea id="note" rows="2" maxlength="600" placeholder="Record a decision or follow-up…">${esc(notes().get(f.id)?.note ?? '')}</textarea>
 <div class="row between"><small>In memory · export to keep</small><button id="mark" class="solid">${icon('check')}${done(f) ? 'Reopen claim' : 'Mark reviewed'}</button></div></div>`;
}
function releaseEditor(s, i) {
  const fields = p.series.filter((v) => v.source === s.id || p.version === 1);
  return `<details class="newRelease"><summary>Add a release</summary><form data-release="${i}">
 <p class="muted">Enter a complete snapshot. Blank cells count as missing. This edits your local scenario.</p>
 <label>Release date<input required name="date" type="date" min="${p.published}"></label>
 <label>Edition name<input required name="label" maxlength="120" placeholder="Revised estimate"></label>
 <label>Source locator<input required name="locator" maxlength="512" placeholder="URL or local reference"></label>
 ${fields.map((v) => `<label>${esc(v.label)} · ${v.unit}<input inputmode="decimal" name="obs-${v.id}" maxlength="29" placeholder="Missing"></label>`).join('')}
 <button class="solid">Add and compare</button></form></details>`;
}
function historyView() {
  $('sources').innerHTML = sources
    .map((s, i) => {
      const linked = rows.filter((f) => f.source_ids.includes(s.id));
      const releases = s.releases.filter((r) => r.date <= p.as_of);
      return `<section class="card pad"><div class="row between"><span class="kicker violet">${s.id.toUpperCase()}</span><button class="plain" data-source="${i}">${linked.length} linked claims →</button></div><h2>${esc(s.label)}</h2>
 <p class="muted">${releases.length} releases through ${date(p.as_of)}</p>${releaseEditor(s, i)}${releases
   .slice()
   .reverse()
   .map((r) => {
     const affected = linked.filter((f) =>
       f.timeline.some(
         (x, j) =>
           j > 0 && x.date === r.date && x.events.includes(s.id) && x.status !== f.timeline[j - 1].status,
       ),
     );
     return `<div class="trace"><div class="row between"><strong>${date(r.date)} · ${esc(r.label)}</strong><button class="plain" data-date="${r.date}">Compare here →</button></div>
 <code>${r.observations.map((o) => o.id + ' ' + fmt(o.value, p.series.find((b) => b.id === o.id).unit)).join(' · ') || 'Empty release'}</code>
 ${affected.length ? '<span class="warn">Status changed on this date</span> ' + affected.map((f) => `<button class="plain" data-jump="${f.index}">${f.id} →</button>`).join(' ') : ''}
 <small>${esc(r.source)}</small></div>`;
   })
   .join('')}</section>`;
    })
    .join('');
  if (p.version === 2)
    $('sources').insertAdjacentHTML(
      'afterbegin',
      '<details class="pad card newRelease" id="importBox" style="grid-column:1/-1;margin-top:0"><summary>Import an independent source</summary>' +
        '<form id="importForm"><p class="muted">Choose a v1 panel for the same period. Only its series and release snapshots will be added. Check the population, frequency and units before using the series in Formula lab.</p>' +
        '<label>Source ID<input required id="prefix" pattern="[a-z][a-z0-9_]{0,23}" placeholder="e.g. survey"></label>' +
        '<label>Source name<input required id="importLabel" maxlength="120"></label>' +
        '<label>v1 panel<input required id="importFile" type="file" accept=".json"></label><button class="solid">Import series</button></form></details>',
    );
}
async function importSource() {
  const prev = active,
    prefix = $('prefix').value,
    label = $('importLabel').value.trim(),
    file = $('importFile').files[0];
  try {
    if (file.size > 1048576) throw Error('Panel exceeds 1 MiB');
    const bytes = new Uint8Array(await file.arrayBuffer());
    verify(bytes);
    if (active !== prev) throw Error('Active panel changed during import');
    const donor = JSON.parse(utf8.decode(bytes));
    if (donor.version !== 1 || donor.period !== p.period)
      throw Error('Choose a v1 panel with the same reference period');
    const rename = (id) => prefix + '.' + id.replaceAll('-', '_');
    const t = structuredClone(p);
    for (const r of donor.releases) for (const cell of r.observations) cell.id = rename(cell.id);
    t.sources.push({ id: prefix, label, releases: donor.releases });
    for (const series of donor.series) t.series.push({ ...series, id: rename(series.id), source: prefix });
    load(encoded(t));
  } catch (err) {
    fail(err);
  }
}
$('sources').onsubmit = (e) => {
  e.preventDefault();
  if (e.target.id === 'importForm') return importSource();
  const form = e.target,
    idx = Number(form.dataset.release),
    fields = new FormData(form);
  const read = (k) => String(fields.get(k) || '').trim();
  const observations = p.series.map((s) => ({ id: s.id, value: read('obs-' + s.id) })).filter((o) => o.value);
  const entry = { date: read('date'), source: read('locator'), label: read('label'), observations };
  const t = structuredClone(p),
    src = t.version === 1 ? t : t.sources[idx];
  if (src.releases.some((r) => r.date === entry.date))
    return fail(Error('That source already has a release for this day.'));
  src.releases.push(entry);
  src.releases.sort((a, b) => a.date.localeCompare(b.date));
  t.as_of = entry.date;
  try {
    const bytes = encoded(t);
    verify(bytes);
    tab = 'review';
    clearFilters();
    load(bytes);
    $('source').value = sources[idx].id;
    register();
    window.scrollTo(0, 0);
  } catch (err) {
    fail(err);
  }
};
function lab() {
  const f = rows[current],
    v2 = p.version === 2;
  const options = (o, key) =>
    Object.entries(o)
      .map(([k, v]) => `<option value="${k}" ${k === key ? 'selected' : ''}>${esc(v)}</option>`)
      .join('');
  $('lab').innerHTML = `<form class="card pad" id="formulaForm">
 <h2>Test a scenario</h2>
 <label>Claim<select id="pick">${rows.map((r) => `<option value="${r.index}" ${r.index === current ? 'selected' : ''}>${esc(r.subject)}</option>`).join('')}</select></label>
 ${
   v2
     ? `<details id="newClaim"><summary>Save as an additional claim</summary>
 <p class="muted">Enter a unique ID to append the edited expression instead of changing the selected claim.</p>
 <div class="grid"><label>New claim ID<input id="newId" maxlength="80" placeholder="e.g. wage_gap"></label>
 <label>Document<input id="newDoc" maxlength="160" value="${esc(f.document)}"></label>
 <label>Line<input type="number" id="newLine" min="1" max="4294967295" value="${f.line + 1}"></label></div></details>`
     : ''
 }
 <label>Subject<input id="subject" maxlength="240" required value="${esc(f.subject)}" ${v2 ? '' : 'disabled'}></label>
 <label>Expression<textarea id="formula" maxlength="512" required rows="3" spellcheck="false" ${v2 ? '' : 'disabled'}>${esc(f.formula)}</textarea></label>
 ${v2 ? `<div class="row">${p.series.map((s) => `<button class="token" type="button" title="${esc(s.label)} · ${s.unit}" data-insert="${s.id}">${s.id}</button>`).join('')}</div>` : '<p>Legacy panels support comparator and threshold edits. Open a v2 panel for nested expressions.</p>'}
 <div class="grid"><label>Comparison<select id="op">${options(words, f.op)}</select></label>
 <label>Threshold<input id="threshold" required inputmode="decimal" maxlength="29" value="${f.threshold}"></label>
 <label>Result unit<select id="unit" ${v2 ? '' : 'disabled'}>${options(Object.fromEntries(Object.keys(units).map((k) => [k, k])), f.unit)}</select></label></div>
 <div class="row"><button class="solid" id="apply">Recalculate</button><button class="plain" type="button" id="back">Back to review →</button></div>
 <p class="muted">Changes create a scenario. Recheck the subject and line reference against your document. Review notes stay with each panel digest.</p>
 <details open><summary>Formula reference</summary>
 <p><code>+ − * / ( )</code> · Use a hyphen for subtraction. Numbers are scalars. Subtracting two percent rates returns pp.</p>
 <p><code>sum, mean, median, min, max, abs, neg</code> · Use matching units.</p>
 <p><code>ratio(a,b), share(a,b), pct_change(a,b)</code> · Ratio, percentage share, change from b to a.</p>
 <p><code>bps(a), pp(a), round(a,2)</code> · Convert point units or round ties to even.</p>
 ${
   v2
     ? '<p>Try an expression with the matching unit</p>' +
       ['bps(abs(gdp - productivity))', 'round(mean(sales, pce), 2)', 'ulc - pce']
         .filter((x) =>
           x
             .match(/[a-z_]+/g)
             .every((k) => ['bps', 'abs', 'round', 'mean'].includes(k) || p.series.some((s) => s.id === k)),
         )
         .map((s) => `<button type="button" class="token" data-example="${s}">${s}</button>`)
         .join(' ')
     : ''
 }</details></form>
 <section id="preview" class="card pad"><div class="row between"><span class="kicker">Last calculated result</span>${chip(f)}</div><h2 class="formula">${esc(f.formula)} ${ops[f.op]} ${fmt(f.threshold, f.unit)}</h2>${evidence(f)}
 <div class="divider"><h3>Series catalog</h3>${p.series.map((s) => `<p><code>${s.id}</code> · ${esc(s.label)} <small>${s.unit} · ${s.source?.toUpperCase() ?? 'PANEL'}</small></p>`).join('')}</div></section>`;
  $('pick').onchange = (e) => {
    current = +e.target.value;
    lab();
  };
  $('back').onclick = () => jump(current);
  $('formulaForm').onsubmit = (e) => {
    e.preventDefault();
    change((t) => {
      const c = structuredClone(t.claims[current]);
      c.op = $('op').value;
      c.threshold = $('threshold').value.trim();
      if (v2) {
        c.formula = $('formula').value.trim();
        c.unit = $('unit').value;
        c.subject = $('subject').value.trim();
      }
      if (v2 && $('newId').value.trim()) {
        c.id = $('newId').value.trim();
        c.document = $('newDoc').value.trim();
        c.line = Number($('newLine').value);
        t.claims.push(c);
        verify(encoded(t));
        current = t.claims.length - 1;
      } else t.claims[current] = c;
    });
  };
}
function jump(i) {
  current = i;
  tab = 'review';
  clearFilters();
  render();
  const el = document.querySelector('[data-index="' + current + '"]');
  if (el) el.scrollIntoView({ block: 'nearest' });
  if (innerWidth <= 910) $('detail').scrollIntoView({ block: 'start' });
}
function save(name, bytes, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  $('menu').close();
}
function csv() {
  const rows = [
    [
      'document',
      'line',
      'id',
      'subject',
      'formula',
      'operator',
      'threshold',
      'unit',
      'published',
      'as_of',
      'before',
      'after',
      'status',
      'impact',
      'flips',
      'requires_review',
      'reviewed',
      'sources',
    ],
  ];
  for (const f of visible)
    rows.push([
      f.document,
      f.line,
      f.id,
      f.subject,
      f.formula,
      f.op,
      f.threshold,
      f.unit,
      p.published,
      p.as_of,
      f.before.value,
      f.after.value,
      f.after.status,
      f.impact,
      f.flips,
      f.review,
      done(f),
      f.source_ids.join(' + '),
    ]);
  function quote(s) {
    let t = String(s ?? '');
    if (/^\s*[=+@-]/.test(t) && !/^-\d+(\.\d+)?$/.test(t)) t = "'" + t;
    return '"' + t.replaceAll('"', '""') + '"';
  }
  save(
    'veribind-register.csv',
    '\ufeff' + rows.map((r) => r.map(quote).join(',')).join('\r\n'),
    'text/csv;charset=utf-8',
  );
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.tab) {
    tab = d.tab;
    render();
  }
  if (d.show) {
    clearFilters();
    $('filter').value = d.show;
    register();
  }
  if (d.sort) {
    direction = sort === d.sort ? -direction : 1;
    sort = d.sort;
    register();
  }
  if (d.index !== undefined) {
    current = +d.index;
    register();
    document.querySelector('[aria-current=true].item')?.focus({ preventScroll: true });
    if (innerWidth <= 910) $('detail').scrollIntoView();
  }
  if (d.source !== undefined) {
    clearFilters();
    $('source').value = sources[+d.source].id;
    tab = 'review';
    render();
  }
  if (d.date) {
    tab = 'review';
    clearFilters();
    change((t) => {
      t.as_of = d.date;
      if (t.published > d.date) t.published = d.date;
    });
  }
  if (d.jump !== undefined) jump(+d.jump);
  if (d.insert) {
    const a = $('formula');
    a.setRangeText(d.insert, a.selectionStart, a.selectionEnd, 'end');
    a.focus();
  }
  if (d.example) {
    $('formula').value = d.example;
    $('unit').value = d.example.startsWith('bps') ? 'bps' : d.example.startsWith('round') ? 'percent' : 'pp';
  }
  switch (b.id) {
    case 'append':
      $('appendFiles').click();
      break;
    case 'selectData':
      $('file').click();
      break;
    case 'auditFiles':
      save('lineage.json', encoded(VbFiles.discover(report, cellMap)));
      break;
    case 'showall':
    case 'clear':
      clearFilters();
      register();
      break;
    case 'next': {
      const f = [...rows.slice(current + 1), ...rows.slice(0, current + 1)].find(predicates.open);
      if (f) jump(f.index);
      break;
    }
    case 'mark': {
      const f = rows[current];
      notes().set(f.id, { note: $('note').value, done: !done(f) });
      register();
      break;
    }
    case 'edit':
      tab = 'lab';
      render();
      break;
    case 'reset':
      load(original, true, null, originalCells);
      break;
    case 'demo':
      load(multi, true);
      break;
    case 'legacy':
      load(legacy, true);
      break;
    case 'open':
      $('file').click();
      break;
    case 'export':
      if (report) {
        $('auditFiles').disabled = report.version !== 2;
        $('csv').disabled = tab !== 'review';
        $('menu').showModal();
      }
      break;
    case 'close':
      $('menu').close();
      break;
    case 'csv':
      csv();
      break;
    case 'panel':
      save('panel.json', active);
      break;
    case 'download':
      save('report.json', encoded(report));
      break;
    case 'session':
      save(
        'review-session.json',
        encoded({
          veribind_session: 1,
          cells: cellMap,
          panel: utf8.decode(active),
          digest: report.input_sha256,
          entries: [...notes()].map(([id, v]) => ({ id, ...v })),
        }),
      );
      break;
  }
});
$('detail').oninput = (e) => {
  if (e.target.id === 'note') {
    const f = rows[current];
    notes().set(f.id, { note: e.target.value, done: done(f) });
  }
};
for (const k of ['document', 'source', 'filter']) $(k).onchange = register;
$('search').oninput = register;
$('published').onchange = () =>
  change((t) => {
    t.published = $('published').value;
    if (t.as_of < t.published) t.as_of = t.published;
  });
$('as_of').onchange = () =>
  change((t) => {
    t.as_of = $('as_of').value;
  });
$('file').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    if (e.target.files.length > 1 || !file.name.toLowerCase().endsWith('.json')) {
      await ingest([...e.target.files], false);
      return;
    }
    if (file.size > 16777216) throw Error('File exceeds 16 MiB');
    const buf = new Uint8Array(await file.arrayBuffer());
    const obj = JSON.parse(utf8.decode(buf));
    if (obj?.veribind_import === 1) {
      if (obj.monitor) {
        openArchive(obj);
        return;
      }
      const bytes = new TextEncoder().encode(obj.panel);
      if (verify(bytes).input_sha256 !== obj.digest) throw Error('Incorrect import digest');
      load(bytes, true, null, obj.cells);
      tab = 'lineage';
      render();
    } else if (obj?.veribind_session === 1 && typeof obj.panel === 'string')
      load(new TextEncoder().encode(obj.panel), true, obj);
    else load(buf, true);
  } catch (err) {
    fail(err);
  } finally {
    e.target.value = '';
  }
};
let pendingView;
window.vbNavigate = (query, local = null) => {
  if (!wasm) {
    pendingView = [query, local];
    return;
  }
  if (local) {
    try {
      load(new Uint8Array(local.bytes), true);
      current = Math.max(
        0,
        rows.findIndex((r) => r.id === local.id),
      );
      render();
      $('list').querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' });
    } catch (e) {
      fail(e);
    }
    return;
  }
  const opts = new URLSearchParams(query);
  if (opts.get('tab') === 'bench') {
    tab = 'bench';
    render();
    return;
  }
  const [key, id] = (opts.get('case') || '').split('/');
  const bytes = key === 'us' ? multi : Object.hasOwn(suite.panels, key) ? decode(suite.panels[key]) : null;
  if (!bytes) return;
  const input = JSON.parse(utf8.decode(bytes));
  const index = input.claims.findIndex((c) => c.id === id);
  if (index < 0) return;
  load(bytes, true);
  current = index;
  const threshold = opts.get('threshold');
  if (threshold && /^-?\d{1,6}(?:\.\d{1,4})?$/.test(threshold) && threshold !== input.claims[index].threshold)
    change((t) => {
      t.claims[index].threshold = threshold;
    });
  else render();
  $('list').querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' });
};
if (location.protocol === 'file:') $('brand').href = '#main';
if (location.href === 'about:srcdoc')
  $('brand').onclick = (e) => {
    e.preventDefault();
    parent.document.getElementById('overlay').close();
  };
WebAssembly.instantiate(decode('@@WASM@@'), {})
  .then(({ instance }) => {
    wasm = instance.exports;
    load(multi, true);
    window.vbNavigate(...(pendingView ?? [location.hash.slice(1)]));
    pendingView = undefined;
  })
  .catch(fail);
