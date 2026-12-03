// Retry load model for the compare page. The block below is the shared retry simulation,
// copied unchanged (markers included).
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

const MODEL = {
  options: {
    ...POLICIES,
    equal: { label: '반반 지터', params: { ...BASE_PARAMS, jitter: 'equal' } },
  },
  sampleRows: 30,
  cache: {},
  // compare template contract: run(optionKey, situationKey) → { horizon, perSec, okSec, failSec, cum, total, rows, marks, capacity, band, metrics }
  run(option, situation) {
    const key = `${situation}:${option}`;
    if (MODEL.cache[key]) return MODEL.cache[key];
    const sc = SCENARIOS[situation];
    const res = simulate(sc, MODEL.options[option].params);
    const perTick = Math.round(1 / res.tickSec);
    const secs = Math.floor(res.load.length / perTick);
    const perSec = [], okSec = [], failSec = [];
    for (let s = 0; s < secs; s++) {
      let a = 0, o = 0, f = 0;
      for (let k = s * perTick; k < (s + 1) * perTick; k++) { a += res.load[k]; o += res.ok[k]; f += res.fail[k]; }
      perSec.push(a); okSec.push(o); failSec.push(f);
    }
    const n = res.load.length;
    const ok = [0], fail = [0], giveup = [0], left = [sc.clients];
    for (let k = 0; k < n; k++) {
      ok.push(ok[k] + res.ok[k]);
      giveup.push(giveup[k] + res.giveup[k]);
      fail.push(fail[k] + res.fail[k] - res.giveup[k]);
      left.push(sc.clients - ok[k + 1] - giveup[k + 1]);
    }
    const rows = Math.min(MODEL.sampleRows, sc.clients);
    const rowOf = new Map();
    for (let i = 0; i < rows; i++) rowOf.set(Math.floor((i * sc.clients) / rows), i);
    const tries = new Map();
    const marks = [];
    for (const e of res.events) {
      const a = (tries.get(e.id) || 0) + 1;
      tries.set(e.id, a);
      if (!rowOf.has(e.id)) continue;
      const what = e.result === 'ok' ? '200 성공' : e.result === 'giveup' ? `${e.code} 뒤 포기` : `${e.code} 실패 → ${e.wait.toFixed(2)}초 뒤 다시`;
      marks.push({ t: e.t, row: rowOf.get(e.id), result: e.result, tip: `${e.id + 1}번 사람 · ${a}번째 시도 · ${e.t.toFixed(2)}초 · ${what}` });
    }
    const m = res.metrics;
    const out = {
      horizon: secs, perSec, okSec, failSec,
      cum: { tick: res.tickSec, ok, fail, giveup, left },
      total: sc.clients, rows, marks,
      capacity: sc.capacityPerSec,
      band: sc.downSec > 0 ? [0, sc.downSec] : null,
      metrics: {
        served: m.served, gaveUp: m.gaveUp, calls: m.calls,
        peak: sc.downSec > 0 ? m.peakAfterUpPerSec : m.peakPerSec,
        peakAll: m.peakPerSec, p50DoneSec: m.p50DoneSec, lastDoneSec: m.lastDoneSec,
      },
    };
    MODEL.cache[key] = out;
    return out;
  },
  checks() {
    const rows = [];
    const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
    const want = {
      outage: {
        fixed: [80, 120, 1280, 200, 4.4, 6.4], exp: [100, 100, 1200, 200, 15.2, 63.4],
        jitter: [199, 1, 915, 75, 5.6, 21.9], equal: [200, 0, 882, 105, 6.5, 27.5],
      },
      normal: { fixed: [40, 0, 40, 24, 0.9, 1.8], exp: [40, 0, 40, 24, 0.9, 1.8], jitter: [40, 0, 40, 24, 0.9, 1.8], equal: [40, 0, 40, 24, 0.9, 1.8] },
      burst: { fixed: [140, 260, 2380, 400], exp: [140, 260, 2380, 400], jitter: [400, 0, 1683, 740] },
    };
    for (const [sit, byOpt] of Object.entries(want)) {
      for (const [opt, w] of Object.entries(byOpt)) {
        const m = MODEL.run(opt, sit).metrics;
        const got = [m.served, m.gaveUp, m.calls, m.peak, r1(m.p50DoneSec), r1(m.lastDoneSec)].slice(0, w.length);
        rows.push({ name: `${SCENARIOS[sit].label} · ${MODEL.options[opt].label}: 성공, 포기, 총 호출, 최대 부하${w.length > 4 ? ', 절반 성공, 마지막 성공' : ''}`, want: w, got });
      }
    }
    rows.push({ name: '서버 3초 멈춤 · 고정 간격: 0~19초 초당 부하', want: [200, 200, 200, 200, 180, 160, 140, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], got: MODEL.run('fixed', 'outage').perSec.slice(0, 20) });
    rows.push({ name: '서버 3초 멈춤 · 지수 백오프: 0~8초 초당 부하, 15초에 160', want: [[200, 200, 0, 200, 0, 0, 0, 180, 0], 160], got: [MODEL.run('exp', 'outage').perSec.slice(0, 9), MODEL.run('exp', 'outage').perSec[15]] });
    rows.push({ name: '서버 3초 멈춤 · 전체 지터: 0~19초 초당 부하', want: [384, 149, 120, 73, 53, 46, 24, 17, 11, 10, 11, 8, 2, 1, 1, 2, 0, 2, 0, 0], got: MODEL.run('jitter', 'outage').perSec.slice(0, 20) });
    rows.push({ name: '서버 3초 멈춤 · 전체 지터: 첫 1초 384/초', want: 384, got: MODEL.run('jitter', 'outage').metrics.peakAll });
    return rows;
  },
};
