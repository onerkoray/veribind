(() => {
  const inputs = new Map(
    Object.entries(JSON.parse(unpack('@@SCAN_INPUTS@@'))).map(([k, v]) => [k, decode(v)]),
  );
  const samples = JSON.parse(unpack('@@SCAN_EXAMPLES@@'));
  const ops = { gt: '>', ge: '≥', lt: '<', le: '≤', eq: '=' };
  const el = (name, text, cls = '') => {
    const n = document.createElement(name);
    n.textContent = text;
    n.className = cls;
    return n;
  };
  const txt = (id, v) => ($(id).textContent = v);
  const selectedValue = (id) => $(id).value;
  const badge = (text, state) => {
    const t = el('span', text, 'reviewTag');
    t.dataset.state = state;
    return t;
  };
  $('labRun').onclick = () => {
    const results = measureProse(prose, unpack('@@PROSE_CASES@@'));
    const table = el('table', '');
    const header = el('tr', '');
    for (const label of ['Set', 'Exact', 'Operator', 'Extra', 'Controls']) header.append(el('th', label));
    table.append(header);
    for (const [lang, x] of Object.entries(results.languages)) {
      const row = el('tr', '');
      row.append(
        el('th', lang.toUpperCase()),
        el('td', x.tp + '/' + (x.tp + x.fn)),
        el('td', x.hits + '/' + (x.tp + x.fn)),
        el('td', x.fp),
        el('td', x.rejected + '/' + x.controls),
      );
      table.append(row);
    }
    $('labStats').replaceChildren(table);
  };
  const explanations = {
    approximate: ['Approximation', 'A rounded description cannot be tested as an exact threshold.'],
    range: ['Range', 'A range requires two bounds. Review this passage manually.'],
    currency: ['Currency', 'Verify the currency, price basis and scale separately.'],
    date: ['Date or time', 'Review as context. This occurrence cannot be bound.'],
    reference: ['Reference', 'This looks like a URL, page or table identifier.'],
    format: ['Unsupported format', 'Review the original expression before skipping it.'],
    locale: ['Different number format', 'Select the alternate reading to use this value.'],
    ambiguous: ['Two possible readings', 'Check the decimal and thousands separators against the source.'],
    decrease: [
      'Decrease',
      'Check whether the formula returns a signed change or a positive magnitude. Select the comparison for that formula.',
    ],
  };
  const warning = (r) => r.reason || (r.alternative ? 'ambiguous' : r.decline ? 'decrease' : '');
  let ctx,
    state,
    index = 0,
    dirty = false,
    busy = false,
    custom;
  const current = () => state.record.entries[index];
  const choices = () => state.record.entries.map((e) => e.decision);
  const message = (s = '') => {
    $('scanError').hidden = !s;
    txt('scanError', s);
    if (s) $('scanError').scrollIntoView({ block: 'nearest' });
  };
  function handle(fn) {
    return async () => {
      if (busy) return;
      busy = true;
      message();
      $('scanner').inert = true;
      try {
        await fn();
      } catch (e) {
        message(e.message);
      } finally {
        busy = false;
        $('scanner').inert = false;
      }
    };
  }
  const replace = () => !dirty || confirm('Replace decisions made since your last export?');
  addEventListener('beforeunload', (e) => {
    if (dirty) {
      e.preventDefault();
      e.returnValue = true;
    }
  });
  function preview(k) {
    $('draftText').value = samples[k];
    $('scanLocale').value = k;
    $('scanPanel').value = k === 'tr' ? 'tr' : 'us';
  }
  function toggle(edit) {
    $('scanSetup').hidden = !edit;
    $('scanWorkspace').hidden = edit;
    for (const id of ['restoreScan', 'exportScan', 'editScan']) $(id).disabled = edit;
    $('cancelScan').disabled = !ctx;
  }
  function setup() {
    message();
    if (ctx) {
      $('draftText').value = ctx.text;
      $('scanLocale').value = ctx.base.locale;
      $('scanPanel').value = ctx.key;
      custom = ctx.key === 'custom' ? ctx.raw : undefined;
      const prior = $('scanPanel').querySelector('[value="custom"]');
      if (prior && !custom) prior.remove();
      if (prior && custom) prior.textContent = ctx.panel.context;
    } else preview('tr');
    toggle(true);
    $('draftText').focus();
  }
  const run = handle(async () => {
    const key = selectedValue('scanPanel'),
      raw = key === 'custom' ? custom : inputs.get(key);
    const next = await prose.prepare(selectedValue('draftText'), selectedValue('scanLocale'), raw, replay);
    if (!replace()) return;
    ctx = { ...next, key, raw };
    state = prose.evaluate(
      ctx,
      ctx.rows.map(() => null),
      replay,
    );
    index = 0;
    dirty = false;
    $('scanFilter').value = 'all';
    toggle(false);
    render();
  });
  function open(i, focus = false) {
    index = i;
    message();
    render();
    if (focus) {
      $('scanToken').focus({ preventScroll: true });
      $('scanInspector').scrollIntoView({ block: 'nearest' });
    }
  }
  function render() {
    const { entries } = state.record;
    const pending = entries.filter((e) => !e.decision).length,
      bound = state.findings.length;
    const flagged = entries.filter((e) => e.result?.review).length;
    txt(
      'scanProgress',
      bound +
        ' checked · ' +
        flagged +
        ' flagged · ' +
        (entries.length - pending - bound) +
        ' skipped · ' +
        pending +
        ' pending',
    );
    $('comparePanel').disabled = !bound;
    $('briefOptions').hidden = !flagged;
    $('briefSave').disabled = false;
    txt(
      'scanOrigin',
      Object.values(samples).includes(ctx.text) ? 'Example text · Local only' : 'Local draft · No text sent',
    );
    $('nextPending').disabled = !pending;
    const nAlert = ctx.rows.filter((r, i) => warning(r) && !entries[i].decision).length;
    const nBlocked = ctx.rows.filter(
      (r, i) => !entries[i].decision && r.value === null && !r.alternative,
    ).length;
    $('scanSummary').replaceChildren(
      badge(nAlert + ' need attention', nAlert ? 'open' : 'supported'),
      el('small', nBlocked + ' require manual review'),
    );
    txt('scanLabel', ctx.base.locale.toUpperCase() + ' · ' + count(entries.length, 'number'));
    const doc = $('markedText'),
      reg = $('scanRows'),
      mode = selectedValue('scanFilter');
    const old = doc.scrollTop,
      scroll = reg.scrollTop;
    doc.lang = ctx.base.locale;
    doc.replaceChildren();
    reg.replaceChildren();
    let cursor = 0,
      offset = 0,
      line = 1;
    ctx.rows.forEach((r, i) => {
      while (line < r.line) {
        offset = ctx.text.indexOf('\n', offset) + 1;
        line++;
      }
      const { result: v, decision: d } = entries[i],
        cur = i === index;
      const action = !d ? 'pending' : v ? 'bound' : 'skip';
      const status = !d ? 'Pending' : v ? (v.review ? 'Flagged' : 'Checked') : 'Skipped';
      const mark = el('button', r.raw);
      mark.setAttribute('aria-current', String(cur));
      mark.setAttribute('aria-label', r.raw + ' · ' + status + ' · ' + (i + 1));
      mark.dataset.action = action;
      if (!d && warning(r)) {
        mark.dataset.caution = 'true';
        mark.title = explanations[warning(r)][0];
      }
      mark.onclick = () => open(i, true);
      doc.append(ctx.text.slice(cursor, offset + r.start), mark);
      cursor = offset + r.end;
      if (
        mode !== 'all' &&
        mode !== action &&
        !(mode === 'review' && v?.review) &&
        !(mode === 'caution' && warning(r) && !d)
      )
        return;
      const b = el('button', ''),
        info = el('span', r.raw);
      b.setAttribute('aria-current', String(cur));
      b.onclick = mark.onclick;
      info.append(
        el(
          'small',
          'L' +
            r.line +
            ' · ' +
            (v
              ? v.formula + ' ' + ops[d.op] + ' ' + v.threshold + ' · ' + v.unit
              : d
                ? d.skip
                : warning(r)
                  ? explanations[warning(r)][0]
                  : r.unit || 'Unit unconfirmed'),
        ),
      );
      b.append(info, badge(status, !d ? 'open' : v ? (v.review ? 'contradicted' : 'supported') : 'skip'));
      reg.append(b);
    });
    doc.append(ctx.text.slice(cursor));
    doc.scrollTop = old;
    reg.scrollTop = scroll;
    const highlight = doc.querySelector('[aria-current=true]');
    const rect = highlight.getBoundingClientRect(),
      frame = doc.getBoundingClientRect();
    if (rect.top < frame.top || rect.bottom > frame.bottom)
      doc.scrollTop += rect.top - frame.top - doc.clientHeight / 2;
    if (!reg.childElementCount) reg.append(el('p', 'No numbers match this filter.'));
    const r = ctx.rows[index],
      d = current().decision,
      res = current().result;
    txt(
      'scanLocation',
      index + 1 + ' / ' + entries.length + ' · Line ' + r.line + ' · Column ' + (r.start + 1),
    );
    $('prevNum').disabled = index === 0;
    $('nextNum').disabled = index === entries.length - 1;
    txt('scanToken', r.raw);
    txt('panelName', ctx.panel.context + ' · ' + ctx.panel.period);
    txt('panelDates', ctx.panel.published + ' → ' + ctx.panel.as_of);
    const formula = $('scanFormula');
    formula.replaceChildren(new Option('Choose a formula', ''));
    const seen = new Set();
    for (const c of ctx.panel.claims) {
      if (r.unit && c.unit !== r.unit) continue;
      const key = c.unit + ' ' + c.formula;
      if (seen.has(key) && c.id !== d?.claim) continue;
      seen.add(key);
      formula.add(new Option(c.formula + ' · ' + c.unit + ' · ' + c.subject, c.id));
    }
    formula.value = d?.claim || '';
    const alert = warning(r);
    $('scanCaution').hidden = !alert;
    if (alert) {
      txt('cautionTitle', explanations[alert][0]);
      txt(
        'cautionNote',
        explanations[alert][1] + (r.decline && alert !== 'decrease' ? ' ' + explanations.decrease[1] : ''),
      );
    }
    $('formatField').hidden = !r.alternative;
    const fmt = $('numberFormat');
    fmt.replaceChildren();
    if (r.value !== null)
      fmt.add(new Option(ctx.base.locale.toUpperCase() + ' · ' + r.value, ctx.base.locale));
    else fmt.add(new Option('Select a reading', ''));
    if (r.alternative)
      fmt.add(
        new Option(r.alternative.locale.toUpperCase() + ' · ' + r.alternative.value, r.alternative.locale),
      );
    fmt.value = d?.locale || (r.value === null ? '' : ctx.base.locale);
    $('directionField').hidden = !r.decline || (!r.alternative && r.value === null);
    $('direction').value = d?.direction || '';
    $('selection').hidden = (!r.alternative && r.value === null) || !seen.size;
    const suggested = prose.suggest(ctx, index);
    $('suggestBox').hidden = !suggested || !!d;
    if (suggested) {
      txt('suggestFormula', 'Use ' + suggested.formula + ' →');
      txt('suggestReason', 'Shared words · ' + suggested.overlap.join(', '));
      $('suggestFormula').onclick = () => {
        formula.value = suggested.id;
        formula.onchange();
        formula.focus();
      };
    }
    reading();
    $('scanOp').value = d?.op || r.hint;
    $('exportScan').disabled = false;
    txt(
      'scanHint',
      res
        ? 'Changes apply after you confirm again.'
        : r.hint
          ? 'Suggested comparison. Check it against the source text.'
          : 'Confirm the comparison and unit before replay.',
    );
    $('skipReason').value = d?.skip || '';
    $('resetNumber').hidden = !d;
    $('scanResult').hidden = !res;
    if (res) {
      txt('scanImpact', outcomes[res.impact][0] + ' · ' + count(res.flips, 'reversal'));
      const first = res.timeline[0].status;
      const lost = res.timeline.find((t) => t.status === 'contradicted');
      const missing = res.timeline.find((t) => t.status === 'insufficient_evidence');
      const isTR = ctx.base.locale === 'tr';
      $('scanLoss').lang = isTR ? 'tr' : 'en';
      txt(
        'scanLoss',
        first === 'contradicted'
          ? isTR
            ? 'İlk yayında veriyle çelişiyor.'
            : 'Contradicted at publication.'
          : first !== 'supported'
            ? isTR
              ? 'İlk yayın için kanıt yetersiz.'
              : 'Evidence missing at publication.'
            : lost
              ? (isTR ? 'İlk çelişki · ' : 'First contradiction · ') + lost.date
              : missing
                ? (isTR ? 'İlk kanıt boşluğu · ' : 'First evidence gap · ') + missing.date
                : isTR
                  ? 'Tüm sürümlerde destekleniyor.'
                  : 'Supported throughout.',
      );
      $('scanDates').replaceChildren(
        ...res.timeline.map((t) => {
          const div = el('div', '');
          div.append(
            el('span', t.date, 'mono'),
            el('b', t.value ?? '—'),
            badge(t.status.replaceAll('_', ' '), t.status),
          );
          if (t.reason) div.append(el('small', t.reason.replaceAll('_', ' ')));
          return div;
        }),
      );
    }
  }
  function change(d) {
    const next = choices();
    next[index] = d;
    try {
      const result = prose.evaluate(ctx, next, replay);
      if (!d || d.skip) $('scanResult').hidden = true;
      state = result;
      dirty = true;
      message();
      render();
    } catch (e) {
      message(e.message);
    }
  }
  function back() {
    $('scanner').hidden = true;
    $('explorer').hidden = false;
    $('scanStart').focus();
  }
  for (const [k, bytes] of inputs) {
    const p = JSON.parse(prose.decodeText(bytes));
    $('scanPanel').add(new Option(p.context + ' · ' + p.period, k));
  }
  $('scanStart').onclick = () => {
    $('explorer').hidden = true;
    $('scanner').hidden = false;
    $('scanTitle').focus({ preventScroll: true });
    scrollTo(0, 0);
    if (!ctx) {
      preview('tr');
      toggle(true);
      run();
    }
  };
  $('scanBack').onclick = back;
  document.querySelectorAll('.vb-bar a[href="#main"]').forEach((a) =>
    a.addEventListener('click', () => {
      if (!$('scanner').hidden) back();
    }),
  );
  $('nextPending').onclick = () => {
    for (let n = 1; n <= ctx.rows.length; n++) {
      const i = (index + n) % ctx.rows.length;
      if (!state.record.entries[i].decision) return open(i, true);
    }
  };
  $('nextNum').onclick = () => open(index + 1);
  $('prevNum').onclick = () => open(index - 1);
  $('scanFilter').onchange = () => render();
  function overrides() {
    const r = ctx.rows[index],
      fmt = selectedValue('numberFormat');
    return {
      ...(fmt && fmt !== ctx.base.locale ? { locale: fmt } : {}),
      ...(r.decline ? { direction: selectedValue('direction') } : {}),
    };
  }
  function reading() {
    const r = ctx.rows[index],
      d = overrides();
    const v = d.locale ? r.alternative.value : r.value;
    txt(
      'scanReading',
      v == null
        ? 'No confirmed reading.'
        : 'Parsed as ' +
            (d.direction === 'negative' ? '-' : '') +
            v +
            ' · ' +
            (r.unit || 'Confirm the unit') +
            ($('scanFormula').options.length === 1 ? ' · No matching formula in this panel.' : ''),
    );
  }
  $('numberFormat').onchange =
    $('direction').onchange =
    $('scanOp').onchange =
    $('scanFormula').onchange =
      () => {
        reading();
        const d = current().decision,
          o = overrides();
        const edited =
          !!d?.claim &&
          (d.op !== selectedValue('scanOp') ||
            d.claim !== selectedValue('scanFormula') ||
            o.locale !== d.locale ||
            o.direction !== d.direction);
        $('scanResult').hidden = edited || !current().result;
        $('briefSave').disabled = $('exportScan').disabled = edited;
        $('comparePanel').disabled = edited || !state.findings.length;
        if (d?.claim)
          txt(
            'scanHint',
            edited
              ? 'Unconfirmed changes. Confirm to replace the saved result or reselect the number to cancel.'
              : 'Changes apply after you confirm again.',
          );
      };
  $('bindNumber').onclick = () => {
    if (!selectedValue('scanFormula') || !selectedValue('scanOp'))
      return message('Choose a formula and comparison.');
    if (!selectedValue('numberFormat')) return message('Select a number format.');
    change({ claim: selectedValue('scanFormula'), op: selectedValue('scanOp'), ...overrides() });
  };
  $('skipNumber').onclick = () =>
    selectedValue('skipReason')
      ? change({ skip: selectedValue('skipReason') })
      : message('Choose a reason before skipping.');
  $('resetNumber').onclick = () => change(null);
  $('scanStudio').onclick = (e) => launch(e.currentTarget, { bytes: state.bytes, id: 'scan_' + index });
  $('sampleMixed').onclick = () => {
    $('draftText').value = samples.mixed;
    $('scanLocale').value = 'tr';
    $('scanPanel').value = 'us';
  };
  $('sampleTR').onclick = () => preview('tr');
  $('sampleEN').onclick = () => preview('en');
  $('editScan').onclick = setup;
  $('cancelScan').onclick = () => {
    message();
    toggle(false);
    render();
  };
  $('pasteDraft').onclick = () => {
    $('draftText').value = '';
    $('draftText').focus();
  };
  $('runScan').onclick = run;
  function pick(button, id, max, fn) {
    $(button).onclick = () => $(id).click();
    $(id).onchange = handle(async () => {
      const file = $(id).files[0];
      $(id).value = '';
      if (!file) return;
      if (file.size > max) throw Error('File exceeds size limit.');
      await fn(new Uint8Array(await file.arrayBuffer()));
    });
  }
  pick('loadDraft', 'draftFile', 131072, (b) => {
    $('draftText').value = prose.decodeText(b);
  });
  pick('loadPanel', 'panelFile', 1048576, (b) => {
    if (replay(b).version !== 2) throw Error('Use a v2 panel.');
    const p = JSON.parse(prose.decodeText(b));
    custom = b;
    $('scanPanel').querySelector('[value="custom"]')?.remove();
    $('scanPanel').add(new Option(p.context + ' · ' + p.period, 'custom'));
    $('scanPanel').value = 'custom';
  });
  pick('restoreScan', 'scanFile', 4194304, (b) => {
    const restored = prose.restore(ctx, prose.decodeText(b), replay);
    if (replace()) {
      state = restored;
      dirty = false;
      $('scanFilter').value = 'all';
      open(0);
    }
  });
  function download(name, type, text) {
    const a = el('a', '');
    a.download = name;
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }
  $('briefSave').onclick = () =>
    download('veribind-flagged.txt', 'text/plain;charset=utf-8', prose.brief(ctx, state.record));
  $('exportScan').onclick = () => {
    download('veribind-scan.json', 'application/json', JSON.stringify(state.record) + '\n');
    dirty = false;
  };
  /* COMPARISON */
})();
