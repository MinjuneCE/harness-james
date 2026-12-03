import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { findChrome, launch } from '../lib/chrome.mjs';
import { expandBranches, scenesOf, validate } from '../templates/replay.mjs';
import { ROOT, node, tmp } from './helpers.mjs';

const EX = join(ROOT, 'examples');
const load = (name) => JSON.parse(readFileSync(join(EX, name, 'viz.json'), 'utf8'));
const clone = (x) => JSON.parse(JSON.stringify(x));

test('replay validate accepts both replay examples', () => {
  assert.deepEqual(validate(load('backoff-replay')), []);
  assert.deepEqual(validate(load('oauth-code-flow')), []);
});

test('replay validate accepts plain steps without branches', () => {
  const d = { stage: { actors: [{ id: 'a', name: '가' }, { id: 'b', name: '나' }], steps: [{ title: '보내요', from: 'a', to: 'b', label: '요청' }, { title: '끝', outcome: { tone: 'ok', text: '끝나요' } }] } };
  assert.deepEqual(validate(d), []);
  assert.deepEqual(scenesOf(d).map((s) => s.id), ['scene-1', 'scene-2']);
});

test('replay validate reports wrong actors, messages, rows and forks in Korean', () => {
  const d = load('backoff-replay');
  const bad = clone(d);
  bad.stage.actors = [bad.stage.actors[0]];
  assert.ok(validate(bad).some((e) => e.startsWith('stage.actors: 등장인물을 2~4명')));

  const msg = clone(d);
  msg.stage.branches[0].steps[0].to = 'nobody';
  msg.stage.branches[0].steps[0].reply.tone = 'great';
  const errs = validate(msg);
  assert.ok(errs.some((e) => e.startsWith('stage.branches[0].steps[0].to:')), errs.join('\n'));
  assert.ok(errs.some((e) => e.startsWith('stage.branches[0].steps[0].reply:')), errs.join('\n'));

  const rows = clone(d);
  delete rows.stage.table;
  assert.ok(validate(rows).some((e) => /rows: stage\.table을 먼저/.test(e)));

  const fork = clone(d);
  fork.stage.branches[2].fork = { from: 'nojitter', after: 99 };
  assert.ok(validate(fork).some((e) => e.startsWith('stage.branches[2].fork.after: 0~')));
  fork.stage.branches[2].fork = { from: 'later', after: 1 };
  assert.ok(validate(fork).some((e) => e.startsWith('stage.branches[2].fork.from:')));

  const cell = clone(d);
  cell.stage.branches[0].steps[0].rows[0].cells[1] = { text: '503', mark: 'boom' };
  assert.ok(validate(cell).some((e) => /cells\[1\]: 글, null, \{text, mark\}/.test(e)));
  assert.deepEqual(validate({ stage: 'x' }), ['stage: 객체로 적어요.']);
});

test('replay scenesOf numbers the first branch first and flags only steps a fork adds', () => {
  const d = load('backoff-replay');
  const scenes = scenesOf(d);
  assert.equal(scenes.length, 21);
  assert.deepEqual(scenes.slice(0, 7).map((s) => s.branch), new Array(7).fill(undefined));
  assert.deepEqual(scenes.slice(7, 13).map((s) => s.branch), new Array(6).fill('지터 끄기'));
  assert.deepEqual(scenes.slice(13).map((s) => s.branch), new Array(8).fill('끝까지 실패하면?'));
  assert.equal(scenes[4].title, '요청 3 → 429 + Retry-After: 2');
  const branches = expandBranches(d.stage);
  assert.deepEqual(branches.map((b) => b.items.length), [7, 7, 14], 'fail branch shares six steps and adds eight');
  assert.deepEqual(branches[2].items.map((it) => it.n), [1, 2, 3, 4, 5, 6, 14, 15, 16, 17, 18, 19, 20, 21]);
});

test('replay scenesOf resolves term markup in titles', () => {
  const d = { terms: { st: { name: '상태 값', def: '값이에요.' } }, stage: { actors: [{ id: 'a', name: '가' }, { id: 'b', name: '나' }], steps: [{ title: '[[st]] 확인 `x`' }, { title: '**굵게** [[st|다른 이름]]' }] } };
  assert.deepEqual(scenesOf(d).map((s) => s.title), ['상태 값 확인 x', '굵게 다른 이름']);
});

for (const [name, count] of [['backoff-replay', 21], ['oauth-code-flow', 18]]) {
  test(`builds the ${name} example and passes viz-check, also as a publish copy`, () => {
    const dir = tmp('lv-replay-');
    const r = node('viz-build.mjs', [join(EX, name), '--out', join(dir, 'out'), '--publish-dir', join(dir, 'pub')]);
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, new RegExp(`장면 ${count}개`));
    const c = node('viz-check.mjs', [join(dir, 'out', 'visual.html')]);
    assert.equal(c.code, 0, c.out);
    const p = node('viz-check.mjs', [join(dir, 'pub', 'visual.html'), '--publish', '--json', join(dir, 'out', 'visual.json')]);
    assert.equal(p.code, 0, p.out);
    const html = readFileSync(join(dir, 'out', 'visual.html'), 'utf8');
    assert.match(html, /viz:engine:start replay-engine/);
    assert.match(html, /<li id="scene-1" data-scene="0">/, 'the first branch scene list is prerendered');
  });
}

