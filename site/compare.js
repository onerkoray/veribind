// Integrated inside the scanner closure so private drafts never enter global state.
const demo = JSON.parse(unpack('@@COMPARE_FILES@@'));
const captions = {
  lost: 'Lost support',
  recovered: 'Recovered',
  gap: 'Evidence gap',
  resolved: 'Evidence restored',
  contradiction: 'New contradiction',
  inputs: 'Inputs changed',
  number: 'Value only',
  unchanged: 'No change',
  evidence: 'Evidence changed',
};
const evidenceKinds = ['gap', 'resolved', 'contradiction', 'evidence'];
const unitText = { percent: '%', pp: ' pp', bps: ' bps', index: ' idx', count: '', scalar: '' };
const display = (v, item) => (v == null ? '—' : v + unitText[item.unit]);
const labelFor = (item) =>
  badge(
    captions[item.outcome],
    item.outcome === 'recovered' || item.outcome === 'resolved'
      ? 'supported'
      : item.attention
        ? 'contradicted'
        : 'clear',
  );
let comparison = null,
  focusItem;
const backToScan = () => comparison && !comparison.demo;
function leaveComparison(toScan) {
  $('comparison').hidden = true;
  $('explorer').hidden = !!toScan;
  $('scanner').hidden = !toScan;
  $('changeList').replaceChildren();
  $('changeHistory').replaceChildren();
  for (const id of [
    'changeQuote',
    'changeFormula',
    'changeHashes',
    'changePeriod',
    'changeStory',
    'changeSource',
  ])
    txt(id, '');
  comparison = focusItem = null;
  if (toScan) {
    $('scanTitle').focus({ preventScroll: true });
    if (!ctx) {
      preview('tr');
      toggle(true);
      run();
    }
  } else $('compareStart').focus({ preventScroll: true });
  scrollTo(0, 0);
}
function rowText(item) {
  const line = comparison.lines[item.line - 1];
  const start = Math.max(0, item.start - 102),
    end = Math.min(line.length, item.end + 94);
  return [
    (start ? '…' : '') + line.slice(start, item.start),
    line.slice(item.start, item.end),
    line.slice(item.end, end) + (end < line.length ? '…' : ''),
  ];
}
function details(item) {
  const points = item.points;
  const [left, v, right] = rowText(item);
  $('changeQuote').replaceChildren(left, el('mark', v), right);
  $('changeQuote').lang = comparison.report.locale;
  txt('changeSource', 'Line ' + item.line + ' · ' + count(item.flips, 'reversal'));
  txt('changeFormula', item.formula + ' ' + ops[item.decision.op] + ' ' + display(item.threshold, item));
  $('changeBadge').replaceChildren(labelFor(item));
  const first = item.transitions.find((t) => ['lost', 'contradiction', 'gap'].includes(t.change));
  const end = points.at(-1);
  const lastChange = item.transitions.filter((t) => ['recovered', 'resolved'].includes(t.change)).at(-1);
  let story;
  if (!item.transitions.length) story = 'No release affected the selected series in this interval.';
  else if (first) story = captions[first.change] + ' on ' + first.date + '.';
  else if (item.outcome === 'number')
    story =
      'The value moved while the statement stayed ' +
      (end.status === 'supported' ? 'supported.' : 'contradicted.');
  else if (item.outcome === 'inputs') story = 'The inputs changed. The formula returned the same value.';
  else if (lastChange) story = 'The baseline was ' + points[0].status.replaceAll('_', ' ') + '.';
  else story = 'No change to the calculated value or support status.';
  if (lastChange && end.status === 'supported')
    story +=
      (lastChange.change === 'resolved'
        ? ' Evidence supports the statement as of '
        : ' Support returned on ') +
      lastChange.date +
      '.';
  if (end.status === 'contradicted') story += ' The latest evidence contradicts this reading.';
  if (end.status === 'insufficient_evidence') story += ' The latest evidence is incomplete.';
  txt('changeStory', story);
  $('changeHistory').replaceChildren(
    ...points.map((p, i) => {
      const div = el('div', '');
      const value = el('b', display(p.value, item));
      if (p.exact) value.title = 'Exact · ' + p.exact;
      const context = i
        ? [
            p.sources.join(' + ').toUpperCase(),
            captions[item.transitions[i - 1].change],
            p.changed_inputs.join(', '),
          ]
        : ['Baseline', 'Evidence on ' + p.date];
      if (p.missing.length) context.push('Missing ' + p.missing.join(', '));
      else if (p.reason) context.push(p.reason.replaceAll('_', ' '));
      div.append(
        el('span', i ? p.date : comparison.report.from, 'mono'),
        value,
        badge(p.status.replaceAll('_', ' '), p.status),
        el('small', context.filter(Boolean).join(' · ')),
      );
      return div;
    }),
  );
  $('changeHistory').scrollTop = 0;
}
function changeList() {
  const mode = selectedValue('changeFilter');
  const rows = comparison.report.items.filter(
    (x) =>
      mode === 'all' ||
      (mode === 'attention'
        ? x.attention
        : mode === 'evidence'
          ? x.transitions.some((t) => evidenceKinds.includes(t.change))
          : x.outcome === mode),
  );
  if (!rows.includes(focusItem)) focusItem = rows[0];
  const list = $('changeList');
  list.replaceChildren(
    ...rows.map((item) => {
      const b = el('button', ''),
        head = el('span', '', 'row between');
      head.append(el('small', 'Line ' + item.line), labelFor(item));
      b.setAttribute('aria-current', String(focusItem === item));
      const line = el('strong', rowText(item).join(''));
      line.lang = comparison.report.locale;
      b.append(
        head,
        line,
        el(
          'small',
          display(item.points[0].value, item) +
            ' → ' +
            display(item.points.at(-1).value, item) +
            ' · ' +
            count(item.flips, 'reversal'),
        ),
      );
      b.onclick = () => {
        focusItem = item;
        for (const btn of list.children) btn.setAttribute('aria-current', String(btn === b));
        details(item);
        if (innerWidth < 851) $('changeDetail').scrollIntoView({ block: 'start' });
      };
      return b;
    }),
  );
  $('changeDetail').hidden = !rows.length;
  if (rows.length) details(focusItem);
  else list.append(el('p', 'No matches. Choose All checked to see every binding.'));
}
function showChanges(data, isDemo) {
  const { report: r, current } = data,
    c = r.counts;
  comparison = { ...data, demo: isDemo, lines: current.text.split('\n') };
  $('scanner').hidden = $('explorer').hidden = true;
  $('comparison').hidden = false;
  $('changeFilter').value = 'all';
  $('compareMine').hidden = $('switchExample').hidden = !isDemo;
  $('compareError').hidden = true;
  txt('switchExample', r.locale === 'en' ? 'Türkçe örnek' : 'English example');
  $('changeProof').open = false;
  txt('changeBack', isDemo ? '← Dashboard' : '← Scan text');
  txt('changeOrigin', isDemo ? 'Example · Local data' : 'Your draft · Local only');
  txt('changePeriod', current.panel.context + ' · ' + current.panel.period + ' · ' + r.from + ' → ' + r.to);
  txt(
    'attentionSummary',
    c.attention +
      ' of ' +
      count(c.bound, 'checked reading') +
      ' ' +
      (c.attention === 1 ? 'needs' : 'need') +
      ' attention · ' +
      count(c.reversals, 'reversal'),
  );
  txt('changeCoverage', c.changed + ' changed · ' + c.skipped + ' skipped · ' + c.pending + ' pending');
  txt('changeHashes', r.from + '\n' + r.previous_sha256 + '\n\n' + r.to + '\n' + r.updated_sha256);
  changeList();
  $('changeTitle').focus({ preventScroll: true });
  scrollTo(0, 0);
}
async function showExample(tr) {
  if (busy) return;
  busy = true;
  const parent = comparison ? 'comparison' : 'explorer';
  $(parent).inert = true;
  try {
    const prefix = tr ? 'tr-' : '';
    const x = await revisions.compare(
      tr ? samples.tr : unpack(demo['draft.txt']),
      tr ? 'tr' : 'en',
      decode(demo[prefix + 'previous.json']),
      unpack(demo[prefix + 'record.json']),
      inputs.get(tr ? 'tr' : 'us'),
      replay,
    );
    $(parent).inert = false;
    showChanges(x, true);
  } catch (e) {
    const alert = parent === 'comparison' ? 'compareError' : 'error';
    $(alert).hidden = false;
    txt(alert, e.message);
  } finally {
    busy = false;
    $(parent).inert = false;
  }
}
$('compareStart').onclick = () => showExample(false);
$('switchExample').onclick = () => showExample(comparison.report.locale === 'en');
$('changeFilter').onchange = changeList;
$('changeStudio').onclick = (e) =>
  launch(e.currentTarget, { bytes: comparison.updated.bytes, id: 'scan_' + focusItem.index });
$('changeBack').onclick = () => leaveComparison(backToScan());
$('compareMine').onclick = () => {
  leaveComparison(true);
  $('scanCompareHelp').open = true;
};
document.querySelectorAll('.vb-bar a[href="#main"]').forEach((a) =>
  a.addEventListener('click', () => {
    if (comparison) leaveComparison(false);
  }),
);
$('saveChanges').onclick = () =>
  download('veribind-changes.json', 'application/json', JSON.stringify(comparison.report) + '\n');
$('saveUpdated').onclick = () =>
  download('veribind-updated.json', 'application/json', JSON.stringify(comparison.updated.record) + '\n');
pick('comparePanel', 'compareFile', 1048576, async (bytes) => {
  const x = await revisions.compare(
    ctx.text,
    ctx.base.locale,
    ctx.raw,
    JSON.stringify(state.record),
    bytes,
    replay,
  );
  showChanges(x, false);
});
