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
if (typeof module !== 'undefined') module.exports = { mulberry32, SCENARIOS, BASE_PARAMS, POLICIES, backoffWait, simulate };
