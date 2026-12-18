'use strict';
const $ = (id) => document.getElementById(id);
const all = (query) => [...document.querySelectorAll(query)];
const decode = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
const unpack = (str) => new TextDecoder().decode(decode(str));
const panels = JSON.parse(unpack('@@PANELS@@'));
const icons = {
  link: 'M9 15l6-6m-3-3 2-2a4.3 4.3 0 0 1 6 6l-4 4a4 4 0 0 1-5 1M12 18l-2 2a4.3 4.3 0 0 1-6-6l4-4a4 4 0 0 1 5-1',
  down: 'M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  reset: 'M4 5v6h6M4 11a8 8 0 1 1 2 7',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 4 3q-1 .3-1 2M12 17h.01',
  file: 'M5 3h10l4 4v14H5zM14 3v6h5M9 13h6M9 17h5',
  layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  wave: 'M2 12h5l3-9 4 18 3-9h5',
  swap: 'M3 7h17l-4-4M21 17H4l4 4',
};
const icon = (n) =>
  `<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="${icons[n]}"/></svg>`;
all('[data-i]').forEach((el) => (el.innerHTML = icon(el.dataset.i)));
const outcomes = {
  conclusion_changed: ['Conclusion changed', 'var(--blue)'],
  value_changed: ['Value changed', 'var(--kd-amber)'],
  unchanged: ['Unchanged', '#8090a7'],
  indeterminate: ['Indeterminate', '#519e9b'],
};
const units = { percent: '%', pp: ' pp', bps: ' bps' };
const words = { ge: 'at least', gt: 'above', le: 'at most', lt: 'below', eq: 'exactly' };
const geo = { us: 'US', uk: 'UK', ca: 'Canada', eu: 'Euro area & EU' };
const when = (d, year = false) =>
  new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: year ? 'numeric' : undefined,
    timeZone: 'UTC',
  });
const missed = (r) => r.flips > 0 && r.impact !== 'conclusion_changed';
const count = (n, s) => n + ' ' + s + (n === 1 ? '' : 's');
const original = 'us/sales_gap';
let w,
  allRows = [],
  filtered = [],
  selected,
  group = 'all',
  chosen = 1,
  scale = 10;
