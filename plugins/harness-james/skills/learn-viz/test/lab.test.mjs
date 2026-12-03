import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import vm from 'node:vm';
import { findChrome, launch } from '../lib/chrome.mjs';
import { loadViz } from '../lib/frame.mjs';
import { ROOT, node, tmp } from './helpers.mjs';
import { answerHtml, scenesOf, stageHtml, validate } from '../templates/lab.mjs';

const EX = join(ROOT, 'examples', 'backoff-lab');
const SIM = join(ROOT, 'test', 'fixtures', 'shared-sim.js');
const example = () => JSON.parse(readFileSync(join(EX, 'viz.json'), 'utf8'));

function loadModel() {
  const ctx = vm.createContext({});
  vm.runInContext(`${readFileSync(join(EX, 'model.js'), 'utf8')}\n;globalThis.__m = { MODEL, SCENARIOS, POLICIES, BASE_PARAMS };`, ctx);
  return ctx.__m;
}

let built = null;
function buildOnce() {
  if (built) return built;
  const dir = tmp('lv-lab-');
  const r = node('viz-build.mjs', [EX, '--out', join(dir, 'out'), '--publish-dir', join(dir, 'pub')]);
  assert.equal(r.code, 0, r.err);
  built = { dir, html: join(dir, 'out', 'visual.html'), pub: join(dir, 'pub', 'visual.html'), json: join(dir, 'out', 'visual.json') };
  return built;
}

test('validate accepts the backoff-lab example', () => {
  assert.deepEqual(validate(example()), []);
});

test('validate names the field to fix', () => {
  const cases = [
    [(s) => { delete s.question; }, /^stage\.question:/],
    [(s) => { s.knobs = []; }, /^stage\.knobs:/],
    [(s) => { s.knobs[0].value = 5000; }, /^stage\.knobs\[0\]\.value:/],
    [(s) => { s.knobs[5].value = 'half'; }, /^stage\.knobs\[5\]\.value:/],
    [(s) => { s.knobs[1].group = 'nope'; }, /^stage\.knobs\[1\]\.group:/],
    [(s) => { s.presets.items[0].values.base = 0.15; }, /^stage\.presets\.items\[0\]\.values\.base: step/],
    [(s) => { s.presets.items[0].series = 7; }, /^stage\.presets\.items\[0\]\.series:/],
    [(s) => { s.start.scenario = 'nope'; }, /^stage\.start\.scenario:/],
    [(s) => { s.metrics[0].better = 'more'; }, /^stage\.metrics\[0\]\.better:/],
    [(s) => { s.charts.push({ id: 'x', kind: 'bars', title: 'x' }); }, /^stage\.charts:/],
    [(s) => { s.charts[1].views = [{ label: 'a', upTo: 3 }, { label: 'b', upTo: 4 }]; }, /^stage\.charts\[1\]\.views:/],
    [(s) => { s.tasks.items = s.tasks.items.slice(0, 1); }, /^stage\.tasks:/],
    [(s) => { delete s.tasks.items[2].from; s.tasks.items[2].answer = '{from.served}'; }, /^stage\.tasks\.items\[2\]\.answer:/],
    [(s) => { s.tasks.items[0].set = {}; }, /^stage\.tasks\.items\[0\]\.set:/],
    [(s) => { delete s.apparatus.unit; }, /^stage\.apparatus\.unit:/],
  ];
  for (const [edit, re] of cases) {
    const d = example();
    edit(d.stage);
    const errs = validate(d);
    assert.ok(errs.some((e) => re.test(e)), `${re} not in ${JSON.stringify(errs)}`);
  }
  assert.deepEqual(validate({ stage: null }), ['stage: 객체로 적어요. guide/lab.md를 봐요.']);
});

test('scenesOf lists panel, apparatus, each chart and tasks in page order', () => {
  const scenes = scenesOf(example());
  assert.deepEqual(scenes.map((s) => s.id), ['scene-1', 'scene-2', 'scene-3', 'scene-4', 'scene-5']);
  assert.deepEqual(scenes.map((s) => s.title), ['손잡이와 미리 맞춘 값', '재생 장치', '지표 카드와 (가) 시간별 부하', '(나) 성공까지 걸린 시간', '해 보기 과제']);
  const d = example();
  delete d.stage.apparatus;
  d.stage.charts = d.stage.charts.slice(0, 1);
  assert.deepEqual(scenesOf(d).map((s) => s.title), ['손잡이와 미리 맞춘 값', '지표 카드와 (가) 시간별 부하', '해 보기 과제']);
});

