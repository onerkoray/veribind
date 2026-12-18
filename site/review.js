// This workspace never writes local files, review notes or file names to the URL or storage.
(() => {
  const sample = JSON.parse(unpack('@@SAMPLE_FILES@@'));
  const trFiles = JSON.parse(unpack('@@TR_FILES@@'));
  const rules = JSON.parse(unpack('@@LANGUAGE@@'));
  const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const suffix = { ...units, scalar: '', count: '', index: ' idx' };
  let work,
    row,
    mode = 'flagged',
    dirty = false,
    busy = false;
  const txt = (id, value) => ($(id).textContent = value);
  const elem = (tag, value, cls = '') => {
    const e = document.createElement(tag);
    e.textContent = value;
    e.className = cls;
    return e;
  };
  const trState = {
    open: 'Açık',
    reviewed: 'İncelendi',
    escalated: 'Üst inceleme',
    clear: 'Sorun yok',
    supported: 'Destekleniyor',
    contradicted: 'Desteklenmiyor',
    insufficient_evidence: 'Kanıt yetersiz',
  };
  const trImpact = {
    unchanged: 'Değişmedi',
    value_changed: 'Sayı değişti',
    conclusion_changed: 'Sonuç değişti',
    indeterminate: 'Kanıt yetersiz',
  };
  const trDate = new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const tr = (f) => work.quotes.get(f.id).lang === 'tr';
  const flips = (f) => (tr(f) ? f.flips + ' durum değişimi' : count(f.flips, 'reversal'));
  function tag(status, f) {
    const el = elem('span', tr(f) ? trState[status] : status.replaceAll('_', ' '), 'reviewTag');
    el.lang = work.quotes.get(f.id).lang;
    el.dataset.state = status;
    return el;
  }
  function fail(msg = '') {
    $('reviewError').hidden = !msg;
    txt('reviewError', msg);
    if (msg) $('reviewError').scrollIntoView({ block: 'nearest' });
  }
  function bindings(c) {
    const map = new Map();
    for (const [lang, r] of Object.entries(rules)) {
      const local = c.threshold.replace('.', ',');
      const grouped = local.replace(/\d+/, (n) => n.replace(/\B(?=(\d{3})+(?!\d))/g, '.'));
      for (const v of lang === 'tr' ? [local, grouped] : [c.threshold]) {
        const amount = r.units[c.unit].replace('#', v);
        for (const verb of r[c.op]) {
          const sentence = c.subject + ' ' + verb.replace('#', amount) + '.';
          for (const prefix of ['- ', '', '* ']) map.set(prefix + sentence, { lang, sentence });
        }
      }
    }
    return map;
  }
  function ensure(test, message) {
    if (!test) throw Error(message);
  }
  async function inspect(files, isSample) {
    ensure(crypto.subtle, 'Open the HTML from disk, localhost or HTTPS to calculate document digests.');
    const panels = [...files.keys()].filter((n) => /\.json$/i.test(n));
    ensure(panels.length === 1, 'Choose one v2 panel and all referenced Markdown documents together.');
    const bytes = files.get(panels[0]),
      report = replay(bytes);
    ensure(report.version === 2, 'Use a v2 panel.');
    const names = new Set(report.findings.map((f) => f.predicate.document));
    ensure(
      names.size <= 32 && new Set([...names].map((n) => n.toLowerCase())).size === names.size,
      'Use up to 32 distinct Markdown names.',
    );
    const quotes = new Map(),
      documents = {},
      decisions = Object.create(null);
    for (const name of names) {
      ensure(/^[^/\\:\x00-\x1f]+\.md$/i.test(name), 'Only plain Markdown filenames are supported.');
      ensure(files.has(name), 'Missing document · ' + name);
      const data = files.get(name),
        lines = utf8.decode(data).split(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/);
      const used = new Set();
      for (const f of report.findings.filter((f) => f.predicate.document === name)) {
        const c = f.predicate,
          where = name + ' · line ' + c.line;
        ensure(!used.has(c.line), 'Duplicate binding · ' + where);
        used.add(c.line);
        const hit = bindings(c).get(lines[c.line - 1]);
        ensure(hit, 'Sentence mismatch · ' + where + ' · Check subject, comparator, value and unit.');
        quotes.set(c.id, hit);
        if (f.review) decisions[f.id] = { status: 'open', note: '' };
      }
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
      documents[name] = Array.from(hash, (n) => n.toString(16).padStart(2, '0')).join('');
    }
    ensure(files.size === 1 + names.size, 'Remove files that are not referenced by this panel.');
    return {
      bytes,
      report,
      isSample,
      quotes,
      check: {
        veribind_review: 1,
        engine: report.engine,
        panel_sha256: report.input_sha256,
        documents,
        decisions,
      },
    };
  }
  const sameKeys = (x, y) =>
    x &&
    typeof x === 'object' &&
    !Array.isArray(x) &&
    Object.keys(x).length === Object.keys(y).length &&
    Object.keys(y).every((k) => Object.hasOwn(x, k));
  function validate(x) {
    const y = work.check;
    ensure(
      sameKeys(x, y) && x.veribind_review === 1 && x.engine === y.engine && x.panel_sha256 === y.panel_sha256,
      'Checklist version, engine or panel mismatch.',
    );
    ensure(
      sameKeys(x.documents, y.documents) &&
        Object.entries(y.documents).every(([k, v]) => v === x.documents[k]),
      'Document digest mismatch. Start a new review.',
    );
    ensure(sameKeys(x.decisions, y.decisions), 'The list of flagged claims changed.');
    for (const d of Object.values(x.decisions)) {
      ensure(
        sameKeys(d, { note: 0, status: 0 }) &&
          ['open', 'reviewed', 'escalated'].includes(d.status) &&
          typeof d.note === 'string' &&
          d.note.length <= 600 &&
          !d.note.includes('\r') &&
          !/[\ud800-\udfff]/u.test(d.note),
        'Invalid decision.',
      );
      ensure(
        d.status === 'open' || /[^ \n\t]/.test(d.note),
        'Add a note before marking a decision reviewed or escalated.',
      );
    }
  }
  const decision = (f) => (f?.review ? work.check.decisions[f.id] : null);
  function draft() {
    const d = decision(row);
    return d && ($('editorNote').value !== d.note || $('disposition').value !== d.status);
  }
  const discard = () => !draft() || confirm('Discard this unsaved note or status change?');
  const replace = () =>
    !(dirty || draft()) || confirm('Replace this review? Changes since the last export will be lost.');
  addEventListener('beforeunload', (e) => {
    if (dirty || draft()) {
      e.preventDefault();
      e.returnValue = true;
    }
  });
  function summary() {
    const rows = Object.values(work.check.decisions),
      done = rows.filter((d) => d.status === 'reviewed').length;
    const total = rows.length,
      raised = rows.filter((d) => d.status === 'escalated').length;
    txt(
      'progressLabel',
      total
        ? done + ' of ' + total + ' flagged claims reviewed · ' + raised + ' escalated'
        : 'No claims flagged',
    );
    $('progressBar').max = total || 1;
    $('progressBar').value = total ? done : 1;
    txt(
      'reviewState',
      dirty
        ? 'Changes in this tab · Export to keep'
        : work.isSample
          ? 'Example · Local data'
          : 'Local files · Verified bindings',
    );
    txt(
      'reviewSub',
      (work.isSample ? 'Example · ' : '') +
        work.report.context +
        ' · ' +
        work.report.period +
        ' · ' +
        work.report.findings.length +
        ' claims · As of ' +
        work.report.as_of,
    );
    $('documentList').replaceChildren(
      ...Object.entries(work.check.documents).map(([k, v]) => {
        const chip = elem('span', k + ' · matched');
        chip.title = 'SHA-256 ' + v;
        return chip;
      }),
    );
    txt('panelKey', 'SHA-256 ' + work.check.panel_sha256.slice(0, 12) + '…');
    $('panelKey').title = work.check.panel_sha256;
  }
  function showValue(f, t) {
    if (t.value === null) return '—';
    if (!tr(f)) return t.value + suffix[f.predicate.unit];
    const v = t.value.replace('.', ',').replace(/\d+/, (n) => n.replace(/\B(?=(\d{3})+(?!\d))/g, '.'));
    return rules.tr.units[f.predicate.unit].replace('#', v);
  }
  function view() {
    summary();
    fail();
    $('queueMode').value = mode;
    const rows = work.report.findings.filter(
      (f) =>
        mode === 'all' ||
        (f.review &&
          (mode === 'flagged' ||
            (mode === 'pending' ? decision(f).status !== 'reviewed' : decision(f).status === mode))),
    );
    if (!rows.includes(row)) row = rows[0];
    $('reviewList').replaceChildren(
      ...rows.map((f) => {
        const c = f.predicate,
          b = elem('button', ''),
          head = elem('span', '', 'row between');
        b.lang = work.quotes.get(f.id).lang;
        b.setAttribute('aria-current', String(f === row));
        head.append(elem('small', c.document + ' · L' + c.line), tag(decision(f)?.status || 'clear', f));
        b.append(
          head,
          elem('strong', work.quotes.get(f.id).sentence),
          elem('small', showValue(f, f.before) + ' → ' + showValue(f, f.after) + ' · ' + flips(f)),
        );
        b.onclick = () => {
          if (f === row || !discard()) return;
          row = f;
          view();
          $('reviewList').querySelector('[aria-current=true]').focus({ preventScroll: true });
          if (innerWidth < 851) $('reviewDetail').scrollIntoView({ block: 'start' });
        };
        return b;
      }),
    );
    $('reviewDetail').hidden = !row;
    if (!row) {
      $('reviewList').append(
        elem('p', 'No claims in this view. Choose All claims to see the full bulletin.'),
      );
      return;
    }
    const c = row.predicate,
      d = decision(row);

    const q = work.quotes.get(c.id);
    txt('quote', q.sentence);
    $('quote').lang = q.lang;
    txt('anchor', c.document + ' · L' + c.line + ' · ' + q.lang.toUpperCase());
    txt(
      'reviewFormula',
      c.formula + ' · ' + (tr(row) ? trImpact[row.impact] : outcomes[row.impact][0]) + ' · ' + flips(row),
    );
    $('history').replaceChildren(
      ...row.timeline.map((t) => {
        const line = elem('div', '');
        line.lang = q.lang;
        line.append(
          elem('span', tr(row) ? trDate.format(new Date(t.date + 'T00:00:00Z')) : when(t.date, true)),
          elem('b', showValue(row, t)),
          tag(t.status, row),
        );
        if (t.reason) line.append(elem('small', t.reason.replaceAll('_', ' ')));
        return line;
      }),
    );
    $('reviewForm').hidden = !d;
    $('stableNote').hidden = !!d;
    $('editorNote').value = d?.note || '';
    $('disposition').value = d?.status || 'open';
    $('history').scrollTop = 0;
    const list = $('reviewList'),
      current = list.querySelector('[aria-current=true]');
    list.scrollTop += current.getBoundingClientRect().top - list.getBoundingClientRect().top - 55;
  }
  function start(next) {
    work = next;
    $('trSource').hidden = work.isSample !== 'tr';
    row = null;
    dirty = false;
    mode = work.report.review_count ? 'flagged' : 'all';
    $('importBox').hidden = true;
    $('reviewBody').hidden = false;
    $('saveCheck').disabled = $('resume').disabled = false;
    view();
  }
  async function task(fn) {
    if (busy) return;
    busy = true;
    fail();
    $('reviewBody').inert = $('importBox').inert = true;
    try {
      await fn();
    } catch (e) {
      fail(e.message + (work ? ' The existing review is unchanged.' : ''));
      if (!work) $('importBox').hidden = false;
    } finally {
      busy = false;
      $('reviewBody').inert = $('importBox').inert = false;
    }
  }
  const example = () =>
    task(async () => {
      const next = await inspect(new Map(Object.entries(sample).map(([k, v]) => [k, decode(v)])), true);
      if (replace()) start(next);
    });
  $('trExample').onclick = () =>
    task(async () => {
      const next = await inspect(new Map(Object.entries(trFiles).map(([k, v]) => [k, decode(v)])), 'tr');
      if (replace()) start(next);
    });
  $('reviewStart').onclick = () => {
    $('explorer').hidden = true;
    $('bulletin').hidden = false;
    $('reviewTitle').focus({ preventScroll: true });
    scrollTo(0, 0);
    if (!work) example();
  };
  function back() {
    $('bulletin').hidden = true;
    $('explorer').hidden = false;
    $('reviewStart').focus();
  }
  $('reviewBack').onclick = back;
  document.querySelectorAll('.vb-bar a[href="#main"]').forEach((b) =>
    b.addEventListener('click', () => {
      if (!$('bulletin').hidden) back();
    }),
  );
  $('newReview').onclick = () => {
    if (!busy) {
      fail();
      $('importBox').hidden = false;
      $('chooseBatch').focus();
    }
  };
  $('cancelImport').onclick = () => {
    fail();
    $('importBox').hidden = true;
    if (!work) back();
  };
  $('chooseBatch').onclick = () => $('batch').click();
  $('useSample').onclick = example;
  $('batch').onchange = () =>
    task(async () => {
      const picks = [...$('batch').files];
      $('batch').value = '';
      if (!picks.length) return;
      ensure(picks.length <= 33, 'Choose a panel and up to 32 Markdown documents.');
      const files = new Map();
      for (const file of picks) {
        ensure(file.size <= 1048576 && !files.has(file.name), 'Choose distinct files of up to 1 MiB each.');
        files.set(file.name, new Uint8Array(await file.arrayBuffer()));
      }
      const next = await inspect(files, false);
      if (replace()) start(next);
    });
  $('queueMode').onchange = () => {
    if (!discard()) {
      $('queueMode').value = mode;
      return;
    }
    mode = $('queueMode').value;
    row = null;
    view();
  };
  $('inspectClaim').onclick = (e) => launch(e.currentTarget, { bytes: work.bytes, id: row.id });
  $('reviewForm').onsubmit = (e) => {
    e.preventDefault();
    const next = {
      ...work.check,
      decisions: {
        ...work.check.decisions,
        [row.id]: { note: $('editorNote').value, status: $('disposition').value },
      },
    };
    try {
      validate(next);
    } catch (e) {
      fail(e.message);
      $('editorNote').focus();
      return;
    }
    work.check = next;
    dirty = true;
    const rows = work.report.findings,
      i = rows.indexOf(row);
    row =
      rows
        .slice(i + 1)
        .concat(rows.slice(0, i))
        .find((f) => f.review && decision(f).status === 'open') || row;
    view();
  };
  $('saveCheck').onclick = () => {
    if (!work || busy) return;
    if (draft()) {
      fail('Save the current decision before exporting.');
      return;
    }
    fail();
    const a = elem('a', '');
    a.download = 'veribind-review.json';
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(work.check, null, 2) + '\n'], { type: 'application/json' }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    dirty = false;
    txt('reviewState', 'Checklist download requested');
  };
  $('resume').onclick = () => {
    if (work && !busy) $('checkFile').click();
  };
  $('checkFile').onchange = () =>
    task(async () => {
      const file = $('checkFile').files[0];
      $('checkFile').value = '';
      if (!file) return;
      ensure(file.size <= 1048576, 'Checklist exceeds 1 MiB.');
      const raw = utf8.decode(await file.arrayBuffer());
      const x = JSON.parse(raw);
      // Every colon outside a JSON string denotes a member. Parsing drops duplicate keys.
      const keys = (s) => s.replace(/"(?:[^"\\]|\\.)*"/g, '').split(':').length;
      ensure(keys(raw) === keys(JSON.stringify(x)), 'Duplicate JSON key.');
      validate(x);
      if (replace()) {
        start({ ...work, check: x });
        txt('reviewState', 'Checklist restored · Check reviewer notes');
      }
    });
})();