function verify(input) {
  const bytes = new TextEncoder().encode(JSON.stringify(input));
  return replay(bytes).findings;
}
function replay(bytes) {
  if (bytes.length > 1048576) throw Error('Panel exceeds 1 MiB');
  const ptr = w.vb_reserve(bytes.length);
  new Uint8Array(w.memory.buffer, ptr, bytes.length).set(bytes);
  const out = w.vb_run();
  const result = JSON.parse(new TextDecoder().decode(new Uint8Array(w.memory.buffer, out, w.vb_len())));
  if (result.error) throw Error(result.error);
  return result;
}
function select(f) {
  selected = f;
  if (!f) return;
  chosen = f.key === original ? 1 : f.timeline.length - 1;
  const t = Number(f.predicate.threshold);
  scale = f.predicate.unit === 'bps' ? 1 : String(t).split('.')[1]?.length === 2 ? 100 : 10;
  const vals = [t, ...f.timeline.filter((x) => x.value !== null).map((x) => Number(x.value))];
  $('slider').min = Math.floor(Math.min(...vals) * scale) - 3;
  $('slider').max = Math.ceil(Math.max(...vals) * scale) + 3;
  $('slider').value = Math.round(t * scale);
}
function scope() {
  const q = $('search').value.trim().toLowerCase();
  return allRows.filter(
    (f) =>
      (group === 'all' || group === f.group) &&
      (!$('period').value || $('period').value === f.period) &&
      f.text.includes(q),
  );
}
function render() {
  const rows = scope(),
    n = rows.length;
  all('[data-group]').forEach((el) => el.setAttribute('aria-pressed', el.dataset.group === group));
  const flips = rows.reduce((a, f) => a + f.flips, 0),
    paths = rows.filter((f) => f.flips > 0).length,
    extra = rows.filter(missed).length;
  const panels = new Set(rows.map((f) => f.panel)).size;
  $('stats').innerHTML = [
    ['file', 'Claims', n, count(panels, 'panel')],
    [
      'layers',
      'Conclusion changed',
      rows.filter((f) => f.impact === 'conclusion_changed').length,
      'At endpoints',
    ],
    ['wave', 'Support flips', flips, 'Across ' + count(paths, 'claim')],
    ['swap', 'Missed by endpoints', extra, 'With a reversal'],
  ]
    .map(([i, k, v, note]) => `<div><span>${icon(i)}${k}</span><b>${v}</b><small>${note}</small></div>`)
    .join('');
  $('results').hidden = !n;
  $('empty').hidden = !!n;
  const mode = $('impact').value;
  filtered = rows.filter(
    (f) => !mode || (mode === 'missed' ? missed(f) : mode === 'flip' ? f.flips > 0 : f.impact === mode),
  );
  if (!filtered.includes(selected)) select(filtered.find((f) => f.key === original) || filtered[0]);
  $('download').disabled = !filtered.length;
  $('count').textContent = filtered.length + ' / ' + n;
  $('extra').textContent = extra
    ? count(extra, 'claim') +
      ' with a reversal would be missed by comparing the first and last releases alone.'
    : 'Endpoint changes capture all claims with a reversal in this selection.';
  $('missed').disabled = !extra;
  $('missed').textContent = mode === 'missed' ? 'Show all outcomes' : 'Inspect missed claims →';
  let arc = 0,
    segments = '';
  $('legend').innerHTML = Object.entries(outcomes)
    .map(([k, [title, color]]) => {
      const v = rows.filter((f) => f.impact === k).length,
        pct = n ? (100 * v) / n : 0;
      if (v)
        segments += `<circle cx="60" cy="60" r="52" pathLength="100" fill="none" stroke="${color}" stroke-width="12" stroke-dasharray="${pct} ${100 - pct}" stroke-dashoffset="${-arc}"/>`;
      arc += pct;
      return `<button data-outcome="${k}" aria-pressed="${mode === k}" ${v ? '' : 'disabled'}><i style="--color:${color}"></i><span>${title}</span><b>${v}</b><small>${Math.round(pct)}%</small></button>`;
    })
    .join('');
  $('ring').innerHTML =
    `<svg aria-hidden="true" viewBox="0 0 120 120">${segments}</svg><b>${n}</b><span>Claims</span>`;
  $('list').innerHTML =
    filtered
      .map((f, i) => {
        const u = units[f.predicate.unit],
          fmt = (x) => (x.value === null ? '—' : x.value + u);
        return `<button class="columns" data-row="${i}" aria-current="${f === selected}"><span><strong>${f.predicate.subject}</strong><small><i class="dot" style="--color:${outcomes[f.impact][1]}"></i>${f.region} · ${f.period} · ${outcomes[f.impact][0]}</small></span><span>${fmt(f.before)}</span><span>${fmt(f.after)}</span><span>${f.flips}</span></button>`;
      })
      .join('') || '<button class="quiet" id="showAll">No matches · Show all outcomes</button>';
  $('list').scrollTop = 0;
  const cur = $('list').querySelector('[aria-current=true]');
  if (cur)
    $('list').scrollTop = Math.max(
      0,
      cur.getBoundingClientRect().top - $('list').getBoundingClientRect().top - 70,
    );
  $('path').hidden = $('evidence').hidden = !selected;
  if (selected) draw();
  $('results').classList.toggle('no-selection', !selected);
}
function draw() {
  if (!selected) return;
  const { panel, predicate: c, period, region } = selected;
  const t = String(Number($('slider').value) / scale),
    unit = units[c.unit],
    edited = t !== c.threshold;
  $('undo').disabled = !edited;
  const data = structuredClone(panels[panel]);
  data.claims.find((x) => x.id === c.id).threshold = t;
  const f = edited ? verify(data).find((x) => x.id === c.id) : selected;
  const steps = f.timeline,
    point = steps[chosen],
    ok = point.status === 'supported',
    missing = point.value === null;
  $('where').textContent = region + ' · ' + period;
  $('out').value = t + unit;
  $('statement').innerHTML =
    `${edited ? 'Scenario · ' : ''}${c.subject} was <strong>${words[c.op]} ${t}${unit}</strong>.`;
  $('outcome').className = missing ? '' : ok ? 'yes' : 'no';
  $('outcome').textContent = missing
    ? 'Insufficient evidence'
    : ok
      ? 'Supported'
      : c.op === 'ge' && Number(point.value) < Number(t)
        ? 'Below threshold'
        : 'Contradicted';
  $('stamp').textContent = when(point.date, true) + ' · ' + point.events.join(' + ').toUpperCase();
  const v = (id) =>
    Number(point.inputs[id]) < 0 ? '(' + point.inputs[id].replace('-', '−') + ')' : point.inputs[id];
  const math = c.formula
    .replace(/[a-z]+/g, (id) => (Object.hasOwn(point.inputs, id) ? v(id) : id))
    .replaceAll(' - ', ' − ');
  $('math').textContent = missing
    ? 'No value available'
    : (math === point.value ? '' : math + ' = ') + point.value + unit;
  $('explain').textContent = missing
    ? 'The selected release lacks an input. No earlier value is carried forward.'
    : (ok ? 'The claim holds' : 'The claim does not hold') +
      ' at this release. ' +
      count(f.flips, 'reversal') +
      ' across ' +
      count(steps.length, 'observation') +
      '.';
  $('operands').innerHTML = f.dependencies
    .map((id) => {
      const s = data.series.find((z) => z.id === id),
        source = data.sources.find((z) => z.id === s.source),
        release = source.releases.find((z) => z.date === point.vintages[s.source]);
      return `<div>${s.label}<b>${point.inputs[id] === null ? '—' : point.inputs[id] + units[s.unit]}</b>${release ? `<a target="_blank" rel="noopener" href="${release.source}">${source.id.toUpperCase()} · ${when(release.date, true)} <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.4" d="M2 10 10 2M3 2h7v7"/></svg></a>` : ''}</div>`;
    })
    .join('');
  $('binding').textContent = c.document + ' · L' + c.line;
  const width = Math.max(240, $('plot').clientWidth),
    start = width < 420 ? 38 : 54,
    dx = (width - start) / steps.length;
  const values = steps
    .filter((s) => s.value !== null)
    .map((x) => Number(x.value))
    .concat(+t);
  const lo = Math.min(...values),
    hi = Math.max(...values),
    step = Math.max(1 / scale, (hi - lo) / 3);
  const order = 10 ** Math.floor(Math.log10(step));
  const tick = [1, 2, 2.5, 5, 10].map((n) => n * order).find((n) => n >= step - 1e-8);
  const floor = Math.floor((lo + 1e-9) / tick) * tick,
    ceil = Math.max(floor + 3 * tick, Math.ceil((hi - 1e-9) / tick) * tick);
  const x = (i) => start + (i + 0.5) * dx,
    y = (v) => 24 + (101 * (ceil - v)) / (ceil - floor);
  let svg = `<svg viewBox="0 0 ${width} 146" role="img" aria-label="Values by release ${steps.map((s) => s.value ?? 'missing').join(', ')}. Threshold ${t}${unit}">`;
  for (let i = 0; i <= Math.round((ceil - floor) / tick); i++) {
    const a = floor + i * tick;
    svg += `<path d="M${start} ${y(a)}H${width}" stroke="var(--kd-line2)"/><text text-anchor="end" x="${start - 8}" y="${y(a) + 4}">${+a.toFixed(3)}</text>`;
  }
  svg += `<path d="M${start} ${y(t)}H${width}" stroke="var(--kd-amber)" stroke-width="1.6" stroke-dasharray="5 4"/>`;
  steps.forEach((s, i) => {
    if (i && s.value !== null && steps[i - 1].value !== null)
      svg += `<path d="M${x(i - 1)} ${y(steps[i - 1].value)} L${x(i)} ${y(s.value)}" stroke="var(--blue)" stroke-width="2.7"/>`;
  });
  steps.forEach((s, i) => {
    const h = s.value === null ? 75 : y(s.value),
      color = s.status === 'supported' ? 'var(--kd-ok)' : 'var(--kd-bad)';
    svg += `<g data-index="${i}"><rect x="${x(i) - dx / 2}" y="0" width="${dx}" height="146" rx="6" fill="${chosen === i ? 'var(--kd-sel)' : 'transparent'}"/><text class="val" x="${x(i)}" y="${h - 13}" text-anchor="middle">${s.value ?? 'NA'}</text>${s.value === null ? '' : `<circle cx="${x(i)}" cy="${h}" r="${chosen === i ? 6 : 5}" stroke="var(--surface)" stroke-width="2" fill="${color}"/>`}</g>`;
  });
  $('plot').innerHTML = svg + '</svg>';
  const focus = document.activeElement?.dataset?.index;
  $('editions').innerHTML = steps
    .map(
      (s, i) =>
        `<button data-index="${i}" aria-label="${when(s.date, true)} · ${s.value ?? 'Missing'}" aria-pressed="${chosen === i}">${when(s.date)}</button>`,
    )
    .join('');
  if (focus !== undefined) $('editions').children[chosen]?.focus({ preventScroll: true });
}
function filter(mode) {
  $('impact').value = mode;
  render();
}
function reset() {
  group = 'all';
  $('search').value = $('period').value = '';
  selected = null;
  filter('');
}
function state() {
  const params = new URLSearchParams({
    group,
    period: $('period').value,
    impact: $('impact').value,
    q: $('search').value,
  });
  if (selected) {
    params.set('case', selected.key);
    params.set('step', chosen);
    params.set('threshold', $('slider').value);
  }
  return params;
}
function restore() {
  const p = new URLSearchParams(location.hash.slice(1));
  group = all('[data-group]').some((b) => b.dataset.group === p.get('group')) ? p.get('group') : 'all';
  for (const key of ['period', 'impact'])
    $(key).value = [...$(key).options].some((o) => o.value === p.get(key)) ? p.get(key) : '';
  $('search').value = (p.get('q') ?? '').slice(0, 90);
  select(allRows.find((f) => f.key === p.get('case')));
  if (selected && /^\d+$/.test(p.get('step')) && +p.get('step') < selected.timeline.length)
    chosen = +p.get('step');
  if (selected && /^-?\d{1,7}$/.test(p.get('threshold'))) $('slider').value = p.get('threshold');
  render();
}
function save() {
  const cols = [
    'case',
    'quarter',
    'claim',
    'formula',
    'threshold',
    'unit',
    'initial',
    'latest',
    'impact',
    'flips',
  ];
  const records = filtered.map((f) => [
    f.key,
    f.period,
    f.predicate.subject,
    f.predicate.formula,
    f.predicate.threshold,
    f.predicate.unit,
    f.before.value ?? 'NA',
    f.after.value ?? 'NA',
    f.impact,
    f.flips,
  ]);
  const content =
    [cols, ...records]
      .map((line) => line.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(','))
      .join('\r\n') + '\r\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  a.download = 'veribind-claims.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
const offline = location.protocol === 'file:';
if (offline || document.body.hasAttribute('data-static')) {
  $('desk').href = 'http://127.0.0.1:8080/team';
  $('api').href = URL.createObjectURL(new Blob([decode('@@API@@')], { type: 'application/json' }));
  $('api').download = 'team-openapi.json';
}
const studio = $('studio');
function launch(b, local = null) {
  const query = new URLSearchParams();
  if (b.dataset.view) query.set('tab', b.dataset.view);
  else if (b.closest('#evidence') && selected) {
    query.set('case', selected.key);
    query.set('threshold', String(+$('slider').value / scale));
  }
  $('overlay').showModal();
  if (!studio.srcdoc) {
    studio.onload = () => studio.contentWindow.vbNavigate?.(query.toString(), local);
    studio.srcdoc = unpack('@@STUDIO@@');
  } else studio.contentWindow.vbNavigate?.(query.toString(), local);
}
$('back').onclick = () => $('overlay').close();
$('guideLink').onclick = $('about').onclick = () => $('guide').showModal();
$('teamLink').onclick = () => $('teamGuide').showModal();
all('.close').forEach((b) => (b.onclick = () => b.closest('dialog').close()));
for (const [i, txt] of [
  'Check marked numbers against their sources.',
  'Look up the rule known on a specific date.',
  'Compare indicator values across statistical editions.',
  'Replay decisions when rules or inputs change.',
].entries()) {
  const project = ['claimtrace', 'asof', 'gird', 'chronorule'][i];
  const a = document
    .querySelector('.kd-family a[href="https://' + project + '.korayoner.dev/"]')
    .cloneNode(true);
  a.querySelector('svg').remove();
  a.querySelector('span').textContent = txt;
  $('related').append(a);
}
$('copyView').onclick = async () => {
  const url = location.href.split('#')[0] + '#' + state();
  if (!offline)
    try {
      await navigator.clipboard.writeText(url);
      $('copyView').textContent = 'Copied';
      setTimeout(() => ($('copyView').innerHTML = icon('link') + 'Copy view'), 1500);
      return;
    } catch {}
  $('linkNote').textContent = offline
    ? 'This address opens the same local file on this device.'
    : 'Copy this address to restore the filters and selection.';
  $('linkValue').value = url;
  $('linkbox').showModal();
  $('linkValue').select();
};
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('commands').textContent);
    $('copy').textContent = 'Copied';
  } catch {
    window.getSelection().selectAllChildren($('commands'));
    $('copy').textContent = 'Selected';
  }
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('button,[data-index]');
  if (!b) return;
  const d = b.dataset;
  if (d.group) {
    group = d.group;
    filter('');
  }
  if (d.outcome) filter($('impact').value === d.outcome ? '' : d.outcome);
  if (d.index !== undefined) {
    chosen = +d.index;
    draw();
  }
  if (d.row !== undefined) {
    select(filtered[+d.row]);
    all('[data-row]').forEach((el) => el.setAttribute('aria-current', el === b));
    draw();
    if ($('path').getBoundingClientRect().top < 0) $('path').scrollIntoView({ block: 'start' });
  }
  if (b.id === 'showAll') filter('');
  if (b.classList.contains('launch')) launch(b);
});
$('reset').onclick = $('clear').onclick = reset;
$('missed').onclick = () => filter($('impact').value === 'missed' ? '' : 'missed');
$('download').onclick = save;
$('slider').oninput = draw;
$('undo').onclick = () => {
  $('slider').value = Math.round(+selected.predicate.threshold * scale);
  draw();
};
$('search').oninput = $('period').onchange = () => filter('');
$('impact').onchange = render;
new ResizeObserver(() => {
  if (selected && $('plot').clientWidth) draw();
}).observe($('plot'));
WebAssembly.instantiate(decode('@@WASM@@'), {})
  .then(({ instance }) => {
    w = instance.exports;
    $('compareStart').disabled = $('scanStart').disabled = $('reviewStart').disabled = false;
    for (const [panel, input] of Object.entries(panels)) {
      for (const f of verify(input)) {
        const region = geo[panel] || 'European economies',
          period = input.period;
        allRows.push({
          ...f,
          region,
          period,
          panel,
          group: panel === 'eu' || panel.startsWith('q') ? 'estat' : panel,
          key: panel + '/' + f.id,
          text: [
            region,
            period,
            input.context,
            f.predicate.subject,
            f.id,
            f.predicate.formula,
            ...f.source_ids,
          ]
            .join(' ')
            .toLowerCase(),
        });
      }
    }
    for (const d of new Set(allRows.map((r) => r.period)))
      $('period').add(new Option(d.replace('-', ' '), d));
    restore();
    addEventListener('hashchange', () => {
      if (location.hash.includes('=')) restore();
    });
  })
  .catch((err) => {
    $('error').hidden = false;
    $('error').textContent = 'Could not load the local examples. ' + err.message;
  });
