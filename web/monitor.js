// Receipt data is exported by the local monitor. Studio never contacts a provider.
let archive = null;
const archives = {
  demo: '@@DEMO4@@',
  capture: '@@CAPTURE4@@',
};
const alertColors = {
  support_lost: 'bad',
  support_gained: 'good',
  evidence_gap: 'warn',
  evidence_available: 'good',
  value_changed: 'violet',
  offset: 'muted',
};
function openArchive(obj) {
  const m = obj.monitor,
    bytes = new TextEncoder().encode(obj.panel);
  const r = verify(bytes);
  if (
    r.version !== 2 ||
    obj.digest !== r.input_sha256 ||
    m?.version !== 1 ||
    m.digest !== obj.digest ||
    !['demo', 'capture', 'vintage'].includes(m.mode) ||
    !Array.isArray(m.runs) ||
    !m.runs.length ||
    m.runs.length > 30 ||
    !Array.isArray(m.alerts) ||
    m.alerts.length > 3840
  )
    throw Error('Invalid monitor export');
  const textOk = (x) => typeof x === 'string' && x.length < 1024;
  const numOk = (x) => x === null || (textOk(x) && /^-?\d+(\.\d+)?$/.test(x));
  for (const run of m.runs) {
    if (
      !Number.isSafeInteger(run.seq) ||
      !['revised', 'unchanged', 'failed'].includes(run.status) ||
      !textOk(run.finished) ||
      !textOk(run.day) ||
      !Array.isArray(run.changes) ||
      !Array.isArray(run.alerts) ||
      !run.observations ||
      typeof run.observations !== 'object'
    )
      throw Error('Invalid collection record');
    for (const [id, v] of Object.entries(run.observations)) {
      if (
        !r.series.some((s) => s.id === id) ||
        ![v.provider, v.where, v.flag, v.reported, v.value, v.sha256].every(textOk)
      )
        throw Error('Invalid observation');
    }
  }
  for (const a of m.alerts) {
    if (
      !r.findings.some((f) => f.id === a.claim) ||
      !m.runs.some((run) => run.seq + '/' + a.claim === a.id && run.day === a.day) ||
      !Object.hasOwn(alertColors, a.kind) ||
      ![a.kind, a.prior, a.status, a.id].every(textOk) ||
      !numOk(a.before) ||
      !numOk(a.after) ||
      !Array.isArray(a.inputs) ||
      !a.inputs.every(textOk)
    )
      throw Error('Invalid alert');
  }
  load(bytes, true, null, obj.cells);
  archive = obj;
  tab = 'monitor';
  render();
}
function openSample(name) {
  openArchive(JSON.parse(utf8.decode(decode(archives[name]))));
}
function monitorView() {
  const root = $('monitor');
  const toolbar = `<div class="row"><button id="demoMonitor">Replay example</button><button id="realMonitor">Eurostat capture</button><button class="solid" id="openMonitor">Open export</button></div>`;
  function bind() {
    $('demoMonitor').onclick = () => openSample('demo');
    $('realMonitor').onclick = () => openSample('capture');
    $('openMonitor').onclick = () => $('file').click();
  }
  if (!archive || archive.digest !== report.input_sha256) {
    root.innerHTML = `<div class="card pad row between"><div><h2>Publication alerts</h2><p>Open a collection export or load a sample into this workspace.</p></div>${toolbar}</div>
 <div class="layout divider"><section class="card pad"><div class="kicker">Historical replay · 2025 Q1</div><h2 class="divider">When did the GDP claim change?</h2><p>Follow four statements across the May and June Eurostat releases. See which threshold was crossed twice and which changes cancelled out.</p><button class="solid" id="traceDemo">Inspect the alert queue →</button></section>
 <section class="card pad"><div class="kicker">Run locally</div><h2 class="divider">Connect a bulletin</h2><p>Run the collector from the project folder, then open its JSON export here. Studio stays offline.</p><code>python -m monitor poll examples/monitor/eu.json --db eu.sqlite --output review.json</code><p class="muted">BEA · BLS · FRED / ALFRED · Eurostat · OECD · TCMB EVDS</p></section></div>`;
    bind();
    $('traceDemo').onclick = () => openSample('demo');
    return;
  }
  const m = archive.monitor,
    latest = m.runs[0],
    items = m.alerts;
  const mode = { capture: 'Observed UTC', demo: 'Historical simulation', vintage: 'ALFRED vintage' }[m.mode];
  const groups = [
    ['all', 'All alerts', 'flag', 'violet', () => true],
    ['lost', 'Support lost', 'branch', 'bad', (a) => a.kind === 'support_lost'],
    ['restored', 'Support gained', 'check', 'good', (a) => a.kind === 'support_gained'],
    ['numeric', 'Value / offset', 'path', 'warn', (a) => ['offset', 'value_changed'].includes(a.kind)],
  ];
  root.innerHTML = `<div class="row between monitorHead"><div><div class="kicker">${mode} · ${esc(p.period)}</div><h2>${esc(p.context)}</h2><small>${m.runs.length} recent checks · Last check ${esc(latest.finished)} · ${esc(latest.status)}</small></div>${toolbar}</div>
 ${latest.status === 'failed' ? '<p class="notice warn" role="alert">Collection failed · ' + esc(latest.error) + '. Showing the last accepted panel.</p>' : ''}
 <div class="card monitorStats">${groups.map(([key, title, symbol, color, filter]) => `<button class="metric" data-alert-group="${key}"><span class="symbol ${color}">${icon(symbol)}</span><span>${title}<b>${items.filter(filter).length}</b></span></button>`).join('')}</div>
 <div class="layout"><section class="card"><div class="row between toolbar"><h2>Alert inbox</h2><div class="row"><select aria-label="Check" id="runFilter"><option value="">All checks</option>${m.runs.map((r) => `<option value="${r.seq}">#${r.seq} · ${esc(r.day)}</option>`).join('')}</select><label class="row"><input type="checkbox" id="unread">Unacknowledged</label></div></div>
 <div id="alertList"></div></section><aside class="card pad" id="alertDetail"></aside></div>
 <section class="card pad divider"><div class="row between"><h2>Collection history</h2><button id="exportArchive">Save monitor export</button></div>
 ${m.runs
   .map(
     (
       r,
     ) => `<details class="trace"><summary>#${r.seq} · ${esc(r.finished)} &nbsp; <span class="${r.status === 'failed' ? 'bad' : 'good'}">${nice(r.status)}</span> · ${r.changes.length} changed inputs · ${r.alerts.length} alerts</summary>
 ${
   r.error
     ? esc(r.error)
     : Object.entries(r.observations)
         .map(
           ([id, x]) =>
             `<p><b>${esc(id)} · ${esc(x.provider)}</b> &nbsp; ${esc(x.reported)} → ${esc(x.value)} ${esc(x.flag)}</p><code>${esc(x.where)}</code><small>SHA-256 · ${esc(x.sha256)}</small>`,
         )
         .join('')
 }</details>`,
   )
   .join('')}
 <small>Local export · up to 30 checks. Acknowledgements come from the SQLite archive. Run verify on the original archive to check its history.</small></section>`;
  bind();
  $('exportArchive').onclick = () => save('monitor.json', encoded(archive));
  let selected = 'all';
  const claim = (a) => rows.find((f) => f.id === a.claim);
  function detail(i) {
    all('[data-alert]').forEach((el) => el.setAttribute('aria-current', +el.dataset.alert === i));
    const a = items[i];
    if (!a) {
      $('alertDetail').innerHTML =
        '<p>No alerts match this filter. Expand a collection below for input details.</p>';
      return;
    }
    const f = claim(a),
      run = m.runs.find((r) => r.seq + '/' + a.claim === a.id);
    $('alertDetail').innerHTML =
      `<div class="row between"><span class="kicker">${esc(a.id)} · ${esc(a.day)}</span><span class="chip ${alertColors[a.kind]}">${nice(a.kind)}</span></div>
   <h2 class="divider">${esc(f.subject)}</h2><code>${esc(f.formula)} ${ops[f.op]} ${fmt(f.threshold, f.unit)}</code>
   <div class="delta row">${fmt(a.before, f.unit)} → ${fmt(a.after, f.unit)}</div>
   <p>${esc(nice(a.prior))} → ${esc(nice(a.status))}</p>
   <h3>Changed inputs</h3>${a.inputs
     .map((k) => {
       const x = run.observations[k];
       return x
         ? `<div class="trace"><b>${esc(k)} · ${esc(x.value)}</b><p>${esc(x.provider)} · ${esc(x.where)}</p></div>`
         : '';
     })
     .join('')}
   <p class="muted">${esc(f.document)} · L${f.line} · ${a.ack ? 'Acknowledged' : 'Unacknowledged'}</p>
   <button class="solid" data-jump="${f.index}">Review current claim →</button>`;
  }
  function draw() {
    all('[data-alert-group]').forEach((b) =>
      b.setAttribute('aria-pressed', b.dataset.alertGroup === selected),
    );
    const filter = groups.find((g) => g[0] === selected)[4];
    const list = items
      .map((a, i) => [a, i])
      .filter(
        ([a]) =>
          filter(a) &&
          (!$('unread').checked || !a.ack) &&
          (!$('runFilter').value || a.id.startsWith($('runFilter').value + '/')),
      );
    $('alertList').innerHTML =
      list
        .map(([a, i]) => {
          const f = claim(a);
          return `<button class="item event" data-alert="${i}"><span><b>${esc(f.subject)}</b><small>${esc(a.day)} · ${esc(f.document)} L${f.line}</small></span><span class="num">${fmt(a.before, f.unit)} → ${fmt(a.after, f.unit)}</span><span class="chip ${alertColors[a.kind]}">${nice(a.kind)}</span></button>`;
        })
        .join('') || '<div class="empty">No matching alerts.</div>';
    detail(list[0]?.[1]);
  }
  all('[data-alert-group]').forEach(
    (b) =>
      (b.onclick = () => {
        selected = b.dataset.alertGroup;
        draw();
      }),
  );
  $('runFilter').onchange = draw;
  $('unread').onchange = draw;
  $('alertList').onclick = (e) => {
    const b = e.target.closest('[data-alert]');
    if (b) {
      detail(+b.dataset.alert);
      if (innerWidth < 910) $('alertDetail').scrollIntoView();
    }
  };
  draw();
}
