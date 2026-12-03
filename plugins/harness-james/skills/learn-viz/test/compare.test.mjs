import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { findChrome, launch } from '../lib/chrome.mjs';
import { scenesOf, situationOrder, validate } from '../templates/compare.mjs';
import { ROOT, node, tmp } from './helpers.mjs';

const EX = join(ROOT, 'examples', 'backoff-compare');
const data = () => JSON.parse(readFileSync(join(EX, 'viz.json'), 'utf8'));

test('compare validate accepts the backoff-compare example', () => {
  assert.deepEqual(validate(data()), []);
});

test('compare validate reports wrong lanes, scenes, metrics and verdict rules in Korean', () => {
  const d = data();
  d.stage.lanes = ['fixed', 'nope'];
  d.stage.situations[0].scenes[1].end = 0.5;
  d.stage.metrics[0].better = 'more';
  d.stage.verdict.notes[0].if = ['bigger:served'];
  d.stage.verdict.line[2].if = 'same';
  const errs = validate(d);
  for (const re of [/^stage\.lanes\[1\]: options의 key/, /^stage\.situations\[0\]\.scenes\[1\]\.end: 앞 장면\(1\)보다 큰 숫자/, /^stage\.metrics\[0\]\.better:/,
    /^stage\.verdict\.notes\[0\]\.if: 모르는 조건이에요: "bigger:served"/, /^stage\.verdict\.line: 마지막 규칙은 조건 없이/]) {
    assert.ok(errs.some((e) => re.test(e)), `${re}\n${errs.join('\n')}`);
  }
  const few = data();
  few.stage.options = few.stage.options.slice(0, 1);
  assert.ok(validate(few).some((e) => e.startsWith('stage.options: 비교할 방식을 2~6개')));
});

test('compare scenesOf lists the default situation first and flags the others as branches', () => {
  const scenes = scenesOf(data());
  assert.deepEqual(scenes.map((s) => s.id), Array.from({ length: 9 }, (_, i) => `scene-${i + 1}`));
  assert.deepEqual(scenes.map((s) => s.branch ?? null), [null, null, null, null, '평소', '평소', '순간 폭주', '순간 폭주', '순간 폭주']);
  const d = data();
  d.stage.situation = 'burst';
  assert.deepEqual(situationOrder(d.stage).map((s) => s.key), ['burst', 'outage', 'normal']);
  assert.equal(scenesOf(d)[0].title, '400명이 0.5초에 몰려요');
});

test('compare example model.js keeps the shared simulation block unchanged and matches the brief numbers', () => {
  const sim = readFileSync(join(ROOT, 'test', 'fixtures', 'shared-sim.js'), 'utf8');
  const block = (s) => s.slice(s.indexOf('// ---- shared retry simulation'), s.indexOf('// ---- end of shared block ----'));
  const model = readFileSync(join(EX, 'model.js'), 'utf8');
  assert.equal(block(model), block(sim));
  const ctx = vm.createContext({});
  vm.runInContext(`${model}\n;globalThis.M = MODEL;`, ctx);
  const rows = ctx.M.checks();
  assert.equal(rows.length, 15);
  for (const r of rows) assert.deepEqual(JSON.parse(JSON.stringify(r.got)), JSON.parse(JSON.stringify(r.want)), r.name);
  const run = ctx.M.run('jitter', 'outage');
  assert.equal(run.perSec.length, 70);
  assert.equal(run.cum.ok[run.cum.ok.length - 1], 199);
  assert.deepEqual(JSON.parse(JSON.stringify(run.band)), [0, 3]);
});

test('builds the backoff-compare example and passes viz-check, also as a publish copy', () => {
  const dir = tmp('lv-compare-');
  const r = node('viz-build.mjs', [EX, '--out', join(dir, 'out'), '--publish-dir', join(dir, 'pub')]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /장면 9개/);
  assert.equal(node('viz-check.mjs', [join(dir, 'out', 'visual.html')]).code, 0);
  const p = node('viz-check.mjs', [join(dir, 'pub', 'visual.html'), '--publish', '--json', join(dir, 'out', 'visual.json')]);
  assert.equal(p.code, 0, p.out);
});

const chrome = findChrome();
test('runs the backoff-compare example in headless Chrome with every number check passing', { skip: !chrome && 'Chrome not installed', timeout: 180_000 }, () => {
  const dir = tmp('lv-compare-run-');
  assert.equal(node('viz-build.mjs', [EX, '--out', dir]).code, 0);
  const r = node('viz-run.mjs', [join(dir, 'visual.html')]);
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /PASS  vizcheck  \[1280 light\] 숫자 확인 2\d행 모두 맞아요/);
});

