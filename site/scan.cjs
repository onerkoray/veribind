// Shared by the offline dashboard and the Node verifier. Never infer a subject.
const prose = (() => {
  const encoder = new TextEncoder();
  const decodeText = (bytes) => new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const requireThat = (ok, msg) => {
    if (!ok) throw Error(msg);
  };
  const normalize = (s) => s.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const digest = async (bytes) =>
    Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (n) =>
      n.toString(16).padStart(2, '0'),
    ).join('');
  const scales = { bin: 3, thousand: 3, milyon: 6, million: 6, milyar: 9, billion: 9 };
  const ops = ['eq', 'gt', 'ge', 'lt', 'le'];
  const reasons = ['date', 'context', 'unsupported', 'other'];
  function decimal(s, lang, scale) {
    const tr = lang === 'tr';
    const valid = tr
      ? /^(?:0|[1-9]\d*|[1-9]\d{0,2}(?:\.\d{3})+)(?:,\d+)?$/
      : /^(?:0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)(?:\.\d+)?$/;
    if (!valid.test(s)) return null;
    const [whole, frac = ''] = s.replaceAll(tr ? '.' : ',', '').split(tr ? ',' : '.');
    const int = (whole + frac.slice(0, scale).padEnd(scale, '0')).replace(/^0+(?=\d)/, '');
    if (int.length > 18 || frac.length - scale > 9) return null;
    return int + (frac.length > scale ? '.' + frac.slice(scale) : '');
  }
  const lower = (s) => s.replaceAll('İ', 'i').toLowerCase();
  const months =
    /(?:^|\s)(?:ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık|january|february|march|april|may|june|july|august|september|october|november|december)(?:\s|$)/u;
  // Classify context before offering any exact threshold. Always retain the span.
  function caution(a, b, raw, unit) {
    if (
      /(?:https?:\/\/|www\.)[^\s]*$/i.test(a) ||
      /(?:^|\s)(?:page|table|figure|chapter|section|sayfa|bölüm|tablo|şekil)\s*$/u.test(a)
    )
      return 'reference';
    if (
      !unit &&
      (/^(?:\d{1,2}[./]){2}\d{4}$/.test(raw) ||
        (/^(?:19|20)\d{2}$/.test(raw) &&
          (/\b(?:in|since|during|for|from|until|year|quarter of|end of|first half of|second half of)$/.test(
            a,
          ) ||
            /^yıl/.test(b) ||
            months.test(
              a
                .split(/[\s,]+/)
                .filter(Boolean)
                .slice(-2)
                .join(' '),
            ) ||
            /^[-/]\d/.test(b))) ||
        (/^\d{1,2}$/.test(raw) && (months.test(b.split(/\s+/)[0]) || months.test(a.split(/\s+/).at(-1)))) ||
        /\d:$/.test(a) ||
        /^:\d/.test(b))
    )
      return 'date';
    if (
      /(?:^|\s)(?:yaklaşık|kabaca|neredeyse|tahminen|aşağı yukarı|about|around|approximately|roughly|nearly|almost|circa|close to|just under|just over)$/.test(
        a,
      ) ||
      /[~≈]$/.test(a) ||
      /^(?:civar|dolay|kadar|or so\b|approximately\b)/.test(b)
    )
      return 'approximate';
    if (
      (/(?:^|\s)(?:between|from)$/.test(a) && /^(?:and|to)\s+%?\d/.test(b)) ||
      /^(?:ile|to)\s+%?\d/.test(b) ||
      /(?:between\s+[\d.,]+%?\s+and|\d%?\s+(?:ile|to))$/.test(a) ||
      /^[-–—]\s*%?\d/.test(b) ||
      /\d%?\s*[-–—]$/.test(a)
    )
      return 'range';
    if (
      /(?:[$€£₺]|\b(?:usd|eur|gbp|try|tl))$/.test(a) ||
      /^(?:[$€£₺]|(?:lira|dolar|dollars?|usd|eur|euro|gbp|try|tl|sterlin)(?!\p{L}))/u.test(b)
    )
      return 'currency';
    return '';
  }
  function hint(a, b) {
    if (
      /(?:^|\s)(?:not|never|without) (?:at least|at most|no more than|no less than|up to|exactly)$/.test(a) ||
      /^(?:olmadı|değil|olarak açıklanmadı)/.test(b)
    )
      return '';
    const right = b.replace(/^['’](?:nin|nın|nun|nün|in|ın|un|ün|yı|yi|yu|yü|ı|i|u|ü)\s+/u, '');
    if (
      /(?:^|\s)(?:did not exceed|never exceeded|no more than|not more than|at most|en fazla|up to|≤|<=)$/.test(
        a,
      )
    )
      return 'le';
    if (
      /(?:^|\s)(?:did not fall below|never fell below|no less than|not less than|at least|en az|≥|>=)$/.test(
        a,
      )
    )
      return 'ge';
    if (
      /(?:^|\s)(?:not|never|neither|without)\b[^.,;!?]{0,28}$/.test(a) ||
      /^(?:değil|olmadı|olarak açıklanmadı|üzerinde değil|altında değil)/.test(right)
    )
      return '';
    if (/^(?:(?:eşiğini |seviyesini )?(?:aşmadı|geçmedi)|üzerine çıkmadı)/.test(right)) return 'le';
    if (/^altına (?:düşmedi|inmedi)/.test(right)) return 'ge';
    if (
      /(?:^|\s)(?:above|over|more than|higher than|greater than|exceeded|surpassed|>)$/.test(a) ||
      /^(?:(?:eşiğini |seviyesini )?(?:aştı|geçti)|üzerinde|üzerine çıktı|seviyesinin üzerinde|['’](?:dan|den|ten|tan) (?:fazla|yüksek))/.test(
        right,
      )
    )
      return 'gt';
    if (
      /(?:^|\s)(?:below|under|less than|lower than|fewer than|fell short of|<)$/.test(a) ||
      /^(?:eşiğinin altında|altında|altına (?:düştü|indi)|seviyesinin altında|['’](?:dan|den|ten|tan) (?:az|düşük))/.test(
        right,
      )
    )
      return 'lt';
    if (
      /(?:^|\s)(?:exactly|was|were|reached|matched|equaled|stood at|increased by|rose by|unchanged at|tam olarak|=)$/.test(
        a,
      ) ||
      /^(?:oldu|ulaştı|arttı|düzeyinde sabit|olarak açıklandı|olarak gerçekleşti)/.test(right)
    )
      return 'eq';
    return '';
  }
  // A single unambiguous subject match is a suggestion, never a binding.
  function suggest(ctx, i) {
    const row = ctx.rows[i];
    if (row.reason && !row.alternative) return null;
    const line = ctx.text.split('\n')[row.line - 1];
    const clause = lower(
      line
        .slice(Math.max(0, row.start - 180), row.start)
        .split(/[.!?;,\n]/)
        .pop(),
    );
    const tokens = new Set(clause.match(/\p{L}{3,}/gu) || []);
    const matches = new Map();
    for (const c of ctx.panel.claims) {
      if (row.unit && row.unit !== c.unit) continue;
      const subject = lower(c.subject).match(/\p{L}{3,}/gu) || [];
      const distinctive = subject.filter(
        (x) =>
          ![
            'the',
            'and',
            'was',
            'for',
            'bir',
            'ile',
            'growth',
            'rate',
            'artış',
            'artışı',
            'oranı',
            'real',
            'change',
          ].includes(x),
      );
      const overlap = [...new Set(distinctive.filter((x) => tokens.has(x)))];
      const rank = overlap.length + overlap.length / Math.max(1, distinctive.length);
      if (!overlap.length) continue;
      const key = c.formula + '|' + c.unit;
      if (!matches.has(key) || matches.get(key).rank < rank)
        matches.set(key, { id: c.id, formula: c.formula, overlap, rank });
    }
    const ranked = [...matches.values()].sort((a, b) => b.rank - a.rank);
    if (!ranked.length || ranked[0].rank === (ranked[1]?.rank || 0)) return null;
    return ranked[0];
  }
  function scan(input, lang) {
    requireThat(['en', 'tr'].includes(lang), 'Choose English or Turkish number formats.');
    const text = normalize(input);
    requireThat(
      !/[\u0000\ud800-\udfff\u202a-\u202e\u2066-\u2069]/u.test(text),
      'Remove invalid or bidirectional control characters.',
    );
    requireThat(encoder.encode(text).length <= 131072, 'Text exceeds 128 KiB.');
    const rows = [];
    const pattern =
      /([+−-]?)((?<![\p{L}\p{N}])yüzde[ \t\u00a0]+|%?)([+−-]?)(\d+(?:[.,]\d+)*)(?:[ \t\u00a0]*(percentage points?|yüzde puan|basis points?|baz puan|endeks puanı|index points?|bps|pp|percent|bin(?:lik|in|den|e|i)?|thousand|milyon(?:luk|un|dan|a|u)?|million|milyar(?:lık|ın|dan|a|ı)?|billion)(?![\p{L}\p{N}])|[ \t\u00a0]*(%))?/giu;
    for (const [i, line] of text.split('\n').entries()) {
      for (const m of line.matchAll(pattern)) {
        requireThat(rows.length < 100, 'Over 100 numbers. Split the bulletin into sections.');
        const [raw, pre, pct, sign, num, suffix, post] = m,
          start = m.index,
          end = start + raw.length;
        const before = line.slice(Math.max(0, start - 80), start),
          after = line.slice(end, end + 80);
        const word = (suffix || '').toLowerCase(),
          scale = scales[word.match(/^(bin|milyon|milyar)/)?.[0] || word] || 0;
        const unit =
          pct || post || word === 'percent'
            ? 'percent'
            : /^(pp|percentage|yüzde)/.test(word)
              ? 'pp'
              : /^(bps|basis|baz)/.test(word)
                ? 'bps'
                : /^(index|endeks)/.test(word)
                  ? 'index'
                  : scale
                    ? 'count'
                    : null;
        const a = lower(before)
            .replace(/[*_]+$/, '')
            .trimEnd(),
          b = lower(after)
            .replace(/^[*_]+/, '')
            .trimStart();
        const reason = caution(a, b, raw, unit);
        const foreign = lang === 'en' ? 'tr' : 'en';
        const signValue = (v) => (v !== null && /[-−]/.test(pre + sign) ? '-' + v : v);
        let value = signValue(decimal(num, lang, scale)),
          alt = signValue(decimal(num, foreign, scale));
        if (
          reason ||
          (pre && sign) ||
          (pct && (post || word)) ||
          /[\p{L}\p{N}.%+−–—/:-]$/u.test(before) ||
          /^(?:[\p{L}\p{N}%]|[-−–—/:]\d|[.,]\d)/u.test(after) ||
          /\d[ \u00a0\u202f]$/.test(before) ||
          /^[ \u00a0\u202f]\d/.test(after) ||
          /^(?:\s*(?:to\s+|[-–—]\s*)%?\d|\s+(?:trillion|trilyon|katrilyon|bn|mn|binde)(?!\p{L}))/iu.test(
            after,
          ) ||
          /\d%?\s*(?:[-–—]|to)\s*%?$/i.test(before) ||
          /(?:[$€£₺+−]|(?:^|\s)%)\s*$/iu.test(before) ||
          (/\s-\s*$/.test(before) && !/^\s*-\s+$/.test(before)) ||
          /^\s+(?:bin|milyon|milyar|trilyon|billion|million|thousand)\p{L}/iu.test(after) ||
          /(?:^|\s)(?:usd|eur|gbp|try|tl)\s*$/iu.test(before) ||
          /^\s*(?:[$€£₺]|(?:lira|dolar|dollars?|usd|eur|euro|gbp|try|tl|sterlin)(?!\p{L}))/iu.test(after) ||
          /^\s*(?:milyon|million|billion|bin|thousand|milyar|percentage points?|yüzde puan|basis points?|baz puan|pp|bps|percent|%)(?!\p{L})/iu.test(
            after,
          )
        )
          value = alt = null;
        const decline =
          !pre &&
          !sign &&
          (/(?:fell|decreased|declined|dropped|shrank|contracted) (?:by|at (?:an )?(?:annual )?rate of)(?: (?:more than|less than|at least|at most))?$/.test(
            a,
          ) ||
            /^(?:düştü|azaldı|geriledi|daraldı|düşüş|azalış)/.test(b));
        const alternative = alt !== null && alt !== value ? { locale: foreign, value: alt } : null;
        rows.push({
          line: i + 1,
          start,
          end,
          raw,
          value,
          unit,
          decline,
          hint: (value === null && !alternative) || decline ? '' : hint(a, b),
          reason: reason || (value === null ? (alternative ? 'locale' : 'format') : ''),
          alternative,
        });
      }
    }
    return rows;
  }
  async function prepare(input, lang, bytes, run) {
    const text = normalize(input),
      rows = scan(text, lang);
    requireThat(rows.length, 'No numeric candidates found.');
    requireThat(bytes.length <= 1048576, 'Panel exceeds 1 MiB.');
    const report = run(bytes);
    requireThat(report.version === 2, 'Use a v2 panel.');
    const panel = JSON.parse(decodeText(bytes));
    const base = {
      veribind_scan: 2,
      engine: report.engine,
      locale: lang,
      text_sha256: await digest(encoder.encode(text)),
      panel_sha256: await digest(bytes),
    };
    return { rows, text, panel, base };
  }
  function evaluate(ctx, choices, run) {
    requireThat(Array.isArray(choices) && choices.length === ctx.rows.length, 'Candidate list mismatch.');
    const claims = [];
    const entries = ctx.rows.map((r, i) => {
      const d = choices[i];
      const location = { line: r.line, start: r.start, end: r.end };
      if (d === null) return { ...location, decision: null };
      requireThat(d && typeof d === 'object' && !Array.isArray(d), 'Invalid decision.');
      if (reasons.includes(d.skip) && Object.keys(d).length === 1)
        return { ...location, decision: { skip: d.skip } };
      const alternate = Object.hasOwn(d, 'locale');
      const magnitude = alternate ? r.alternative?.value : r.value;
      const signed = Object.hasOwn(d, 'direction');
      requireThat(
        signed === r.decline && (!signed || ['negative', 'magnitude'].includes(d.direction)),
        'Confirm how the decrease is measured.',
      );
      const threshold = d.direction === 'negative' && magnitude != null ? '-' + magnitude : magnitude;
      if (alternate)
        requireThat(r.alternative && r.alternative.locale === d.locale, 'Invalid number format override.');
      const source = ctx.panel.claims.find((c) => c.id === d.claim);
      requireThat(
        source &&
          ops.includes(d.op) &&
          Object.keys(d).length === (alternate ? 3 : 2) + Number(signed) &&
          threshold != null,
        'Invalid binding.',
      );
      requireThat(!r.unit || source.unit === r.unit, 'Unit mismatch.');
      claims.push({
        ...source,
        id: 'scan_' + i,
        line: r.line,
        document: 'excerpt.txt',
        op: d.op,
        threshold,
      });
      return {
        ...location,
        decision: {
          claim: d.claim,
          op: d.op,
          ...(alternate ? { locale: d.locale } : {}),
          ...(signed ? { direction: d.direction } : {}),
        },
      };
    });
    let bytes = null,
      findings = [];
    if (claims.length) {
      bytes = encoder.encode(JSON.stringify({ ...ctx.panel, claims }));
      const report = run(bytes);
      findings = report.findings;
      requireThat(findings.length === claims.length, 'Incomplete replay.');
      for (const f of findings) {
        const entry = entries[Number(f.id.slice(5))];
        entry.result = {
          threshold: f.predicate.threshold,
          unit: f.predicate.unit,
          formula: f.predicate.formula,
          impact: f.impact,
          flips: f.flips,
          review: f.review,
          timeline: f.timeline.map(({ date, value, status, reason }) => ({
            date,
            value,
            status,
            reason: reason ?? null,
          })),
        };
      }
    }
    const record = { ...ctx.base, entries };
    requireThat(
      encoder.encode(JSON.stringify(record)).length < 4194304,
      'Record too large. Split this text into sections.',
    );
    return { record, bytes, findings };
  }
  function restore(ctx, raw, run) {
    requireThat(encoder.encode(raw).length <= 4194304, 'Record exceeds 4 MiB.');
    const record = JSON.parse(raw);
    const keys = (s) => s.replace(/"(?:[^"\\]|\\.)*"/g, '').split(':').length;
    requireThat(keys(raw) === keys(JSON.stringify(record)), 'Duplicate field.');
    for (const [k, v] of Object.entries(ctx.base)) requireThat(record?.[k] === v, 'Mismatch in ' + k);
    requireThat(
      Array.isArray(record.entries) && record.entries.length === ctx.rows.length,
      'Invalid entry count.',
    );
    const choices = record.entries.map((e) => e?.decision);
    const result = evaluate(ctx, choices, run);
    const ordered = (k, v) =>
      v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((x) => [x, v[x]]),
          )
        : v;
    requireThat(
      JSON.stringify(result.record, ordered) === JSON.stringify(record, ordered),
      'Results differ from replay.',
    );
    return result;
  }
  function brief(ctx, record) {
    const tr = record.locale === 'tr',
      lines = ctx.text.split('\n');
    const entries = record.entries,
      flagged = entries.filter((e) => e.result?.review);
    const counts = [
      entries.filter((e) => e.result).length,
      flagged.length,
      entries.filter((e) => e.decision?.skip).length,
      entries.filter((e) => !e.decision).length,
    ];
    const names = tr
      ? ['Kontrol edilen', 'İşaretlenen', 'Atlanan', 'Bekleyen']
      : ['Checked', 'Flagged', 'Skipped', 'Pending'];
    const states = tr
      ? { supported: 'Destekleniyor', contradicted: 'Çelişiyor', insufficient_evidence: 'Kanıt yetersiz' }
      : {
          supported: 'Supported',
          contradicted: 'Contradicted',
          insufficient_evidence: 'Insufficient evidence',
        };
    const symbols = { eq: '=', gt: '>', ge: '≥', lt: '<', le: '≤' };
    const result = [
      tr ? 'Veribind · Editör incelemesi' : 'Veribind · Editorial review',
      ctx.panel.context + ' · ' + ctx.panel.period + ' · ' + ctx.panel.published + ' → ' + ctx.panel.as_of,
      names.map((name, i) => name + ' ' + counts[i]).join(' · '),
      tr
        ? 'Yalnızca seçilen formüller incelendi. Yayın onayı verilmedi.'
        : 'Only selected formulas were checked. Publication approval is separate.',
      'SHA-256 · ' + (tr ? 'Metin' : 'Text') + ' · ' + record.text_sha256,
      'SHA-256 · Panel · ' + record.panel_sha256,
    ];
    let last = 0;
    for (const { line, start, end, decision, result: v } of flagged) {
      const source = lines[line - 1];
      if (last !== line) {
        result.push('', (tr ? 'Satır ' : 'Line ') + line, '  ' + source);
        last = line;
      }
      result.push(
        '',
        '  “' +
          source.slice(start, end) +
          '” · ' +
          v.formula +
          ' ' +
          symbols[decision.op] +
          ' ' +
          v.threshold +
          ' · ' +
          v.unit,
        '  ' + (tr ? 'Durum değişimi' : 'Reversals') + ' · ' + v.flips,
      );
      for (const t of v.timeline)
        result.push(
          '    ' +
            t.date +
            '   ' +
            (t.value ?? '—') +
            '   ' +
            states[t.status] +
            (t.reason ? ' · ' + t.reason : ''),
        );
    }
    return result.join('\n') + '\n';
  }
  return { suggest, prepare, scan, evaluate, restore, decodeText, normalize, brief };
})();
if (typeof module !== 'undefined') module.exports = prose;
