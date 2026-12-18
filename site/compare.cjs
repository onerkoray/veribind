// A revision can append observations or move the cutoff. It cannot rewrite the baseline.
const revisions = (() => {
  const scan = typeof module === 'undefined' ? prose : require('./scan.cjs');
  const stable = (key, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v;
  const same = (a, b) => JSON.stringify(a, stable) === JSON.stringify(b, stable);
  function invariant(ok, message) {
    if (!ok) throw Error(message);
  }
  function compatible(prior, next) {
    invariant(next.as_of > prior.as_of, 'Select a panel with a later as_of date.');
    const contract = ({ sources, as_of, ...fixed }) => ({
      ...fixed,
      sources: sources.map(({ releases, ...s }) => s),
    });
    invariant(
      same(contract(prior), contract(next)),
      'Period, publication, source, series or claim definitions changed. Start a new scan.',
    );
    prior.sources.forEach((s, i) => {
      const releases = next.sources[i].releases;
      invariant(
        same(s.releases, releases.slice(0, s.releases.length)),
        'Release history changed for ' + s.id + '. Start a new scan.',
      );
      invariant(
        releases.slice(s.releases.length).every((r) => r.date > prior.as_of),
        'Backdated release for ' + s.id + '. Start a new scan.',
      );
    });
  }
  function summarize(previous, latest, cutoff) {
    const history = latest.timeline.filter((t) => t.date <= cutoff);
    invariant(same(previous.timeline, history), 'Historical replay differs. Start a new scan.');
    const points = latest.timeline.slice(history.length - 1);
    const transitions = points.slice(1).map((t, i) => {
      const p = points[i];
      let change = 'unchanged';
      if (t.status !== p.status) {
        if (t.status === 'insufficient_evidence') change = 'gap';
        else if (p.status === 'insufficient_evidence')
          change = t.status === 'supported' ? 'resolved' : 'contradiction';
        else change = t.status === 'supported' ? 'recovered' : 'lost';
      } else if (t.exact !== p.exact) change = 'number';
      else if (t.reason !== p.reason || !same(t.missing, p.missing)) change = 'evidence';
      else if (t.changed_inputs.length) change = 'inputs';
      return { date: t.date, change };
    });
    const end = points.at(-1);
    const kinds = transitions.map((x) => x.change);
    const flips = kinds.filter((k) => k === 'lost' || k === 'recovered').length;
    const gap = points.some((t) => t.status === 'insufficient_evidence');
    let outcome = 'unchanged';
    if (end.status === 'insufficient_evidence' && (kinds.includes('gap') || kinds.includes('evidence')))
      outcome = 'gap';
    else if (end.status === 'contradicted' && (kinds.includes('lost') || kinds.includes('contradiction')))
      outcome = kinds.filter((k) => k === 'contradiction' || k === 'lost').at(-1);
    else if (end.status === 'supported' && points.some((t) => t.status === 'contradicted'))
      outcome = 'recovered';
    else if (gap && kinds.includes('resolved')) outcome = 'resolved';
    else if (kinds.includes('number')) outcome = 'number';
    else if (kinds.includes('inputs')) outcome = 'inputs';
    const point = (t) => ({
      date: t.date,
      value: t.value,
      exact: t.exact,
      status: t.status,
      reason: t.reason,
      changed_inputs: t.changed_inputs,
      sources: t.events,
      missing: t.missing,
    });
    return {
      outcome,
      flips,
      attention: points.some((t) => t.status !== 'supported'),
      points: points.map(point),
      transitions,
    };
  }
  async function compare(text, locale, before, raw, after, replay) {
    const old = await scan.prepare(text, locale, before, replay);
    const previous = scan.restore(old, raw, replay);
    invariant(previous.findings.length, 'Confirm at least one number before comparing releases.');
    const current = await scan.prepare(text, locale, after, replay);
    compatible(old.panel, current.panel);
    const updated = scan.evaluate(
      current,
      previous.record.entries.map((e) => e.decision),
      replay,
    );
    const items = updated.findings.map((f, i) => {
      const index = Number(f.id.slice(5)),
        entry = updated.record.entries[index];
      invariant(previous.findings[i].id === f.id, 'Changed binding order.');
      const { line, start, end, decision } = entry;
      const { formula, unit, threshold } = f.predicate;
      return {
        index,
        line,
        start,
        end,
        decision,
        formula,
        unit,
        threshold,
        ...summarize(previous.findings[i], f, old.panel.as_of),
      };
    });
    const pending = updated.record.entries.filter((e) => e.decision === null).length;
    const counts = {
      bound: items.length,
      pending,
      skipped: current.rows.length - items.length - pending,
      changed: items.filter((x) => x.outcome !== 'unchanged').length,
      attention: items.filter((x) => x.attention).length,
      reversals: items.reduce((n, x) => n + x.flips, 0),
    };
    const report = {
      veribind_comparison: 1,
      engine: old.base.engine,
      locale,
      text_sha256: old.base.text_sha256,
      from: old.panel.as_of,
      to: current.panel.as_of,
      previous_sha256: old.base.panel_sha256,
      updated_sha256: current.base.panel_sha256,
      counts,
      items,
    };
    return { report, updated, current };
  }
  return { compare };
})();
if (typeof module !== 'undefined') module.exports = revisions;
