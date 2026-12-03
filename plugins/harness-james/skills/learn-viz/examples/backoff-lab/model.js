// backoff-lab model: shared retry simulation + MODEL for the lab template.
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

// ---- lab model: knob values → series, metrics, charts; draw() paints the apparatus at time t ----
const MODEL = (() => {
  const HORIZON = 70;
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  const n0 = (x) => Number(x).toLocaleString('en-US');
  const JIT = { none: '지터 없음', full: '전체 지터', equal: '반반 지터' };
  const BINS = [['0–1초', '0–1'], ['1–2초', '1–2'], ['2–4초', '2–4'], ['4–8초', '4–8'], ['8–16초', '8–16'], ['16–32초', '16–32'], ['32–64초', '32–64'], ['64초 넘게', '64+']];
  const FLIGHT = 0.35;

  const seriesOf = (v) => (v.jitter === 'full' ? 3 : v.jitter === 'equal' ? 4 : near(v.factor, 1) ? 1 : 2);
  const labelOf = (v) => (near(v.factor, 1) ? `고정 ${v.base.toFixed(1)}초 · ${JIT[v.jitter]}` : `×${v.factor.toFixed(1)} · ${JIT[v.jitter]}`);

  function analyze(v) {
    const scenario = { label: '', clients: v.clients, spreadSec: v.spreadSec ?? 0.5, downSec: v.downSec, capacityPerSec: v.capacity };
    const params = { base: v.base, factor: v.factor, cap: v.cap, maxRetries: v.maxRetries, jitter: v.jitter };
    const r = simulate(scenario, params, { horizonSec: HORIZON });
    const per = Math.round(1 / r.tickSec);
    const perSec = [];
    const okSec = [];
    const failSec = [];
    for (let k = 0; k < r.load.length; k += per) {
      let a = 0;
      let o = 0;
      let f = 0;
      for (let j = k; j < k + per; j += 1) { a += r.load[j]; o += r.ok[j]; f += r.fail[j]; }
      perSec.push(a); okSec.push(o); failSec.push(f);
    }
    const first = new Map();
    const bins = BINS.map(() => 0);
    for (const e of r.events) {
      if (!first.has(e.id)) first.set(e.id, e.t);
      if (e.result === 'ok') {
        const d = e.t - first.get(e.id);
        bins[d < 1 ? 0 : Math.min(BINS.length - 1, Math.floor(Math.log2(d)) + 1)] += 1;
      }
    }
    const m = r.metrics;
    const cats = BINS.map(([label, short], i) => ({ label, short, value: bins[i], tip: `${label} 걸려 성공` }));
    cats.push({ label: '포기', value: m.gaveUp, kind: 'giveup', tip: '최대 재시도를 다 쓰고 포기' });
    if (m.stillWaiting) cats.push({ label: `${HORIZON}초에 대기`, value: m.stillWaiting, kind: 'muted', tip: `${HORIZON}초가 끝날 때 아직 기다림` });
    return {
      duration: HORIZON,
      series: seriesOf(v),
      label: labelOf(v),
      metrics: { ...m, firstSecLoad: perSec[0] },
      notes: {
        served: `전체 ${n0(m.clients)}명 가운데`,
        gaveUp: m.stillWaiting ? `${HORIZON}초에 아직 기다림 ${n0(m.stillWaiting)}명` : '최대 재시도를 다 썼어요',
        calls: `헛걸음 ${n0(m.wasted)}번`,
        peakAfterUpPerSec: `처리량 ${n0(m.capacityPerSec)}/초`,
        p50DoneSec: `마지막 성공 ${m.lastDoneSec == null ? '—' : m.lastDoneSec.toFixed(1)}초`,
      },
      charts: {
        load: {
          values: perSec,
          dt: 1,
          cap: v.capacity,
          capLabel: `처리량 ${v.capacity}/초`,
          capName: '처리량',
          bands: v.downSec > 0 ? [{ from: 0, to: v.downSec, label: `서버 멈춤 ${v.downSec.toFixed(1)}초`, name: '서버 멈춤' }] : [],
          extra: [{ label: '성공', mark: 'ok', values: okSec }, { label: '실패', mark: 'fail', values: failSec }],
        },
        dist: { cats },
      },
      events: r.events,
      clients: v.clients,
      capacity: v.capacity,
      downSec: v.downSec,
    };
  }

  let memo = null;
  function statesAt(res, t, lowerBound) {
    if (memo && memo.res === res && memo.t === t) return memo;
    const st = new Uint8Array(res.clients);
    const end = lowerBound(res.events, t + 1e-9);
    for (let i = 0; i < end; i += 1) { const e = res.events[i]; st[e.id] = e.result === 'ok' ? 1 : e.result === 'fail' ? 2 : 3; }
    const counts = [0, 0, 0, 0];
    for (let id = 0; id < res.clients; id += 1) counts[st[id]] += 1;
    memo = { res, t, st, counts, end };
    return memo;
  }
  function lb(arr, v) {
    let lo = 0;
    let hi = arr.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid].t < v) lo = mid + 1; else hi = mid; }
    return lo;
  }

  function draw(g, res, t, h) {
    const n = res.clients;
    const areaW = h.w * 0.5;
    const areaH = h.h - 36;
    const ox = 14;
    const oy = 14;
    const cols = Math.max(1, Math.round(Math.sqrt((n * areaW) / areaH)));
    const rows = Math.ceil(n / cols);
    const cell = Math.min(areaW / cols, areaH / rows);
    const sw = Math.min(70, h.w * 0.16);
    const S = { x: h.w - sw - 14, y: 18, w: sw, h: h.h - 54 };
    const pos = (id) => ({ x: ox + (id % cols) * cell + cell / 2, y: oy + Math.floor(id / cols) * cell + cell / 2 });
    const { st, end } = statesAt(res, t, h.lowerBound);
    const rDot = Math.max(1.2, Math.min(5, cell * 0.36));
    for (let id = 0; id < n; id += 1) {
      const p = pos(id);
      const s = st[id];
      if (s === 0) h.dot(p.x, p.y, rDot * 0.85, 'muted', { hollow: true });
      else if (s === 1) h.dot(p.x, p.y, rDot, 'ok');
      else if (s === 2) h.cross(p.x, p.y, rDot * 0.8, 'fail', { width: Math.max(1, rDot * 0.45) });
      else h.dot(p.x, p.y, rDot * 0.8, 'giveup', { alpha: 0.55 });
    }
    const down = t < res.downSec;
    h.box(S.x, S.y, S.w, S.h, 8, { fill: down ? 'band-alert' : 'surface', stroke: down ? 'fail' : 'border', width: 1.5 });
    const ev = res.events;
    const inSec = h.done ? 0 : lb(ev, t + 1e-9) - lb(ev, Math.floor(t));
    const scale = Math.max(1, res.capacity * 2);
    const fillFrac = Math.min(1, inSec / scale);
    const capFrac = Math.min(1, res.capacity / scale);
    const gx = S.x + 10;
    const gw = S.w - 20;
    const gy = S.y + 34;
    const gh = S.h - 70;
    h.box(gx, gy, gw, gh, 2, { fill: 'bg' });
    if (fillFrac > 0) h.box(gx, gy + gh * (1 - fillFrac), gw, gh * fillFrac, 2, { fill: inSec > res.capacity ? 'fail' : 'series', alpha: 0.8 });
    h.line(gx - 4, gy + gh * (1 - capFrac), gx + gw + 4, gy + gh * (1 - capFrac), { color: 'muted', dash: [2, 3] });
    h.text('서버', S.x + S.w / 2, S.y + 16, { weight: 600, align: 'center' });
    h.text(down ? '멈춤 503' : `처리량 ${res.capacity}`, S.x + S.w / 2, S.y + 29, { size: 11, align: 'center', color: down ? 'fail' : 'muted' });
    h.text(h.done ? '끝' : `${inSec}/이번 초`, S.x + S.w / 2, S.y + S.h - 12, { size: 11, align: 'center', color: 'muted' });
    h.text(`클라이언트 ${n0(n)}개`, ox, h.h - 10, { size: 11, color: 'muted' });
    if (h.reduced || h.done) return;
    const tx = S.x - 2;
    const lane = (id) => S.y + 30 + ((id * 37) % Math.max(1, S.h - 60));
    const lo = lb(ev, t - 1e-9);
    const hi = lb(ev, t + FLIGHT);
    for (let i = lo; i < hi && i < lo + 600; i += 1) {
      const e = ev[i];
      const k = h.ease(1 - (e.t - t) / FLIGHT);
      const p = pos(e.id);
      h.dot(p.x + (tx - p.x) * k, p.y + (lane(e.id) - p.y) * k, 2.2, 'series', { alpha: 0.75 });
    }
    const back = lb(ev, t - 0.3);
    for (let i = back; i < end && i < back + 400; i += 1) {
      const e = ev[i];
      const age = (t - e.t) / 0.3;
      const x = tx - 10 - age * 18;
      if (e.result === 'ok') h.dot(x, lane(e.id), 3, 'ok', { alpha: 1 - age });
      else h.cross(x, lane(e.id), 3, e.result === 'giveup' ? 'giveup' : 'fail', { width: 1.6, alpha: 1 - age });
    }
  }

  function legend(res, t) {
    const { counts } = statesAt(res, t, (arr, v) => lb(arr, v));
    return [
      { mark: 'ok', label: '성공', value: counts[1] },
      { mark: 'fail', label: '실패 뒤 기다림', value: counts[2] },
      { mark: 'giveup', label: '포기', value: counts[3] },
      { mark: 'idle', label: '아직 안 보냄', value: counts[0] },
    ];
  }

  function checks() {
    const pol = { ...POLICIES, equal: { label: '반반 지터', params: { ...BASE_PARAMS, jitter: 'equal' } } };
    const run = (sk, pk) => {
      const s = SCENARIOS[sk];
      return analyze({ clients: s.clients, spreadSec: s.spreadSec, downSec: s.downSec, capacity: s.capacityPerSec, ...pol[pk].params });
    };
    const r1 = (x) => (x == null ? null : Number(x.toFixed(1)));
    const rows = [];
    const table = [
      ['outage', 'fixed', 80, 120, 1280, 200, 4.4, 6.4],
      ['outage', 'exp', 100, 100, 1200, 200, 15.2, 63.4],
      ['outage', 'jitter', 199, 1, 915, 75, 5.6, 21.9],
      ['outage', 'equal', 200, 0, 882, 105, 6.5, 27.5],
      ['normal', 'fixed', 40, 0, 40, 24, 0.9, 1.8],
      ['normal', 'exp', 40, 0, 40, 24, 0.9, 1.8],
      ['normal', 'jitter', 40, 0, 40, 24, 0.9, 1.8],
      ['normal', 'equal', 40, 0, 40, 24, 0.9, 1.8],
      ['burst', 'fixed', 140, 260, 2380, 400],
      ['burst', 'exp', 140, 260, 2380, 400],
      ['burst', 'jitter', 400, 0, 1683, 740],
    ];
    for (const [sk, pk, served, gaveUp, calls, peak, p50, last] of table) {
      const m = run(sk, pk).metrics;
      const tag = `${SCENARIOS[sk].label} · ${pol[pk].label}`;
      rows.push({ name: `${tag} · 성공`, want: served, got: m.served });
      rows.push({ name: `${tag} · 포기`, want: gaveUp, got: m.gaveUp });
      rows.push({ name: `${tag} · 총 호출`, want: calls, got: m.calls });
      rows.push({ name: `${tag} · 돌아온 뒤 최대 부하`, want: peak, got: m.peakAfterUpPerSec });
      if (p50 !== undefined) {
        rows.push({ name: `${tag} · 절반 성공(초)`, want: p50, got: r1(m.p50DoneSec) });
        rows.push({ name: `${tag} · 마지막 성공(초)`, want: last, got: r1(m.lastDoneSec) });
      }
    }
    const per = (pk) => run('outage', pk).charts.load.values.slice(0, 7);
    rows.push({ name: '서버 3초 멈춤 · 고정 간격 · 0~6초 초당 부하', want: [200, 200, 200, 200, 180, 160, 140], got: per('fixed') });
    rows.push({ name: '서버 3초 멈춤 · 지수 백오프 · 0~6초 초당 부하', want: [200, 200, 0, 200, 0, 0, 0], got: per('exp') });
    rows.push({ name: '서버 3초 멈춤 · 전체 지터 · 0~6초 초당 부하', want: [384, 149, 120, 73, 53, 46, 24], got: per('jitter') });
    rows.push({ name: '서버 3초 멈춤 · 전체 지터 · 첫 1초 부하', want: 384, got: run('outage', 'jitter').metrics.firstSecLoad });
    return rows;
  }

  return { analyze, draw, legend, checks };
})();
