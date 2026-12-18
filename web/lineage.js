'use strict';
const suite = JSON.parse(atob('@@SUITE@@')),
  sampleCells = JSON.parse(atob('@@CELLS@@'));
let cellMap = {},
  originalCells = {},
  reading = false;
async function ingest(files, append) {
  if (reading) throw Error('A scan is in progress');
  if (!files.length) return;
  if (
    files.length > 32 ||
    files.some((f) => f.size > 16777216) ||
    files.reduce((n, f) => n + f.size, 0) > 33554432
  )
    throw Error('Choose up to 32 files, 16 MiB each, 32 MiB total');
  const prev = active;
  reading = true;
  try {
    const entries = await Promise.all(
      files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })),
    );
    const result = await VbFiles.scan(
      entries,
      verify,
      append ? p : null,
      append ? cellMap : {},
      append ? prev : null,
    );
    if (prev !== active) throw Error('Active panel changed, scan again');
    load(result.bytes, !append, null, result.cells);
    tab = 'lineage';
    render();
    $('scanInfo').textContent =
      `${entries.length} files · ${result.imported.length} new releases · ${result.equivalent.length} equivalent snapshots · ${result.duplicates.length} duplicate files skipped. ${append ? 'Existing predicates retained.' : 'Generated equality checks use each series’ first observed value. Edit them in Formula lab.'}`;
    $('scanInfo').hidden = false;
  } finally {
    reading = false;
  }
}
document.getElementById('appendFiles').onchange = async (e) => {
  try {
    await ingest([...e.target.files], true);
  } catch (err) {
    fail(err);
  } finally {
    e.target.value = '';
  }
};
function origin(o) {
  if (!o) return '<p class="muted">No earlier release from this source.</p>';
  return `<div class="trace"><div class="row between"><span class="kicker">${o.source.toUpperCase()} · ${date(o.date)}</span><b class="num">${fmt(o.value, o.unit)}</b></div>
 <p>${esc(o.edition)}</p><small>${esc(o.locator)}</small>
 ${o.evidence ? `<code>${esc(o.evidence.file)} · ${esc(o.evidence.where)}</code><small>SHA-256 · ${esc(o.evidence.sha256)}</small>` : '<small> · Panel snapshot, no file coordinates</small>'}</div>`;
}
function lineageView() {
  const root = $('lineage');
  const intake = `<div class="card pad row between intake"><div><h2>Scan local snapshots</h2><small>CSV · XLSX · SQLite · Parquet &nbsp; / &nbsp; period, source, date, series, unit, value</small></div>
 <div class="row"><button id="selectData">Open files</button><button id="append" class="solid" ${p.version !== 2 ? 'disabled' : ''}>Add to panel</button></div></div>`;
  if (p.version !== 2) {
    root.innerHTML = intake + '<p>Use a v2 panel or open a set of snapshots to trace revisions.</p>';
    return;
  }
  const g = VbFiles.discover(report, cellMap);
  const docs = new Set(g.edges.map((e) => e.document));
  const impacted = new Set(g.changes.flatMap((c) => c.findings.map((x) => x.claim)));
  const label = (k) => p.series.find((s) => s.id === k).label;
  const list = g.changes;
  root.innerHTML =
    intake +
    `<div class="layout"><section class="card"><div class="pad">
 <div class="row between"><h2>Revision log</h2><span class="kicker">${list.length} events · ${impacted.size} affected claims</span></div>
 <div class="row pickers"><select id="lineSeries" aria-label="Series filter"><option value="">All series</option>${p.series.map((s) => `<option value="${s.id}">${s.id}</option>`).join('')}</select>
 <select id="lineType" aria-label="Change type"><option value="">All changes</option>${['revised', 'withdrawn', 'introduced', 'restored', 'flip'].map((k) => `<option value="${k}">${k === 'flip' ? 'Conclusion changed' : nice(k)}</option>`).join('')}</select></div></div>
 <div id="eventList"></div></section><section class="card pad" id="origin"></section></div>
 <section class="card pad divider"><div class="row between"><h2>Series dependencies</h2><small>${g.edges.length} links · ${docs.size} documents · ${g.counts.unchanged} unchanged observations</small></div>
 ${p.series
   .map(
     (s) =>
       `<div class="row trace"><b>${s.source.toUpperCase()} / ${s.id}</b><span class="muted">${esc(s.label)}</span> → ${
         g.edges
           .filter((e) => e.series === s.id)
           .map(
             (e) =>
               `<button class="plain" data-jump="${rows.findIndex((r) => r.id === e.claim)}">${e.claim}</button>`,
           )
           .join(' ') || 'Unused'
       }</div>`,
   )
   .join('')}</section>`;
  function show(index) {
    const item = list[index];
    all('[data-event]').forEach((b) => b.setAttribute('aria-current', Number(b.dataset.event) === index));
    if (!item) {
      $('origin').innerHTML =
        '<h2>Source observations</h2>' +
        Object.values(g.origins)
          .filter((o) => !$('lineSeries').value || o.series === $('lineSeries').value)
          .slice(0, 12)
          .map(origin)
          .join('');
      return;
    }
    $('origin').innerHTML =
      `<div class="row between"><span class="kicker">Source to publication</span><span class="chip violet">${nice(item.category)}</span></div>
 <h2 class="divider">${esc(label(item.series))}</h2>${origin(g.origins[item.previous])}${origin(g.origins[item.id])}
 <h3 class="divider">${item.findings.length} linked decisions</h3>
 ${
   item.findings
     .map((a) => {
       const f = rows.find((f) => f.id === a.claim);
       return `<article class="trace"><div class="row between"><button class="plain" data-jump="${f.index}">${esc(f.document)} · L${f.line} →</button><span class="chip ${a.impact === 'conclusion_changed' ? 'bad' : 'violet'}">${nice(a.impact)}</span></div>
 <p>${esc(f.subject)}</p><code>${esc(f.formula)} ${ops[f.op]} ${fmt(f.threshold, f.unit)}</code>
 <p class="num">${fmt(a.from, f.unit)} → ${fmt(a.to, f.unit)}</p><span class="muted">${nice(a.before)} → ${nice(a.after)}</span>${a.joint ? `<p class="warn">Joint update · ${a.inputs.join(', ')}</p>` : ''}</article>`;
     })
     .join('') ||
   `<p class="muted">${item.in_window ? 'No predicate reads this series.' : 'This release predates or coincides with publication.'}</p>`
 }`;
  }
  function draw() {
    const filtered = list.filter(
      (c) =>
        (!$('lineSeries').value || c.series === $('lineSeries').value) &&
        (!$('lineType').value ||
          c.category === $('lineType').value ||
          ($('lineType').value === 'flip' && c.findings.some((a) => a.impact === 'conclusion_changed'))),
    );
    $('eventList').innerHTML =
      filtered
        .map(
          (c) => `<button class="item event" data-event="${list.indexOf(c)}">
 <span><b>${c.source.toUpperCase()} / ${c.series}</b><small>${date(c.date)} · ${nice(c.category)}</small></span>
 <span class="num">${fmt(c.before, c.unit)} → ${fmt(c.after, c.unit)}</span>
 <span class="chip ${c.findings.some((a) => a.impact === 'conclusion_changed') ? 'bad' : 'violet'}">${c.in_window ? c.findings.length + ' linked' : 'Pre-publication'}</span></button>`,
        )
        .join('') || '<div class="empty">No changes match this selection.</div>';
    show(list.indexOf(filtered[0]));
  }
  $('lineSeries').onchange = draw;
  $('lineType').onchange = draw;
  $('eventList').onclick = (e) => {
    const b = e.target.closest('[data-event]');
    if (b) {
      show(+b.dataset.event);
      if (innerWidth < 910) $('origin').scrollIntoView();
    }
  };
  draw();
}
function benchView() {
  const panels = {
    us: multi,
    ...Object.fromEntries(Object.entries(suite.panels).map(([key, b]) => [key, decode(b)])),
  };
  const predictions = ['id,before,after,initial,final,impact,flips'];
  const labels = { us: 'United States', eu: 'Euro area & EU', uk: 'United Kingdom', ca: 'Canada' };
  const findings = [];
  const cards = Object.entries(panels)
    .map(([key, bytes]) => {
      const r = verify(bytes);
      const cases = suite.truth
        .filter((a) => a.id.startsWith(key + '/'))
        .map((a) => {
          const f = r.findings.find((f) => key + '/' + f.id === a.id);
          const ok =
            f &&
            f.before.status === a.initial &&
            f.after.status === a.final &&
            f.impact === a.impact &&
            String(f.flips) === a.flips &&
            (f.before.value ?? 'NA') === a.before &&
            (f.after.value ?? 'NA') === a.after;
          if (f)
            predictions.push(
              [
                a.id,
                f.before.value ?? 'NA',
                f.after.value ?? 'NA',
                f.before.status,
                f.after.status,
                f.impact,
                f.flips,
              ].join(','),
            );
          const record = { ...a, ok };
          findings.push(record);
          return record;
        });
      return `<section class="card pad"><div class="kicker">${r.sources.map((s) => s.id).join(' + ')} · ${r.period}</div><h2>${labels[key] ?? 'European economies'}</h2><p class="muted">${date(r.published, true)} → ${date(r.as_of, true)}</p><div class="row between"><strong class="${cases.every((c) => c.ok) ? 'good' : 'bad'}">${cases.filter((c) => c.ok).length} / ${cases.length}</strong><button class="plain" data-bench="${key}">Inspect panel →</button></div></section>`;
    })
    .join('');
  const extra = (a) => Number(a.flips) > 0 && a.impact !== 'conclusion_changed';
  const extraCount = findings.filter(extra).length;
  $('bench').innerHTML =
    `<div class="row between"><p>Revision-50.1 · ${findings.filter((a) => a.ok).length} of ${findings.length} cases matched all six expected fields.</p><div class="row"><button id="predictCSV" class="plain">Predictions CSV</button><button id="rerun">Run again</button></div></div>
 <div class="card pad row between"><div><div class="kicker">Reference paths · ${findings.reduce((n, f) => n + Number(f.flips), 0)} flips</div><h2>${extraCount} cases an endpoint comparison misses</h2><p class="muted">Support reversed between releases, yet the endpoints agree or lack evidence.</p></div><button id="showPaths">See these cases ↓</button></div>
 <div class="benchcards">${cards}</div>
 <div class="card pad"><div class="row between"><h2>Reference cases</h2><span class="muted">Fixed fixtures · Conformance only</span><select aria-label="Expected impact" id="impactFilter"><option value="">All impacts</option><option value="paths">Missed by endpoints (${extraCount})</option>${[...new Set(findings.map((f) => f.impact))].map((i) => `<option value="${i}">${nice(i)} (${findings.filter((f) => f.impact === i).length})</option>`).join('')}</select></div>
 <div class="matrix"><table><thead><tr><th>Case</th><th>Published</th><th>Revised</th><th>Support at each endpoint</th><th>Expected impact</th><th>Flips</th><th>Match</th></tr></thead><tbody>
 ${findings.map((a) => `<tr data-extra="${extra(a)}" data-impact="${a.impact}"><td><code>${a.id}</code></td><td>${a.before}</td><td>${a.after}</td><td>${nice(a.initial)} → ${nice(a.final)}</td><td>${nice(a.impact)}</td><td>${a.flips}</td><td class="${a.ok ? 'good' : 'bad'}">${a.ok ? 'Pass' : 'Fail'}</td></tr>`).join('')}</tbody></table></div></div>`;
  $('predictCSV').onclick = () => save('revision-50.1.csv', predictions.join('\n') + '\n', 'text/csv');
  $('impactFilter').onchange = ({ target }) =>
    all('#bench tr[data-impact]').forEach(
      (row) =>
        (row.hidden =
          target.value === 'paths'
            ? row.dataset.extra !== 'true'
            : !!target.value && target.value !== row.dataset.impact),
    );
  $('showPaths').onclick = () => {
    $('impactFilter').value = 'paths';
    $('impactFilter').dispatchEvent(new Event('change'));
    $('impactFilter').focus();
    $('impactFilter').scrollIntoView({ block: 'center' });
  };
  $('rerun').onclick = benchView;
  all('[data-bench]').forEach((b) => (b.onclick = () => load(panels[b.dataset.bench], true)));
}
