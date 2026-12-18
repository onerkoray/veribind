'use strict';
const $ = (id) => document.getElementById(id),
  all = (q) => Array.from(document.querySelectorAll(q));
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const nice = (s) => esc(s.replaceAll('_', ' '));
const badge = (label, color = '') => `<span class="badge ${color}">${nice(label)}</span>`;
let key = '',
  user,
  spaces,
  ws,
  tab = 'queue',
  active = '',
  epoch = 0;
const root = $('content'),
  admin = () => ws.role === 'admin',
  edit = () => admin() || ws.role === 'editor';
const options = (names, v) =>
  names.map((n) => `<option ${n === v ? 'selected' : ''}>${esc(n)}</option>`).join('');
const roles = ['viewer', 'reviewer', 'editor', 'admin'];
function error(e) {
  if (e.name === 'AbortError') return;
  $('error').textContent = e.message;
  $('error').hidden = false;
  $('error').scrollIntoView({ block: 'nearest' });
}
function resetError() {
  $('error').hidden = true;
}
function run(f) {
  return async (e) => {
    e?.preventDefault();
    resetError();
    try {
      await f(e);
    } catch (err) {
      error(err);
    }
  };
}
async function api(path, body, method = body ? 'POST' : 'GET') {
  const ticket = epoch;
  const res = await fetch('/v1/' + path, {
    method,
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'error',
  });
  const data = await res.json();
  if (ticket !== epoch) throw new DOMException('Stale response', 'AbortError');
  if (!res.ok) throw Error(data.detail || 'Request failed');
  return data;
}
const scoped = (path, ...args) => api('workspaces/' + ws.id + path, ...args);
function changed() {
  const note = $('note'),
    status = $('decision');
  return note && (note.value !== note.defaultValue || status.value !== status.dataset.saved);
}
const canLeave = () => !changed() || confirm('Discard this unsaved review?');
addEventListener('beforeunload', (e) => {
  if (changed()) {
    e.preventDefault();
    e.returnValue = true;
  }
});
function logout() {
  epoch++;
  key = '';
  ws = null;
  spaces = [];
  active = '';
  root.replaceChildren();
  $('identity').textContent = '';
  $('scope').replaceChildren();
  $('desk').hidden = $('exit').hidden = true;
  $('login').hidden = false;
  resetError();
}
$('exit').onclick = () => {
  if (canLeave()) logout();
};
$('login').onsubmit = run(async () => {
  epoch++;
  key = $('token').value.trim();
  $('token').value = '';
  try {
    user = await api('me');
    spaces = await api('workspaces');
    if (!spaces.length) throw Error('This account has no workspace membership.');
    $('scope').replaceChildren(...spaces.map((s) => new Option(s.name, s.id)));
    $('desk').hidden = $('exit').hidden = false;
    $('login').hidden = true;
    await choose();
  } catch (e) {
    if (e.name !== 'AbortError') logout();
    throw e;
  }
});
async function choose() {
  ws = spaces.find((s) => s.id === $('scope').value);
  $('identity').textContent = user.name + ' · ' + ws.role;
  all('.admin').forEach((b) => (b.hidden = !admin()));
  active = '';
  await show('queue');
}
$('scope').onchange = run(async () => {
  if (canLeave()) await choose();
  else $('scope').value = ws.id;
});
$('refresh').onclick = run(() => canLeave() && show(tab));
all('[data-tab]').forEach((b) => (b.onclick = run(() => canLeave() && show(b.dataset.tab))));
async function show(name) {
  epoch++;
  tab = name;
  root.replaceChildren();
  all('[data-tab]').forEach((b) => b.setAttribute('aria-current', name === b.dataset.tab));
  await { queue, people, audit, routes }[tab]();
}
async function submit(text) {
  const ticket = epoch;
  const obj = JSON.parse(text);
  if (obj.monitor?.runs?.[0]?.status === 'failed')
    throw Error('Latest check failed. Open the last accepted state.');
  const payload = obj.veribind_import === 1 || obj.veribind_session === 1 ? obj.panel : text;
  if (obj.digest) {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
    if (Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, '0')).join('') !== obj.digest)
      throw Error('Panel digest mismatch');
  }
  if (ticket !== epoch || !canLeave()) return;
  const form = $('board');
  form.inert = true;
  let result;
  try {
    result = await scoped('/reports', { panel: payload });
  } finally {
    form.inert = false;
  }
  active = result.digest;
  await show('queue');
}
async function queue() {
  const reports = await scoped('/reports');
  if (!reports.some((r) => r.digest === active)) active = reports[0]?.digest || '';
  root.innerHTML = `<div class="row between toolbar"><select id="reports" aria-label="Report"></select>${edit() ? '<div class="row"><button class="secondary" id="sample">Load US example</button><button id="select">Import panel</button><input type="file" hidden accept=".json" id="panel"></div>' : ''}</div><div id="board"></div>`;
  $('reports').replaceChildren(
    ...reports.map((r) => new Option(r.title + ' · ' + r.digest.slice(0, 9), r.digest)),
  );
  $('reports').hidden = !active;
  $('reports').value = active;
  $('reports').onchange = run(async () => {
    if (!canLeave()) {
      $('reports').value = active;
      return;
    }
    active = $('reports').value;
    await show('queue');
  });
  if (edit()) {
    $('sample').onclick = run(async () => {
      const stamp = epoch;
      const raw = await (await fetch('/sample')).text();
      if (stamp === epoch) await submit(raw);
    });
    $('select').onclick = () => $('panel').click();
    $('panel').onchange = run(async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      if (file.size > 16777216) throw Error('Choose a file up to 16 MiB.');
      const stamp = epoch;
      const text = await file.text();
      if (stamp === epoch) await submit(text);
    });
  }
  if (!active) {
    $('board').innerHTML =
      `<article class="box"><h2>No reports yet</h2><p>${edit() ? 'Import a v2 panel or a monitor export. The server recomputes all claims.' : 'An editor can add a bulletin to this workspace.'}</p></article>`;
    return;
  }
  const item = await scoped('/reports/' + active);
  const report = item.report,
    decisions = new Map(item.decisions.map((x) => [x.claim, x]));
  const findings = [...report.findings].sort((a, b) => Number(b.review) - Number(a.review));
  let choice = 0,
    category = 'all';
  const pending = (f) => {
    const d = decisions.get(f.id);
    return d ? d.status !== 'reviewed' : f.review;
  };
  const groups = {
    all: ['All claims', () => true],
    open: ['Needs review', pending],
    escalated: ['Escalated', (f) => decisions.get(f.id)?.status === 'escalated'],
    reviewed: ['Reviewed', (f) => decisions.get(f.id)?.status === 'reviewed'],
  };
  $('board').innerHTML =
    `<div class="box" id="teamStats" role="group" aria-label="Filter by review status"></div><div class="queue"><section class="box list" id="claims"></section><article id="detail" class="box"></article></div>`;
  function draw() {
    const count = findings.filter(pending).length;
    const included = groups[category][1];
    const matches = findings.filter(included);
    $('teamStats').innerHTML = Object.entries(groups)
      .map(
        ([key, [name, test]]) =>
          `<button data-category="${key}" aria-pressed="${category === key}">${name}<strong>${findings.filter(test).length}</strong></button>`,
      )
      .join('');
    all('[data-category]').forEach(
      (b) =>
        (b.onclick = () => {
          if (!canLeave()) return;
          category = b.dataset.category;
          draw();
          document.querySelector('[data-category="' + category + '"]').focus({ preventScroll: true });
        }),
    );
    if (!matches.includes(findings[choice])) choice = findings.findIndex(included);
    $('detail').hidden = choice === -1;
    if (choice === -1) {
      $('claims').innerHTML =
        '<h2>No claims in this view</h2><button id="allClaims">Show all claims →</button>';
      $('detail').replaceChildren();
      $('allClaims').onclick = () => {
        category = 'all';
        draw();
      };
      return;
    }
    $('claims').innerHTML =
      `<h2>${category === 'all' ? count + ' need review · ' + findings.length + ' claims' : groups[category][0] + ' · ' + matches.length}</h2>` +
      findings
        .map((f, i) => {
          if (!included(f)) return '';
          const c = f.predicate,
            d = decisions.get(f.id);
          return `<button data-claim="${i}" aria-current="${choice === i}"><span class="row between"><span>${esc(c.subject)}</span>${badge(d?.status || (f.review ? 'open' : 'stable'), d?.status === 'reviewed' ? 'green' : f.review ? 'red' : '')}</span><small>${esc(c.document)} · L${c.line} &nbsp; ${esc(f.before.value ?? '—')} → ${esc(f.after.value ?? '—')} ${esc(c.unit)}</small></button>`;
        })
        .join('');
    const f = findings[choice],
      c = f.predicate,
      d = decisions.get(f.id);
    $('detail').innerHTML =
      `<div class="eyebrow">${esc(c.document)} · L${c.line} / ${esc(report.period)}</div>
 <h2>${esc(c.subject)}</h2><code>${esc(c.formula)} ${esc({ ge: '≥', gt: '>', le: '≤', lt: '<', eq: '=' }[c.op])} ${esc(c.threshold)} ${esc(c.unit)}</code>
 <div class="row between">${badge(f.impact)}<small>${f.flips} reversals</small></div>
 <div class="history">${f.timeline.map((t) => `<div class="line row between"><span>${esc(t.date)}</span><b>${esc(t.value ?? '—')} ${esc(c.unit)}</b>${badge(t.status, t.status === 'supported' ? 'green' : t.status === 'contradicted' ? 'red' : '')}</div>`).join('')}</div>
 <div class="line"><div class="row between"><b>Editorial decision</b><small>Revision ${d?.revision || 0}</small></div>
 <form id="review"><label>Review note<textarea id="note" rows="3" maxlength="1500" ${ws.role === 'viewer' ? 'readonly' : ''}>${esc(d?.note || '')}</textarea></label>
 <div class="row between"><select id="decision" aria-label="Review status" ${ws.role === 'viewer' ? 'disabled' : ''}>${options(['open', 'reviewed', 'escalated'], d?.status)}</select>${ws.role !== 'viewer' ? '<button id="save">Save decision</button>' : ''}</div></form>
 ${d ? `<small>${esc(d.updated)} · ${esc(d.actor.slice(0, 8))}</small>` : ''}</div>`;
    $('decision').dataset.saved = $('decision').value;
    $('review').onsubmit = run(async () => {
      const form = $('board');
      form.inert = true;
      try {
        const saved = await scoped(
          '/reports/' + active + '/claims/' + encodeURIComponent(f.id),
          { revision: d?.revision || 0, note: $('note').value, status: $('decision').value },
          'PUT',
        );
        decisions.set(f.id, saved);
        draw();
      } finally {
        form.inert = false;
      }
    });
    all('[data-claim]').forEach(
      (b) =>
        (b.onclick = () => {
          if (!canLeave()) return;
          choice = +b.dataset.claim;
          draw();
          if (innerWidth < 820) $('detail').scrollIntoView();
        }),
    );
  }
  draw();
}
async function people() {
  const list = await scoped('/members');
  root.innerHTML = `<section class="box"><h2>Members</h2><code>Workspace · ${esc(ws.id)}</code>
 ${admin() ? `<form class="row" id="invite"><label>Name<input id="newName" required maxlength="90"></label><label>Role<select id="newRole">${options(roles, 'reviewer')}</select></label><button>Create member</button></form>` : ''}
 <div id="secret"></div>${list.map((m) => `<div class="row between line"><div><b>${esc(m.name)}</b> <small>${esc(m.id.slice(0, 8))}</small></div>${admin() && m.id !== user.id ? `<div class="row"><select aria-label="Role" data-role="${m.id}">${options(roles, m.role)}</select><button class="secondary" data-remove="${m.id}">Remove</button></div>` : badge(m.role)}</div>`).join('')}
 </section>`;
  if (!admin()) return;
  root
    .querySelector('section')
    .insertAdjacentHTML(
      'beforeend',
      '<details><summary>Create another workspace</summary><form id="provision" class="row"><label>Workspace name<input id="org" maxlength="90" required></label><button>Create workspace</button></form></details>',
    );
  $('provision').onsubmit = run(async () => {
    const space = await api('workspaces', { name: $('org').value });
    spaces.push(space);
    $('scope').add(new Option(space.name, space.id, true, true));
    await choose();
  });
  $('invite').onsubmit = run(async () => {
    const m = await scoped('/members', { name: $('newName').value, role: $('newRole').value });
    await show('people');
    $('secret').className = 'secret';
    $('secret').textContent = 'Copy this token now. Share privately with ' + m.name + ' · ' + m.token;
  });
  all('[data-role]').forEach(
    (b) =>
      (b.onchange = run(async () => {
        await scoped('/members/' + b.dataset.role, { role: b.value }, 'PUT');
        await show('people');
      })),
  );
  all('[data-remove]').forEach(
    (b) =>
      (b.onclick = run(async () => {
        if (confirm('Remove this member from this workspace?')) {
          await scoped('/members/' + b.dataset.remove, null, 'DELETE');
          await show('people');
        }
      })),
  );
}
async function audit() {
  const check = await scoped('/audit/verify');
  const items = await scoped('/audit?after=' + Math.max(0, (check.events || 200) - 200));
  root.innerHTML = `<section class="box"><div class="row between"><h2>Audit trail</h2>${check.valid ? badge('Chain verified', 'green') : badge('Verification failed', 'red')}</div><code>${esc(check.head || 'Check event ' + check.first_bad)}</code>
 ${items
   .reverse()
   .map(
     (x) =>
       `<details class="line"><summary>#${x.seq} · ${esc(x.kind)} · ${esc(x.actor.slice(0, 8))} · ${esc(x.at_time)}</summary><code>${esc(JSON.stringify(x.data))}</code></details>`,
   )
   .join('')}</section>`;
}
async function routes() {
  const result = await scoped('/deliveries');
  root.innerHTML = `<section class="box"><h2>Review notifications</h2><p>Configure recipients in the worker first. Only future reports with claims needing review are queued.</p>
 <form id="routing" class="row">${['email', 'slack', 'webhook'].map((k) => `<label><input type="checkbox" value="${k}" ${result.channels.includes(k) ? 'checked' : ''}> ${k}</label>`).join('')}<button>Save channels</button></form>
 ${result.jobs.map((j) => `<div class="line row between"><span>${esc(j.channel)} · ${esc(j.updated)}</span>${badge(j.state, j.state === 'sent' ? 'green' : j.state === 'failed' ? 'red' : '')}<span>${j.attempts} attempts</span></div>`).join('') || '<p>Queue empty</p>'}</section>`;
  $('routing').onsubmit = run(async () => {
    await scoped('/channels', { channels: all('#routing input:checked').map((x) => x.value) }, 'PUT');
    await show('routes');
  });
}