test('the short example in guide/compare.md validates and builds', () => {
  const md = readFileSync(join(ROOT, 'guide', 'compare.md'), 'utf8');
  const sec = md.slice(md.indexOf('## 짧은 예'));
  const d = data();
  d.stage = JSON.parse(`{${/```json\n([\s\S]*?)```/.exec(sec)[1]}}`).stage;
  d.terms = {};
  d.learn = ['하나', '둘', '셋'];
  d.definition = '짧은 예예요.';
  d.recap = { core: ['하나예요.', '둘이에요.', '셋이에요.'], myths: [{ claim: '오해예요.', fix: '바로잡아요.' }], simplified: ['단순해요.'] };
  assert.deepEqual(validate(d), []);
  const src = tmp('lv-compare-guide-');
  writeFileSync(join(src, 'viz.json'), JSON.stringify(d));
  writeFileSync(join(src, 'model.js'), /```js\n([\s\S]*?)```/.exec(sec)[1]);
  const r = node('viz-build.mjs', [src, '--out', join(src, 'out')]);
  assert.equal(r.code, 0, r.err);
  assert.equal(node('viz-check.mjs', [join(src, 'out', 'visual.html')]).code, 0);
});

test('compare page answers play, pause, step, scrub, lane, situation, range and diff controls in headless Chrome', { skip: !chrome && 'Chrome not installed', timeout: 120_000 }, async () => {
  const dir = tmp('lv-compare-ui-');
  assert.equal(node('viz-build.mjs', [EX, '--out', dir]).code, 0);
  const browser = await launch({ chrome });
  try {
    const page = await browser.open(pathToFileURL(join(dir, 'visual.html')).href, { width: 1280 });
    const ev = (js) => page.evaluate(`(async () => { ${js} })()`, { awaitPromise: true });
    const key = (k) => ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true, cancelable: true }));`);
    const state = () => ev('const s = __compare.engine.state(); return { idx: s.idx, pos: s.pos, total: s.total, playing: s.playing };');
    const s0 = await state();
    assert.ok(s0.pos === s0.total && !s0.playing, 'opens on the end state without playing');
    assert.match(await ev('return __compare.verdict();'), /성공 80 대 199/);
    await key(' ');
    await new Promise((r) => setTimeout(r, 500));
    const p1 = await state();
    assert.ok(p1.playing && p1.pos > 0 && p1.pos < p1.total, 'Space replays from 0');
    await key(' ');
    const p2 = await state();
    await new Promise((r) => setTimeout(r, 300));
    assert.equal((await state()).pos, p2.pos, 'Space pauses');
    await ev('__compare.engine.first();');
    await key('ArrowRight');
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal((await state()).pos, 1, '→ plays to the end of scene 1 (1초)');
    await ev("const t = document.querySelector('.rp-track'); const r = t.getBoundingClientRect(); t.dispatchEvent(new PointerEvent('pointerdown', { clientX: r.left + r.width * 0.25, clientY: r.top + 4, bubbles: true, pointerId: 1 })); t.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));");
    assert.ok(Math.abs((await state()).pos - 5) < 0.3, 'dragging the track scrubs to 5초');
    assert.match(await ev("return document.getElementById('cp-count-R').textContent;"), /성공 77명/);
    await ev("const s = document.getElementById('cp-opt-L'); s.value = 'exp'; s.dispatchEvent(new Event('change', { bubbles: true }));");
    assert.match(await ev('return __compare.verdict();'), /성공 100 대 199/);
    await ev("document.getElementById('cp-diff').click();");
    assert.equal(await ev("return !document.getElementById('cp-diff-panel').hidden && document.getElementById('cp-load-L').hidden;"), true);
    await ev("const r = document.querySelector('input[name=cp-sit][value=normal]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true }));");
    assert.match(await ev('return __compare.verdict();'), /차이가 없어요/);
    await ev("const r = document.querySelector('input[name=cp-range][value=\"70\"]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true }));");
    assert.equal((await state()).total, 70);
    assert.deepEqual(await ev('return __vizCheck().filter((r) => !r.ok);'), []);
    assert.deepEqual(page.errors, []);
    await page.close();
  } finally {
    browser.close();
  }
});
