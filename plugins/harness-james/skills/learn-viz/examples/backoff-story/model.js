// ---- shared retry simulation: copy this block unchanged into every page that shows load numbers ----
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const SCENARIOS = {
  outage: { label: '서버 3초 멈춤', clients: 200, spreadSec: 0.5, downSec: 3, capacityPerSec: 40 },
  normal: { label: '평소', clients: 40, spreadSec: 2, downSec: 0, capacityPerSec: 40 },
  burst:  { label: '순간 폭주', clients: 400, spreadSec: 0.5, downSec: 0, capacityPerSec: 40 },
};
const BASE_PARAMS = { base: 1, factor: 2, cap: 32, maxRetries: 6, jitter: 'none' };
const POLICIES = {
  fixed:  { label: '고정 간격',          params: { ...BASE_PARAMS, factor: 1 } },
  exp:    { label: '지수 백오프',        params: { ...BASE_PARAMS } },
  jitter: { label: '지수 백오프 + 지터', params: { ...BASE_PARAMS, jitter: 'full' } },
};
function backoffWait(n, p, rnd) {
  const ceil = Math.min(p.cap, p.base * Math.pow(p.factor, n));
  if (p.jitter === 'full') return rnd() * ceil;
  if (p.jitter === 'equal') return ceil / 2 + rnd() * (ceil / 2);
  return ceil;
}
function simulate(scenario, params, opts = {}) {
  const tickSec = opts.tickSec ?? 0.1, horizonSec = opts.horizonSec ?? 70, seed = opts.seed ?? 42;
  const rnd = mulberry32(seed);
  const nTicks = Math.round(horizonSec / tickSec);
  const capPerTick = scenario.capacityPerSec * tickSec;
  const clients = Array.from({ length: scenario.clients }, (_, id) => ({ id, next: rnd() * scenario.spreadSec, fails: 0, state: 'waiting', doneAt: null }));
  const load = new Array(nTicks).fill(0), okT = new Array(nTicks).fill(0), failT = new Array(nTicks).fill(0), giveupT = new Array(nTicks).fill(0);
  const events = []; // { t, id, result: 'ok' | 'fail' | 'giveup', code, wait }
  let credit = 0;
  for (let k = 0; k < nTicks; k++) {
    const t0 = k * tickSec, t1 = t0 + tickSec;
    const arriving = clients.filter((c) => c.state === 'waiting' && c.next < t1).sort((a, b) => a.next - b.next);
    const up = t0 >= scenario.downSec;
    let budget = 0;
    if (up) { credit += capPerTick; budget = Math.floor(credit + 1e-9); credit -= budget; } else { credit = 0; }
    load[k] = arriving.length;
    for (const c of arriving) {
      const at = Math.max(c.next, t0);
      if (up && budget > 0) {
        budget--; c.state = 'done'; c.doneAt = at; okT[k]++;
        events.push({ t: at, id: c.id, result: 'ok', code: 200 });
        continue;
      }
      const code = up ? 429 : 503;
      if (c.fails >= params.maxRetries) {
        c.state = 'gaveup'; giveupT[k]++; failT[k]++;
        events.push({ t: at, id: c.id, result: 'giveup', code });
        continue;
      }
      const wait = backoffWait(c.fails, params, rnd);
      c.fails++; c.next = at + wait; failT[k]++;
      events.push({ t: at, id: c.id, result: 'fail', code, wait });
    }
  }
  const served = clients.filter((c) => c.state === 'done');
  const doneTimes = served.map((c) => c.doneAt).sort((a, b) => a - b);
  // busiest 1-second window, overall and after the server is back up
  let peakPerSec = 0, peakAfterUpPerSec = 0;
  const w = Math.round(1 / tickSec), upTick = Math.ceil(scenario.downSec / tickSec - 1e-9);
  for (let k = 0; k + w <= nTicks; k++) {
    let s = 0; for (let j = k; j < k + w; j++) s += load[j];
    peakPerSec = Math.max(peakPerSec, s);
    if (k >= upTick) peakAfterUpPerSec = Math.max(peakAfterUpPerSec, s);
  }
  const calls = load.reduce((a, b) => a + b, 0);
  const pct = (q) => (doneTimes.length ? doneTimes[Math.min(doneTimes.length - 1, Math.floor(q * (doneTimes.length - 1)))] : null);
  return {
    tickSec, load, ok: okT, fail: failT, giveup: giveupT, events,
    metrics: {
      clients: scenario.clients, calls, served: served.length, gaveUp: clients.filter((c) => c.state === 'gaveup').length,
      stillWaiting: clients.filter((c) => c.state === 'waiting').length,
      wasted: calls - served.length, peakPerSec, peakAfterUpPerSec, capacityPerSec: scenario.capacityPerSec,
      p50DoneSec: pct(0.5), lastDoneSec: doneTimes.length ? doneTimes[doneTimes.length - 1] : null,
    },
  };
}
// ---- end of shared block ----

