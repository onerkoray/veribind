function measureProse(engine, cases, excerpts = []) {
  const assert = {
    ok(ok) {
      if (!ok) throw Error('Invalid corpus.');
    },
    equal(x, y) {
      if (x !== y) throw Error('Invalid case.');
    },
  };
  const rows = cases.trim().split('\n').slice(1);
  const output = { suite: 'prose-72.1', languages: {}, errors: [] };
  for (const lang of ['tr', 'en']) {
    let tp = 0,
      fp = 0,
      fn = 0,
      hits = 0,
      hints = 0,
      rejected = 0,
      controls = 0;
    for (const [n, row] of rows.entries()) {
      const fields = row.split('|');
      assert.equal(fields.length, 6);
      const [l, text, span, value, unit, op] = fields;
      assert.ok(['tr', 'en'].includes(l));
      if (l !== lang) continue;
      const found = engine.scan(text, l).filter((r) => r.value !== null);
      if (!span) {
        controls++;
        if (!found.length) rejected++;
        else output.errors.push([n + 2, 'control']);
        fp += found.length;
        continue;
      }
      assert.equal(text.split(span).length, 2);
      const match = found.find(
        (r) =>
          r.start === text.indexOf(span) &&
          r.end === text.indexOf(span) + span.length &&
          r.raw === span &&
          r.value === value &&
          (r.unit ?? '') === unit,
      );
      if (match) {
        tp++;
        fp += found.length - 1;
        if (match.hint) hints++;
        if (match.hint === op) hits++;
        else output.errors.push([n + 2, 'operator']);
      } else {
        fp += found.length;
        fn++;
        output.errors.push([n + 2, 'expression']);
      }
      if (found.length > 1) output.errors.push([n + 2, 'extra']);
    }
    output.languages[lang] = {
      tp,
      fp,
      fn,
      controls,
      rejected,
      hints,
      hits,
      precision: tp / (tp + fp) || 0,
      recall: tp / (tp + fn) || 0,
      exact_with_operator: hits / (tp + fn) || 0,
    };
  }
  const real = {
    passages: excerpts.length,
    expressions: 0,
    found: 0,
    extra: 0,
    operators: 0,
    correctOperators: 0,
    declineChecks: 0,
  };
  for (const x of excerpts) {
    const found = engine.scan(x.text, x.lang).filter((r) => r.value !== null);
    for (const [span, value, unit] of x.expressions) {
      assert.equal(x.text.split(span).length, 2);
      real.expressions++;
      const i = found.findIndex(
        (r) => r.raw === span && r.value === value && r.unit === unit && r.start === x.text.indexOf(span),
      );
      if (i < 0) continue;
      const [r] = found.splice(i, 1);
      real.found++;
      if (r.hint) {
        real.operators++;
        if (r.hint === 'eq') real.correctOperators++;
      }
      if (r.decline) real.declineChecks++;
    }
    real.extra += found.length;
  }
  output.excerpts = real;
  return output;
}
if (typeof module !== 'undefined') module.exports = measureProse;