test('stageHtml prerenders every scene id once and escapes markup', () => {
  const viz = loadViz();
  const d = example();
  d.stage.question = '<b>질문</b>?';
  const html = stageHtml(d, viz);
  const ids = [...html.matchAll(/\bid="(scene-\d+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, scenesOf(d).map((s) => s.id));
  assert.match(html, /&lt;b&gt;질문&lt;\/b&gt;\?/);
  assert.equal(answerHtml('성공 {served}명, 전에는 {from.served:1}명', viz, {}),
    '성공 <span class="lab-v" data-ph="{served}">—</span>명, 전에는 <span class="lab-v" data-ph="{from.served:1}">—</span>명');
});

test('example model reproduces the brief number table', () => {
  const { MODEL } = loadModel();
  const rows = MODEL.checks();
  assert.ok(rows.length >= 60, `only ${rows.length} rows`);
  for (const r of rows) assert.deepEqual(r.got, r.want, r.name);
});

test('example model.js carries the shared simulation block unchanged', () => {
  const block = (s) => s.slice(s.indexOf('// ---- shared retry simulation'), s.indexOf('// ---- end of shared block ----'));
  assert.equal(block(readFileSync(join(EX, 'model.js'), 'utf8')), block(readFileSync(SIM, 'utf8')));
});

test('example presets and scenarios use the simulation constants', () => {
  const { SCENARIOS, POLICIES, BASE_PARAMS } = loadModel();
  const s = example().stage;
  const pol = { ...POLICIES, equal: { params: { ...BASE_PARAMS, jitter: 'equal' } } };
  for (const p of s.presets.items) assert.deepEqual({ ...p.values }, { ...pol[p.id].params }, `preset ${p.id}`);
  for (const sc of s.scenarios.items) {
    const ref = SCENARIOS[sc.id];
    assert.deepEqual(sc.values, { clients: ref.clients, spreadSec: ref.spreadSec, downSec: ref.downSec, capacity: ref.capacityPerSec }, `scenario ${sc.id}`);
  }
});

test('builds the example and passes viz-check on both copies', () => {
  const b = buildOnce();
  const r1 = node('viz-check.mjs', [b.html]);
  assert.equal(r1.code, 0, r1.out);
  const r2 = node('viz-check.mjs', [b.pub, '--publish', '--json', b.json]);
  assert.equal(r2.code, 0, r2.out);
  const visual = JSON.parse(readFileSync(b.json, 'utf8'));
  assert.equal(visual.format, 'lab');
  assert.equal(visual.scenes.length, 5);
});

const PROBE = `(async () => {
  const q = (s) => document.querySelector(s);
  const num = (k) => q('[data-metric="' + k + '"] .lab-mnum').textContent;
  const prevOf = (k) => q('[data-metric="' + k + '"] .lab-mprev').textContent;
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const st = window.__lab.state;
  const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k === ' ' ? 'Space' : k, bubbles: true }));
  const o = {};
  o.init = [num('served'), num('gaveUp'), num('calls'), num('peakAfterUpPerSec'), num('p50DoneSec')];
  o.initPrev = prevOf('served');
  o.initT = st.T;
  q('[data-preset="jitter"]').click();
  o.preset = [num('served'), num('peakAfterUpPerSec')];
  o.presetPrev = prevOf('served');
  o.pressed = q('[data-preset="jitter"]').getAttribute('aria-pressed');
  o.legend = q('#lab-legend-load').textContent;
  const k = q('#lab-k-clients');
  k.value = '1000';
  k.dispatchEvent(new Event('input', { bubbles: true }));
  await frame(); await frame();
  o.live = num('served');
  k.dispatchEvent(new Event('change', { bubbles: true }));
  o.knobOut = q('#lab-o-clients').textContent;
  o.scnAfterKnob = q('#lab-scenario').value;
  q('input[name="lab-k-jitter"][value="none"]').click();
  o.jitterNone = st.v.jitter;
  const sel = q('#lab-scenario');
  sel.value = 'normal';
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  o.normal = [num('served'), num('calls')];
  q('#lab-play').click();
  await wait(400);
  o.playing = st.playing;
  o.tPlaying = st.T;
  o.playLabel = q('#lab-play').textContent;
  q('#lab-play').click();
  o.paused = !st.playing;
  const cv = q('#lab-canvas');
  cv.focus();
  q('#lab-restart').click();
  key(cv, 'ArrowRight'); key(cv, 'ArrowRight');
  o.afterRight = st.T;
  key(cv, 'ArrowLeft');
  o.afterLeft = st.T;
  key(cv, ' ');
  await wait(200);
  o.spacePlays = st.playing;
  key(cv, ' ');
  o.spacePauses = !st.playing;
  q('input[name="lab-view-load"][value="25"]').click();
  o.view = st.views.load;
  o.viewBars = q('#lab-chart-load svg').querySelectorAll('path').length;
  q('[data-task-set="1"]').click();
  o.task2 = [num('served'), num('peakAfterUpPerSec'), prevOf('served')];
  o.task2Msg = q('[data-task="1"] .lab-tmsg').textContent;
  q('[data-task-set="0"]').click();
  o.task1 = [num('served'), num('gaveUp'), q('#lab-o-clients').textContent];
  o.answers = [...document.querySelectorAll('.lab-ans p')].map((p) => p.textContent);
  o.checks = window.__vizCheck().filter((r) => !r.ok).map((r) => r.name);
  return o;
})()`;

const chrome = findChrome();
test('page reacts to knobs, presets, transport keys and tasks in headless Chrome', { skip: !chrome && 'Chrome not installed', timeout: 120_000 }, async () => {
  const b = buildOnce();
  const browser = await launch({ chrome });
  try {
    const page = await browser.open(pathToFileURL(b.html).href, { width: 1280 });
    const o = await page.evaluate(PROBE, { awaitPromise: true });
    assert.deepEqual(page.errors, []);
    assert.deepEqual(o.init, ['80', '120', '1,280', '200', '4.4'], 'start = 서버 3초 멈춤 × 고정 간격');
    assert.equal(o.initT, 70, 'no autoplay: the apparatus starts at its end state');
    assert.match(o.initPrev, /손잡이를 바꾸면/);
    assert.deepEqual(o.preset, ['199', '75']);
    assert.match(o.presetPrev, /방금 전 80 → ▲119 나아짐/);
    assert.equal(o.pressed, 'true');
    assert.match(o.legend, /방금 전 · 고정 간격/);
    assert.notEqual(o.live, '199', 'dragging a knob recomputes before release');
    assert.equal(o.knobOut, '1,000명');
    assert.equal(o.scnAfterKnob, '', 'scenario select falls back to 직접 맞춘 값');
    assert.equal(o.jitterNone, 'none');
    assert.deepEqual(o.normal, ['40', '40']);
    assert.ok(o.playing && o.tPlaying > 0 && o.tPlaying < 70, `play advances time: ${o.tPlaying}`);
    assert.match(o.playLabel, /멈춤/);
    assert.ok(o.paused);
    assert.equal(o.afterRight, 2);
    assert.equal(o.afterLeft, 1);
    assert.ok(o.spacePlays && o.spacePauses);
    assert.equal(o.view, 25);
    assert.deepEqual(o.task2.slice(0, 2), ['199', '75']);
    assert.match(o.task2[2], /방금 전 100 → ▲99/);
    assert.match(o.task2Msg, /맞췄어요/);
    assert.equal(o.task1[2], '1,000명');
    assert.ok(o.answers.every((a) => !/[—?]/.test(a)), JSON.stringify(o.answers));
    assert.match(o.answers[1], /200\/초에서 75\/초로/);
    assert.match(o.answers[1], /100명에서 199명으로/);
    assert.match(o.answers[1], /384번/);
    assert.match(o.answers[2], /성공 40명, 총 호출 40번/);
    assert.deepEqual(o.checks, []);
    await page.close();

    const rpage = await browser.open(pathToFileURL(b.html).href, { width: 1280, reduced: true });
    const r = await rpage.evaluate(`(() => { const st = window.__lab.state; document.getElementById('lab-restart').click(); const t0 = st.T; document.getElementById('lab-play').click(); return { t0, t: st.T, playing: st.playing }; })()`);
    assert.deepEqual(r, { t0: 0, t: 70, playing: false }, 'reduced motion: play jumps to the end state');
    assert.deepEqual(rpage.errors, []);
    await rpage.close();
  } finally {
    browser.close();
  }
});