// ---- story drawing for the backoff example (uses the shared block above unchanged) ----
const MODEL = (() => {
  const SC = SCENARIOS.outage;
  const SECS = 70;
  const YMAX = 400;
  const SERIES = { fixed: 1, exp: 2, jitter: 3 };
  const COLS = 25;
  const CELL = 16;

  function perSec(arr, tick) {
    const per = Math.round(1 / tick);
    const out = [];
    for (let i = 0; i < SECS; i++) { let s = 0; for (let j = i * per; j < (i + 1) * per; j++) s += arr[j] || 0; out.push(s); }
    return out;
  }
  function prep(key) {
    const r = simulate(SC, POLICIES[key].params);
    const byClient = Array.from({ length: SC.clients }, () => []);
    r.events.forEach((e) => byClient[e.id].push(e));
    const prefix = [0];
    r.load.forEach((v, i) => prefix.push(prefix[i] + v));
    const lastT = r.events.reduce((m, e) => Math.max(m, e.t), 0);
    return {
      key, label: POLICIES[key].label, r, byClient, prefix, lastT,
      load: perSec(r.load, r.tickSec), ok: perSec(r.ok, r.tickSec), fail: perSec(r.fail, r.tickSec), giveup: perSec(r.giveup, r.tickSec),
    };
  }
  let cache = null;
  const runs = () => cache || (cache = { fixed: prep('fixed'), exp: prep('exp'), jitter: prep('jitter') });
  const firstBars = () => { const a = new Array(SECS).fill(0); a[0] = SC.clients; return a; };
  const policyOf = (n, c) => (n === 1 || n === 2 ? 'fixed' : n === 3 ? 'exp' : n === 4 ? (c.jitter ? 'jitter' : 'exp') : null);

  function value(path) {
    const [k, f] = path.split('.');
    if (k === 'normal') return simulate(SCENARIOS.normal, POLICIES.fixed.params).metrics[f];
    if (f === 'firstSec') return runs()[k].load[0];
    return runs()[k].r.metrics[f];
  }
  const EXPECTED = [
    ['고정 간격 성공', 'fixed.served', 80], ['고정 간격 포기', 'fixed.gaveUp', 120], ['고정 간격 총 호출', 'fixed.calls', 1280],
    ['고정 간격 돌아온 뒤 최대 부하', 'fixed.peakAfterUpPerSec', 200], ['고정 간격 마지막 성공(초)', 'fixed.lastDoneSec', 6.4],
    ['지수 백오프 성공', 'exp.served', 100], ['지수 백오프 포기', 'exp.gaveUp', 100], ['지수 백오프 총 호출', 'exp.calls', 1200],
    ['지수 백오프 돌아온 뒤 최대 부하', 'exp.peakAfterUpPerSec', 200], ['지수 백오프 마지막 성공(초)', 'exp.lastDoneSec', 63.4],
    ['지터 성공', 'jitter.served', 199], ['지터 포기', 'jitter.gaveUp', 1], ['지터 총 호출', 'jitter.calls', 915],
    ['지터 돌아온 뒤 최대 부하', 'jitter.peakAfterUpPerSec', 75], ['지터 마지막 성공(초)', 'jitter.lastDoneSec', 21.9],
    ['지터 첫 1초 호출', 'jitter.firstSec', 384],
    ['평소 성공', 'normal.served', 40], ['평소 총 호출', 'normal.calls', 40],
  ];

  const V = {};
  const cur = { key: '', T: -1, n: 0, run: null };
  let geo = null;
  const xs = (s) => geo.M.l + (s / SECS) * geo.PW;
  const ys = (v) => geo.M.t + geo.PH - (v / YMAX) * geo.PH;

  function buildChart(h) {
    const nar = h.small;
    const W = nar ? 360 : 640;
    const H = nar ? 230 : 262;
    const M = nar ? { l: 32, r: 6, t: 40, b: 26 } : { l: 44, r: 14, t: 44, b: 30 };
    geo = { W, H, M, PW: W - M.l - M.r, PH: H - M.t - M.b, nar };
    geo.bw = geo.PW / SECS;
    const c = h.clear(V.chart);
    c.setAttribute('viewBox', `0 0 ${W} ${H}`);
    h.svg('rect', { class: 'st-band', x: xs(0), y: M.t, width: xs(SC.downSec) - xs(0), height: geo.PH }, c);
    const g = h.svg('g', { class: 'st-grid' }, c);
    [0, 100, 200, 300, 400].forEach((v) => {
      h.svg('line', { x1: M.l, x2: W - M.r, y1: ys(v), y2: ys(v) }, g);
      h.svg('text', { x: M.l - 5, y: ys(v) + 4, 'text-anchor': 'end', text: v }, c);
    });
    (nar ? [0, 20, 40, 60, 70] : [0, 10, 20, 30, 40, 50, 60, 70]).forEach((s) => {
      h.svg('text', { x: xs(s), y: H - M.b + 16, 'text-anchor': s === 0 ? 'start' : s === SECS ? 'end' : 'middle', text: s === SECS ? `${SECS}초` : s }, c);
    });
    h.svg('text', { x: M.l - 5, y: M.t - 10, 'text-anchor': 'end', text: '호출/초' }, c);
    h.svg('text', { x: xs(SC.downSec) + 4, y: M.t + 12, text: `← 서버 멈춤 0–${SC.downSec}초` }, c);
    const gb = h.svg('g', {}, c);
    V.bars = [];
    for (let i = 0; i < SECS; i++) {
      V.bars.push(h.svg('rect', { class: 'st-bar', x: xs(i) + (nar ? 0.5 : 1), width: Math.max(1, geo.bw - (nar ? 1 : 2)), y: ys(0), height: 0, rx: nar ? 1 : 1.5 }, gb));
    }
    h.svg('line', { class: 'st-axis', x1: M.l, x2: W - M.r, y1: ys(0), y2: ys(0) }, c);
    h.svg('line', { class: 'st-ref', x1: M.l, x2: W - M.r, y1: ys(SC.capacityPerSec), y2: ys(SC.capacityPerSec) }, c);
    h.svg('text', { x: W - M.r, y: ys(SC.capacityPerSec) - 6, 'text-anchor': 'end', text: `처리량 ${SC.capacityPerSec}/초` }, c);
    V.label = h.svg('text', { class: 't-strong', x: 0, y: 14 }, c);
    V.now = h.svg('g', { class: 'st-now' }, c);
    V.nowLine = h.svg('line', { x1: xs(0), x2: xs(0), y1: M.t - 4, y2: ys(0) }, V.now);
    V.nowText = h.svg('text', { x: xs(0), y: M.t - 8, 'text-anchor': 'middle' }, V.now);
    const gh = h.svg('g', {}, c);
    for (let i = 0; i < SECS; i++) h.svg('rect', { class: 'st-hit', x: xs(i), y: M.t, width: geo.bw, height: geo.PH, 'data-i': i }, gh);
  }

  function buildWait(h) {
    const nar = h.small;
    const P = BASE_PARAMS;
    const NMAX = 6;
    const WY = 64;
    const ceilOf = (n) => Math.min(P.cap, P.base * Math.pow(P.factor, n));
    const WW = nar ? 360 : 640;
    const WH = nar ? 210 : 260;
    const WM = nar ? { l: 30, r: 74, t: 20, b: 30 } : { l: 44, r: 96, t: 22, b: 34 };
    const wx = (n) => WM.l + (n / NMAX) * (WW - WM.l - WM.r);
    const wy = (v) => WM.t + (WH - WM.t - WM.b) * (1 - v / WY);
    const w = h.clear(V.wait);
    w.setAttribute('viewBox', `0 0 ${WW} ${WH}`);
    const g = h.svg('g', { class: 'st-grid' }, w);
    [0, 16, 32, 48, 64].forEach((v) => {
      h.svg('line', { x1: WM.l, x2: WW - WM.r, y1: wy(v), y2: wy(v) }, g);
      h.svg('text', { x: WM.l - 5, y: wy(v) + 4, 'text-anchor': 'end', text: v }, w);
    });
    h.svg('text', { x: 0, y: 11, text: '대기(초)' }, w);
    for (let n = 0; n <= NMAX; n++) h.svg('text', { x: wx(n), y: WH - WM.b + 15, 'text-anchor': 'middle', text: nar ? String(n) : `n=${n}` }, w);
    h.svg('text', { x: WW, y: WH - 2, 'text-anchor': 'end', text: '실패 횟수 n' }, w);
    const gFloor = h.svg('g', { 'data-part': 'retry' }, w);
    h.svg('rect', { x: WM.l, y: wy(2), width: WW - WM.l - WM.r, height: wy(0) - wy(2), fill: h.color('band-alert') }, gFloor);
    h.svg('line', { x1: WM.l, x2: WW - WM.r, y1: wy(2), y2: wy(2), stroke: h.color('fail'), 'stroke-width': 1.5 }, gFloor);
    h.svg('text', { class: 'st-lbl', x: WW - WM.r + 6, y: wy(2) + 2, text: 'Retry-After 2' }, gFloor);
    const gBand = h.svg('g', { 'data-part': 'random' }, w);
    const srnd = mulberry32(7);
    const half = nar ? 7 : 9;
    for (let n = 0; n <= NMAX; n++) {
      const c = ceilOf(n);
      const x = wx(n);
      h.svg('rect', { x: x - half, y: wy(c), width: half * 2, height: wy(0) - wy(c), rx: 3, fill: h.series(3), opacity: 0.22 }, gBand);
      for (let k = 0; k < 9; k++) h.svg('circle', { cx: x - half * 0.66 + (k % 3) * half * 0.66, cy: wy(srnd() * c), r: nar ? 2 : 2.4, fill: h.series(3) }, gBand);
    }
    h.svg('text', { class: 'st-lbl', x: WW - WM.r + 6, y: wy(16), text: '0~상한 중' }, gBand);
    h.svg('text', { class: 'st-lbl', x: WW - WM.r + 6, y: wy(16) + 14, text: '아무 값' }, gBand);
    const gRaw = h.svg('g', { 'data-part': 'exp' }, w);
    let raw = '';
    for (let n = 0; n <= NMAX; n++) raw += `${n ? 'L' : 'M'}${wx(n)},${wy(P.base * Math.pow(P.factor, n))}`;
    h.svg('path', { d: raw, fill: 'none', stroke: h.series(2), 'stroke-width': 1.5, 'stroke-dasharray': '3 4' }, gRaw);
    h.svg('text', { class: 'st-lbl', x: WW - WM.r + 6, y: wy(64) + 4, text: '2⁶ = 64' }, gRaw);
    const gCap = h.svg('g', { 'data-part': 'cap' }, w);
    h.svg('line', { x1: WM.l, x2: WW - WM.r, y1: wy(P.cap), y2: wy(P.cap), stroke: h.color('text'), 'stroke-width': 1.5 }, gCap);
    h.svg('text', { class: 'st-lbl', x: WW - WM.r + 6, y: wy(P.cap) + 4, text: `cap ${P.cap}` }, gCap);
    const gCeil = h.svg('g', { 'data-part': 'exp cap' }, w);
    let ceil = '';
    for (let n = 0; n <= NMAX; n++) ceil += `${n ? 'L' : 'M'}${wx(n)},${wy(ceilOf(n))}`;
    h.svg('path', { d: ceil, fill: 'none', stroke: h.series(2), 'stroke-width': 2 }, gCeil);
    for (let n = 0; n <= NMAX; n++) h.svg('circle', { cx: wx(n), cy: wy(ceilOf(n)), r: nar ? 3.5 : 4.5, fill: h.series(2), stroke: h.color('surface'), 'stroke-width': 2 }, gCeil);
    const gBase = h.svg('g', { 'data-part': 'base' }, w);
    h.svg('circle', { cx: wx(0), cy: wy(P.base), r: 8, fill: 'none', stroke: h.color('accent'), 'stroke-width': 2 }, gBase);
    h.svg('text', { class: 'st-lbl', x: wx(0) + 12, y: wy(P.base) - 10, text: `base ${P.base}초` }, gBase);
  }

  function drawBars(vals) {
    for (let i = 0; i < SECS; i++) {
      const v = Math.max(0, vals[i] || 0);
      V.bars[i].setAttribute('y', ys(v));
      V.bars[i].setAttribute('height', ys(0) - ys(v));
    }
  }
  function setNow(T, visible) {
    V.now.style.display = visible ? '' : 'none';
    const x = xs(Math.min(SECS, T));
    V.nowLine.setAttribute('x1', x);
    V.nowLine.setAttribute('x2', x);
    V.nowText.setAttribute('x', Math.min(geo.W - geo.M.r - 32, Math.max(geo.M.l + 36, x)));
    V.nowText.textContent = `지금 ${T.toFixed(1)}초`;
    for (let i = 0; i < SECS; i++) V.bars[i].classList.toggle('is-future', visible && i >= T);
  }
  function stateAt(run, id, T) {
    let s = 'idle';
    for (const e of run.byClient[id]) { if (e.t > T) break; s = e.result; }
    return s;
  }
  function paintDots(run, T, stagger, h) {
    for (let i = 0; i < V.marks.length; i++) {
      const first = run.byClient[i][0];
      h.setMark(V.marks[i], stateAt(run, i, T), stagger && first ? (first.t / SC.spreadSec) * 450 : 0);
    }
  }
  function metricsAt(run, T) {
    let ok = 0;
    let gu = 0;
    let calls = 0;
    let last = null;
    for (const e of run.r.events) {
      if (e.t > T) break;
      calls++;
      if (e.result === 'ok') { ok++; last = e.t; } else if (e.result === 'giveup') gu++;
    }
    const per = Math.round(1 / run.r.tickSec);
    const nT = Math.min(run.r.load.length, Math.floor(T * per + 1e-6) + 1);
    const upTick = Math.ceil(SC.downSec * per - 1e-9);
    let peak = null;
    for (let k = upTick; k + per <= nT; k++) peak = Math.max(peak || 0, run.prefix[k + per] - run.prefix[k]);
    return { ok, gu, calls, peak, last };
  }
  function paintMetrics(m, h) {
    V.m.ok.textContent = h.fmt(m.ok);
    V.m.gu.textContent = h.fmt(m.gu);
    V.m.calls.textContent = h.fmt(m.calls);
    V.m.peak.textContent = h.fmt(m.peak);
    V.m.last.textContent = h.fmt(m.last, 1);
  }
  function tipAt(i) {
    if (!cur.run || cur.n === 5) return null;
    const one = cur.n === 1;
    const calls = one ? firstBars()[i] : cur.run.load[i];
    const ok = one ? 0 : cur.run.ok[i];
    const gu = one ? 0 : cur.run.giveup[i];
    const fail = one ? calls : cur.run.fail[i] - gu;
    const esc = V.h.esc;
    const html = `<b>${i}–${i + 1}초</b> · 호출 ${esc(V.h.fmt(calls))}번<br>`
      + `<span class="mk mk-ok"></span> 성공 ${ok} · <span class="mk mk-fail"></span> 실패 ${fail}${gu ? ` · <span class="mk mk-giveup"></span> 포기 ${gu}` : ''}`;
    return { html, x: xs(i) + geo.bw / 2, y: ys(Math.max(calls, 0)) };
  }

  function mount(root, h) {
    V.h = h;
    V.root = root;
    V.story = h.el('div', { class: 'st-draw' }, root);
    V.grid = h.svg('svg', { class: 'st-svg is-short', viewBox: `0 0 400 ${Math.ceil(SC.clients / COLS) * CELL + 2}`, role: 'img', 'aria-label': `클라이언트 ${SC.clients}개의 상태` }, V.story);
    V.marks = [];
    for (let i = 0; i < SC.clients; i++) V.marks.push(h.mark(V.grid, 8 + (i % COLS) * CELL, 9 + Math.floor(i / COLS) * CELL));
    V.chart = h.svg('svg', { class: 'st-svg', role: 'img', 'aria-label': '초당 호출 수 그래프. 누르고 ←, → 키로 1초씩 봐요.' }, V.story);
    V.hover = h.hover(V.chart, { count: SECS, at: tipAt, pick: (i) => V.bars.forEach((b, j) => b.classList.toggle('is-hl', j === i)) });
    const dl = h.el('dl', { class: 'st-metrics' }, V.story);
    const item = (mk, label, unit) => {
      const d = h.el('div', {}, dl);
      const dt = h.el('dt', {}, d);
      if (mk) h.el('span', { class: `mk ${mk}`, 'aria-hidden': 'true' }, dt);
      h.el('span', { text: mk ? ` ${label}` : label }, dt);
      const dd = h.el('dd', {}, d);
      const v = h.el('span', { text: '–' }, dd);
      if (unit) h.el('small', { text: unit }, dd);
      return v;
    };
    V.m = {
      ok: item('mk-ok', '성공'), gu: item('mk-giveup', '포기'), calls: item('', '총 호출'),
      peak: item('', '돌아온 뒤 최대', '/초'), last: item('', '마지막 성공', '초'),
    };
    V.waitBox = h.el('div', { class: 'st-draw', hidden: '' }, root);
    V.wait = h.svg('svg', { class: 'st-svg', role: 'img', 'aria-label': '실패 횟수 n에 따른 대기 시간 범위' }, V.waitBox);
    buildChart(h);
    buildWait(h);
  }

  function enterScene(n, key, sceneKey, h, info) {
    cur.key = sceneKey;
    cur.n = n;
    cur.T = -1;
    const run = runs()[key];
    cur.run = run;
    V.root.style.setProperty('--series', n === 1 ? h.color('fail') : h.series(SERIES[key]));
    V.root.dataset.policy = n === 1 ? 'first' : key;
    V.label.textContent = n === 1 ? `처음 보낸 요청 ${SC.clients}개 · 모두 503` : `${run.label} · 초당 호출 수`;
    h.morph('bars', n === 1 ? firstBars() : run.load, drawBars);
    if (n === 1) {
      delete V.root.dataset.t;
      paintDots(run, 0.99, info.prev !== 1 && info.why !== 'init', h);
      paintMetrics({ ok: 0, gu: 0, calls: SC.clients, peak: null, last: null }, h);
      setNow(1, false);
    }
  }
  function scrub(p, h) {
    const run = cur.run;
    const tEnd = Math.min(SECS, Math.ceil((run.lastT + 0.5) * 10) / 10);
    const q = h.clamp(p / 0.8, 0, 1);
    const T = Math.round(tEnd * q * 10) / 10;
    if (T === cur.T) return;
    cur.T = T;
    V.root.dataset.t = T.toFixed(1);
    setNow(T, true);
    paintDots(run, T, false, h);
    paintMetrics(metricsAt(run, T), h);
  }

  function render(n, p, c, h, info) {
    const key = policyOf(n, c);
    V.story.hidden = !key;
    V.waitBox.hidden = !!key;
    if (!key) {
      cur.n = n;
      cur.key = '';
      cur.run = null;
      V.root.dataset.policy = 'formula';
      V.root.dataset.part = c.part || '';
      h.focusParts(V.wait, c.part);
      return;
    }
    const sceneKey = `${n}:${key}`;
    if (sceneKey !== cur.key || info.why === 'resize' || info.why === 'motion') enterScene(n, key, sceneKey, h, info);
    if (n > 1) scrub(p, h);
  }

  function resize(small, h) {
    buildChart(h);
    buildWait(h);
    drawBars(h.morphValue('bars') || new Array(SECS).fill(0));
    cur.key = '';
  }

  function title(n, c) {
    return n === 4 && !c.jitter ? '지터 꺼짐 = 지수 백오프' : null;
  }

  function checks() {
    return EXPECTED.map(([name, path, want]) => {
      const got = value(path);
      return { name, want, got: /DoneSec$/.test(path) && typeof got === 'number' ? Number(got.toFixed(1)) : got };
    });
  }

  return { mount, render, resize, title, checks, value };
})();
