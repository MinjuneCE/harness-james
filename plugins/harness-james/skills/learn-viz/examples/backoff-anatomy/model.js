const MODEL = {
  P: { base: 1, factor: 2, cap: 32, maxRetries: 6 },
  SAMPLES: [0.44, 1.96, 1.44, 5.12, 9.87, 20.30, 13.76, 27.84],
  SENT_AT: 2.4,

  raw(n) { return MODEL.P.base * MODEL.P.factor ** n; },
  ceiling(n) { return Math.min(MODEL.P.cap, MODEL.raw(n)); },
  waitFor(n, ra, samples) {
    const s = (samples || MODEL.SAMPLES)[n];
    const r = ra || 0;
    return { raw: MODEL.raw(n), ceil: MODEL.ceiling(n), sample: s, wait: Math.max(r, s), lifted: r > s };
  },
  f2(x) { return (Math.round(x * 100) / 100).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1'); },
  sup(n) { return String(n).split('').map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]).join(''); },
  rng(a) {
    return () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  },

  vars(s) {
    const w2 = MODEL.waitFor(2, s.ra, s.samples);
    return { wait2: MODEL.f2(w2.wait), t: (MODEL.SENT_AT + w2.wait).toFixed(2) };
  },

  readout(s) {
    const n = s.n;
    const w = MODEL.waitFor(n, s.ra, s.samples);
    const f2 = MODEL.f2;
    return {
      rows: [
        { piece: 'pow', code: `base × 2ⁿ = ${MODEL.P.base} × 2${MODEL.sup(n)}`, value: `${f2(w.raw)}초` },
        { piece: 'min', code: `min(cap, ${f2(w.raw)}) = min(${MODEL.P.cap}, ${f2(w.raw)})`, value: `${f2(w.ceil)}초` },
        { piece: 'random', code: `random(0, ${f2(w.ceil)})`, value: `${f2(w.sample)}초 ${s.samples ? '(새 표본)' : '(표본)'}` },
        s.ra > 0
          ? { piece: 'max', code: `max(Retry-After, ${f2(w.sample)}) = max(${s.ra}, ${f2(w.sample)})`, value: `${f2(w.wait)}초` }
          : { piece: 'max', code: 'Retry-After 없음 → 계산값 그대로', value: `${f2(w.wait)}초` },
      ],
      total: { text: `n=${n}일 때 기다림${n >= MODEL.P.maxRetries ? ' · 최대 재시도 6번이면 여기 오기 전에 포기해요' : ''}`, value: `${f2(w.wait)}초` },
    };
  },

  act(id, s) {
    if (id !== 'reroll') return {};
    const seed = s.seed || 7;
    const r = MODEL.rng(seed);
    const samples = MODEL.SAMPLES.map((_, n) => Math.round(r() * MODEL.ceiling(n) * 100) / 100);
    return { samples, seed: seed + 1, cloudSeed: (s.cloudSeed || 11) + 1 };
  },

  chart(g, s) {
    const { W, H, el } = g;
    const P = MODEL.P;
    const f2 = MODEL.f2;
    const m = { l: 40, r: 58, t: 14, b: 34 };
    const iw = W - m.l - m.r;
    const ih = H - m.t - m.b;
    const YMAX = 128;
    const cols = 8;
    const cw = iw / cols;
    const xs = (n) => m.l + cw * (n + 0.5);
    const ys = (v) => m.t + ih - Math.sqrt(Math.max(0, v) / YMAX) * ih;
    const W_ = (n) => MODEL.waitFor(n, s.ra, s.samples);
    let o = '<g>';
    for (const t of [0, 1, 2, 4, 8, 16, 32, 64, 128]) {
      o += el('line', { class: 'grid', x1: m.l, x2: m.l + iw, y1: ys(t), y2: ys(t) });
      o += el('text', { x: m.l - 6, y: ys(t) + 4, 'text-anchor': 'end' }, t === 1 ? '' : `${t}${t === 128 ? '초' : ''}`);
    }
    o += el('rect', { x: m.l + cw * P.maxRetries, y: m.t, width: cw * (cols - P.maxRetries), height: ih, fill: 'var(--giveup)', opacity: 0.1 });
    o += el('text', { x: m.l + cw * (P.maxRetries + 1), y: m.t + ih - 6, 'text-anchor': 'middle' }, '재시도 6번 넘음');
    o += el('rect', { x: m.l + cw * s.n, y: m.t, width: cw, height: ih, fill: 'var(--accent)', opacity: 0.08 });
    for (let n = 0; n < cols; n += 1) o += el('text', { x: xs(n), y: H - 16, 'text-anchor': 'middle', class: n === s.n ? 'lbl' : null }, String(n));
    o += el('text', { x: m.l + iw, y: H - 2, 'text-anchor': 'end' }, 'n (지금까지 실패한 횟수)');
    o += '</g>';

    let band = `M${xs(0)},${ys(0)}`;
    for (let n = 0; n < cols; n += 1) band += `L${xs(n)},${ys(MODEL.ceiling(n))}`;
    band += `L${xs(cols - 1)},${ys(0)}Z`;
    let cloud = '';
    const rnd = MODEL.rng(s.cloudSeed || 11);
    for (let n = 0; n < cols; n += 1) for (let k = 0; k < 18; k += 1) {
      const v = rnd() * MODEL.ceiling(n);
      const dx = (rnd() - 0.5) * cw * 0.5;
      cloud += el('circle', { cx: xs(n) + dx, cy: ys(v), r: 1.8, fill: 'var(--s2)', opacity: 0.45 });
    }
    o += el('g', { 'data-focus': 'random' }, el('path', { d: band, fill: 'var(--s2)', opacity: 0.16 }) + cloud);

    let pw = '';
    let pdots = '';
    for (let n = 0; n < cols; n += 1) {
      pw += `${n ? 'L' : 'M'}${xs(n)},${ys(MODEL.raw(n))}`;
      pdots += el('circle', { cx: xs(n), cy: ys(MODEL.raw(n)), r: 3, fill: 'var(--surface)', stroke: 'var(--s1)', 'stroke-width': 1.5 });
    }
    const powOn = s.piece === 'pow';
    o += el('g', { 'data-focus': 'pow' }, el('path', { d: pw, fill: 'none', stroke: 'var(--s1)', 'stroke-width': 2, 'stroke-dasharray': powOn ? null : '4 4', opacity: powOn ? 1 : 0.6 }) + pdots);
    o += el('g', { 'data-focus-label': 'pow', class: 'lbl' }, el('text', { x: xs(7) + 8, y: ys(128) + 4 }, '128') + el('text', { x: xs(6) + 8, y: ys(64) + 4 }, '64'));

    let mn = '';
    for (let n = 0; n < cols; n += 1) mn += `${n ? 'L' : 'M'}${xs(n)},${ys(MODEL.ceiling(n))}`;
    o += el('g', { 'data-focus': 'min random' }, el('path', { d: mn, fill: 'none', stroke: 'var(--s1)', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));
    o += el('g', { 'data-focus': 'min' },
      el('line', { x1: m.l, x2: m.l + iw, y1: ys(P.cap), y2: ys(P.cap), stroke: 'var(--muted)', 'stroke-width': 1.5, 'stroke-dasharray': '2 3' })
      + el('text', { x: m.l + iw + 4, y: ys(P.cap) + 4 }, `cap ${P.cap}`)
      + el('circle', { cx: xs(5), cy: ys(32), r: 5, fill: 'none', stroke: 'var(--text)', 'stroke-width': 1.5 }));
    o += el('g', { 'data-focus-label': 'min', class: 'lbl' }, el('text', { x: xs(5), y: ys(32) - 10, 'text-anchor': 'middle' }, '여기서 꺾임'));
    o += el('g', { 'data-focus': 'base' }, el('circle', { cx: xs(0), cy: ys(P.base), r: 6, fill: 'var(--s1)', stroke: 'var(--surface)', 'stroke-width': 2 }));
    o += el('g', { 'data-focus-label': 'base', class: 'lbl' }, el('text', { x: xs(0) + 10, y: ys(P.base) - 8 }, `base = ${P.base}초`));

    o += el('defs', {}, el('marker', { id: 'anat-arr', viewBox: '0 0 10 10', refX: 5, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' }, el('path', { d: 'M0,0 L10,5 L0,10 z', fill: 'var(--text)' })));
    if (s.ra > 0) {
      let lift = '';
      for (let n = 0; n < cols; n += 1) {
        const w = W_(n);
        if (w.lifted) lift += el('path', { d: `M${xs(n)},${ys(w.sample) - 4}L${xs(n)},${ys(s.ra) + 6}`, stroke: 'var(--text)', 'stroke-width': 1.5, 'marker-end': 'url(#anat-arr)' });
      }
      o += el('g', { 'data-focus': 'max' },
        el('line', { x1: m.l, x2: m.l + iw, y1: ys(s.ra), y2: ys(s.ra), stroke: 'var(--text)', 'stroke-width': 2 })
        + el('text', { x: m.l + iw + 4, y: ys(s.ra) + 4 }, `RA ${s.ra}`) + lift);
    }
    let pts = '';
    for (let n = 0; n < cols; n += 1) {
      const w = W_(n);
      pts += el('circle', { cx: xs(n), cy: ys(w.sample), r: n === s.n ? 6 : 4.5, fill: 'var(--s2)', stroke: 'var(--surface)', 'stroke-width': 2 });
      if (w.lifted) pts += el('circle', { cx: xs(n), cy: ys(w.wait), r: 5, fill: 'var(--surface)', stroke: 'var(--s2)', 'stroke-width': 2.5 });
    }
    o += el('g', { 'data-focus': 'random max' }, pts);
    const wn = W_(s.n);
    o += el('text', { class: 'lbl', x: xs(s.n), y: ys(wn.wait) - 11, 'text-anchor': 'middle' }, `${f2(wn.wait)}초`);
    for (let n = 0; n < cols; n += 1) {
      const w = W_(n);
      const tip = `n=${n}\nbase×2ⁿ ${f2(w.raw)} · min(cap) ${f2(w.ceil)}\nrandom 표본 ${f2(w.sample)}${s.ra ? ` · max(RA ${s.ra})` : ''} → ${f2(w.wait)}초${n >= P.maxRetries ? '\n최대 재시도 6번이면 오지 않는 자리' : ''}\n누르면 n을 이 값으로`;
      o += el('rect', { x: m.l + cw * n, y: m.t, width: cw, height: ih, fill: 'transparent', 'data-set': `n=${n}`, 'data-tip': tip });
    }
    const legend = [
      { label: 'base × 2ⁿ', kind: 'dash', color: 'var(--s1)' },
      { label: 'min(cap, …)', kind: 'thick', color: 'var(--s1)' },
      { label: 'random 띠', kind: 'band', color: 'var(--s2)' },
      { label: s.samples ? '새 표본' : '표본(③과 같은 값)', kind: 'dot', color: 'var(--s2)' },
    ];
    if (s.ra) legend.push({ label: 'Retry-After 바닥', kind: 'line', color: 'var(--text)' });
    return { svg: o, legend };
  },

  checks() {
    const w = (n, ra) => MODEL.waitFor(n, ra).wait;
    return [
      { name: '표본 n=0..5', want: [0.44, 1.96, 1.44, 5.12, 9.87, 20.30], got: MODEL.SAMPLES.slice(0, 6) },
      { name: '표본은 모두 0과 상한 사이', want: true, got: MODEL.SAMPLES.every((v, n) => v >= 0 && v <= MODEL.ceiling(n)) },
      { name: 'n=2 상한 min(32, 1×2²)', want: 4, got: MODEL.ceiling(2) },
      { name: 'n=2 대기 max(2, 1.44)', want: 2, got: w(2, 2) },
      { name: '요청 4를 보내는 때 t', want: 4.4, got: MODEL.SENT_AT + w(2, 2), tol: 1e-9 },
      { name: 'Retry-After가 없으면 n=2 대기는 표본 그대로', want: 1.44, got: w(2, 0) },
      { name: 'Retry-After 10이면 n=2 대기 10', want: 10, got: w(2, 10) },
      { name: 'n=5부터 상한이 cap 32에서 멈춤', want: [32, 32, 32], got: [5, 6, 7].map(MODEL.ceiling) },
      { name: '페이지 글의 {{wait2}}와 {{t}}', want: { wait2: '2', t: '4.40' }, got: MODEL.vars({ ra: 2 }) },
    ];
  },
};