const chrome = findChrome();
test('runs the backoff-replay example in headless Chrome with every number check passing', { skip: !chrome && 'Chrome not installed', timeout: 180_000 }, () => {
  const dir = tmp('lv-replay-run-');
  assert.equal(node('viz-build.mjs', [join(EX, 'backoff-replay'), '--out', dir]).code, 0);
  const r = node('viz-run.mjs', [join(dir, 'visual.html')]);
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /PASS  vizcheck  \[1280 light\] 숫자 확인 13행 모두 맞아요/);
  assert.equal((r.out.match(/PASS  branch-hash/g) || []).length, 14);
});

function guideExample(file) {
  const md = readFileSync(join(ROOT, 'guide', file), 'utf8');
  const sec = md.slice(md.indexOf('## 짧은 예'));
  const json = /```json\n([\s\S]*?)```/.exec(sec)[1];
  const js = /```js\n([\s\S]*?)```/.exec(sec);
  return { stage: JSON.parse(`{${json}}`).stage, model: js ? js[1] : null };
}

test('the short example in guide/replay.md validates and builds', () => {
  const { stage } = guideExample('replay.md');
  const d = load('backoff-replay');
  d.stage = stage;
  d.terms = {};
  d.learn = ['하나', '둘', '셋'];
  d.definition = '짧은 예예요.';
  d.recap = { core: ['하나예요.', '둘이에요.', '셋이에요.'], myths: [{ claim: '오해예요.', fix: '바로잡아요.' }], simplified: ['단순해요.'] };
  assert.deepEqual(validate(d), []);
  const src = tmp('lv-replay-guide-');
  writeFileSync(join(src, 'viz.json'), JSON.stringify(d));
  const r = node('viz-build.mjs', [src, '--out', join(src, 'out')]);
  assert.equal(r.code, 0, r.err);
  assert.equal(node('viz-check.mjs', [join(src, 'out', 'visual.html')]).code, 0);
});

test('replay page answers play, pause, step, scrub, branch switch and actor clicks in headless Chrome', { skip: !chrome && 'Chrome not installed', timeout: 120_000 }, async () => {
  const dir = tmp('lv-replay-ui-');
  assert.equal(node('viz-build.mjs', [join(EX, 'backoff-replay'), '--out', dir]).code, 0);
  const browser = await launch({ chrome });
  try {
    const page = await browser.open(pathToFileURL(join(dir, 'visual.html')).href, { width: 390 });
    const ev = (js) => page.evaluate(`(async () => { ${js} })()`, { awaitPromise: true });
    const key = (k) => ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true, cancelable: true }));`);
    const state = () => ev('const s = __replay.engine.state(); return { idx: s.idx, local: s.local, pos: s.pos, total: s.total, playing: s.playing };');
    assert.deepEqual(await state(), { idx: 0, local: 0, pos: 0, total: (await state()).total, playing: false }, 'no autoplay');
    await key(' ');
    await new Promise((r) => setTimeout(r, 500));
    const playing = await state();
    assert.ok(playing.playing && playing.pos > 0, 'Space plays');
    await key(' ');
    const paused = await state();
    await new Promise((r) => setTimeout(r, 300));
    assert.equal((await state()).pos, paused.pos, 'Space pauses');
    await ev('__replay.engine.first();');
    await key('ArrowRight');
    await new Promise((r) => setTimeout(r, 2200));
    assert.deepEqual(await state().then((s) => [s.idx, s.local, s.playing]), [0, 1, false], '→ plays to the end of scene 1');
    assert.match(await ev("return document.querySelector('#rp-table tbody').textContent;"), /503/);
    await key('ArrowLeft');
    assert.equal((await state()).pos, 0, '← goes back to the start');
    await ev("const t = document.querySelector('.rp-track'); const r = t.getBoundingClientRect(); t.dispatchEvent(new PointerEvent('pointerdown', { clientX: r.left + r.width * 0.5, clientY: r.top + 4, bubbles: true, pointerId: 1 })); t.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));");
    const mid = await state();
    assert.ok(Math.abs(mid.pos / mid.total - 0.5) < 0.02, 'dragging the track scrubs');
    await ev("document.getElementById('rp-actor-0').click();");
    assert.match(await ev("return document.getElementById('rp-inside').hidden ? '' : document.getElementById('rp-inside').textContent;"), /우리 서버가 기억하는 것/);
    await ev("const r = document.querySelector('input[name=rp-branch][value=fail]'); r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); __replay.engine.goToScene(13);");
    assert.match(await ev("return document.getElementById('rp-outcome').textContent;"), /포기/);
    assert.equal(await ev("return document.querySelectorAll('#rp-scenes li').length;"), 14);
    assert.deepEqual(await ev('return __vizCheck().filter((r) => !r.ok);'), []);
    assert.deepEqual(page.errors, []);
    await page.close();
  } finally {
    browser.close();
  }
});
