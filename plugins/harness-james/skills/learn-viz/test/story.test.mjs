import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import vm from 'node:vm';
import { findChrome, launch } from '../lib/chrome.mjs';
import { loadViz } from '../lib/frame.mjs';
import { ROOT, node, tmp } from './helpers.mjs';

const EXAMPLE = join(ROOT, 'examples', 'backoff-story');
const story = await import(pathToFileURL(join(ROOT, 'templates', 'story.mjs')).href);
const example = () => JSON.parse(readFileSync(join(EXAMPLE, 'viz.json'), 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function buildExample() {
  const dir = tmp('lv-story-');
  const out = join(dir, 'out');
  const pub = join(dir, 'pub');
  const r = node('viz-build.mjs', [EXAMPLE, '--out', out, '--publish-dir', pub]);
  assert.equal(r.code, 0, r.err);
  return { dir, out, pub, html: readFileSync(join(out, 'visual.html'), 'utf8'), visual: JSON.parse(readFileSync(join(out, 'visual.json'), 'utf8')) };
}

test('validate accepts the backoff story example', () => {
  assert.deepEqual(story.validate(example()), []);
});

test('validate names the stage field to fix', () => {
  const cases = [
    [(d) => { d.stage = []; }, /^stage: 객체/],
    [(d) => { d.stage.scenes = [d.stage.scenes[0]]; }, /^stage\.scenes: 장면을 2~12개/],
    [(d) => { delete d.stage.scenes[1].title; }, /^stage\.scenes\[1\]\.title:/],
    [(d) => { d.stage.scenes[0].text = []; }, /^stage\.scenes\[0\]\.text:/],
    [(d) => { d.stage.scenes[0].text.push({ list: [] }); }, /^stage\.scenes\[0\]\.text\[4\]:/],
    [(d) => { d.stage.scenes[1].covers = [4]; }, /^stage\.scenes\[1\]\.covers:/],
    [(d) => { d.stage.legend[0].mark = 'red'; }, /^stage\.legend\[0\]\.mark:/],
    [(d) => { d.stage.legendScenes = [9]; }, /^stage\.legendScenes:/],
    [(d) => { d.stage.smallBelow = 20; }, /^stage\.smallBelow:/],
    [(d) => { d.stage.scenes[3].controls[0].type = 'slider'; }, /controls\[0\]\.type:/],
    [(d) => { delete d.stage.scenes[3].controls[0].off; }, /controls\[0\]\.off:/],
    [(d) => { d.stage.scenes[3].controls[0].key = 'Jitter'; }, /controls\[0\]\.key:/],
    [(d) => { d.stage.scenes[4].controls[1].key = 'jitter'; }, /controls\[1\]\.key: "jitter"를 다른 종류/],
    [(d) => { d.stage.scenes[4].controls[0].items[2].id = 'random'; }, /items\[2\]\.id: 겹쳐요/],
    [(d) => { d.stage.scenes[4].controls[0].value = 'nope'; }, /controls\[0\]\.value:/],
    [(d) => { d.stage.scenes[4].controls[0].items = [{ text: 'x' }]; }, /controls\[0\]\.items:/],
  ];
  for (const [edit, re] of cases) {
    const d = example();
    edit(d);
    const errs = story.validate(d);
    assert.ok(errs.some((e) => re.test(e)), `expected ${re} in ${JSON.stringify(errs)}`);
  }
});

test('scenesOf lists one scene per stage scene with covers', () => {
  const s = story.scenesOf(example());
  assert.deepEqual(s.map((x) => x.id), ['scene-1', 'scene-2', 'scene-3', 'scene-4', 'scene-5']);
  assert.equal(s[0].title, '서버가 3초 멈췄어요');
  assert.equal(s[0].covers, undefined);
  assert.deepEqual(s[3].covers, [3]);
});

test('stageHtml prerenders every card, control and alternate text for the text checker', () => {
  const html = story.stageHtml(example(), loadViz());
  for (let n = 1; n <= 5; n += 1) assert.match(html, new RegExp(`<article class="st-step[^"]*" id="scene-${n}" data-n="${n}">`));
  assert.match(html, /<span class="st-num">장면 4 \/ 5<\/span>/);
  assert.match(html, /<button type="button" data-go="5" aria-label="장면 5: 공식과 주의점">5<\/button>/);
  assert.match(html, /class="st-toggle" data-key="jitter" data-scene="4" aria-pressed="true"/);
  assert.match(html, /<p data-v="off" hidden>지터를 끄면 장면 3과 같아요/, 'the off hint is in the page, hidden');
  assert.match(html, /<p data-for="retry" hidden><strong>Retry-After:<\/strong>/, 'chip notes from both groups share one note box');
  assert.equal((html.match(/class="st-chip-note"/g) || []).length, 1, 'two chip groups with one key get one note box');
  assert.match(html, /<span class="term" data-term="503" tabindex="0">503<\/span>/);
  assert.match(html, /<i style="left:20\.000%"><\/i>/, 'progress ticks sit between scenes');
  assert.match(html, /class="legend st-legend" data-scenes="1 2 3 4"/);
});

test('stageHtml escapes stage text', () => {
  const d = example();
  d.stage.scenes[0].title = '<img src=x onerror=alert(1)>';
  d.stage.scenes[3].controls[0].on = '<b>켜짐</b>';
  const html = story.stageHtml(d, loadViz());
  assert.ok(!/<img src=x/.test(html));
  assert.ok(!/<b>켜짐/.test(html));
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('example model reproduces the agreed simulation numbers without a page', () => {
  const ctx = vm.createContext({});
  vm.runInContext(`${readFileSync(join(EXAMPLE, 'model.js'), 'utf8')}\n;globalThis.__m = MODEL;`, ctx);
  const rows = ctx.__m.checks();
  assert.equal(rows.length, 18);
  for (const r of rows) assert.equal(r.got, r.want, r.name);
  for (const k of ['mount', 'render', 'resize', 'title']) assert.equal(typeof ctx.__m[k], 'function', `MODEL.${k}`);
});

test('example model keeps the shared simulation block unchanged', () => {
  const sim = readFileSync(join(ROOT, 'test', 'fixtures', 'shared-sim.js'), 'utf8');
  const block = /\/\/ ---- shared retry simulation[\s\S]*?\/\/ ---- end of shared block ----/.exec(sim)[0];
  assert.ok(readFileSync(join(EXAMPLE, 'model.js'), 'utf8').includes(block));
});

test('builds the example into a story page with five scenes and passes viz-check', () => {
  const b = buildExample();
  assert.deepEqual(b.visual.scenes.map((s) => s.id), ['scene-1', 'scene-2', 'scene-3', 'scene-4', 'scene-5']);
  assert.equal(b.visual.format, 'story');
  assert.match(b.html, /<b>형식 ①<\/b> 스크롤 이야기형/);
  assert.ok(!/\/\*@@|<!--@@/.test(b.html));
  const full = node('viz-check.mjs', [join(b.out, 'visual.html')]);
  assert.equal(full.code, 0, full.out);
  const pub = node('viz-check.mjs', [join(b.pub, 'visual.html'), '--publish', '--json', join(b.out, 'visual.json')]);
  assert.equal(pub.code, 0, pub.out);
});

const chrome = findChrome();
test('story page reacts to scroll, jump buttons, toggle, chips and chart keys in headless Chrome', { skip: !chrome && 'Chrome not installed', timeout: 120_000 }, async () => {
  const b = buildExample();
  const url = pathToFileURL(join(b.out, 'visual.html')).href;
  const browser = await launch({ chrome });
  const S = 'JSON.stringify({ s: window.__vizStory.state(), d: { ...document.getElementById("st-draw").dataset } })';
  const read = async (page) => JSON.parse(await page.evaluate(S));
  try {
    const page = await browser.open(url, { width: 1280, height: 860 });
    let r = await read(page);
    assert.equal(r.s.n, 1, 'page starts on scene 1');
    assert.equal(r.d.policy, 'first');
    for (const [n, policy] of [[2, 'fixed'], [3, 'exp'], [4, 'jitter'], [5, 'formula']]) {
      await page.evaluate(`window.__vizStory.go(${n}); window.scrollBy(0, 150)`);
      await sleep(150);
      r = await read(page);
      assert.equal(r.s.n, n, `scrolling to scene ${n}`);
      assert.equal(r.d.policy, policy);
      assert.ok(r.s.p > 0 && r.s.p < 1, `p inside scene ${n}: ${r.s.p}`);
    }
    await page.evaluate('document.querySelector(\'.st-nav button[data-go="2"]\').click()');
    await sleep(1200);
    r = await read(page);
    assert.equal(r.s.n, 2, 'jump button scrolls to scene 2');
    const t1 = Number(r.d.t);
    await page.evaluate('window.scrollBy(0, 200)');
    await sleep(150);
    assert.ok(Number((await read(page)).d.t) > t1, 'scrolling further moves stage time forward');

    await page.evaluate(`(() => { const s = document.querySelectorAll('#st-draw svg')[1]; s.focus();
      for (let i = 0; i < 3; i += 1) s.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); })()`);
    assert.match(await page.evaluate("document.querySelector('.ctip').textContent"), /^2–3초 · 호출 200번/);
    await page.evaluate(`document.querySelectorAll('#st-draw .st-hit')[0].dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))`);
    assert.match(await page.evaluate("document.querySelector('.ctip').textContent"), /^0–1초/);
    await page.evaluate(`document.querySelectorAll('#st-draw svg')[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    assert.equal(await page.evaluate("document.querySelector('.ctip').hidden"), true);

    await page.evaluate("document.querySelector('.st-toggle[data-key=\"jitter\"]').click()");
    await sleep(1200);
    r = await read(page);
    assert.equal(r.s.n, 4, 'toggle outside its scene scrolls to scene 4');
    assert.equal(r.s.controls.jitter, false);
    assert.equal(r.d.policy, 'exp', 'jitter off draws the backoff run');
    assert.match(r.s.title, /지터 꺼짐/);

    await page.evaluate("document.querySelector('.st-chip[data-id=\"cap\"]').click()");
    await sleep(1200);
    r = await read(page);
    assert.equal(r.s.n, 5);
    assert.equal(r.d.part, 'cap');
    assert.equal(await page.evaluate("[...document.querySelectorAll('.st-chip-note [data-for]')].filter((p) => !p.hidden).map((p) => p.dataset.for).join()"), 'cap');
    assert.equal(await page.evaluate("[...document.querySelectorAll('#st-draw [data-part].is-on')].length"), 2, 'cap line and ceiling curve light up');
    assert.deepEqual(page.errors, []);
    await page.close();

    const reduced = await browser.open(url, { width: 1280, height: 860, reduced: true });
    await reduced.evaluate('window.__vizStory.go(3)');
    r = await read(reduced);
    assert.equal(r.s.p, 1, 'reduced motion jumps to the end state');
    assert.equal(r.d.t, '64.0');
    await reduced.close();

    const narrow = await browser.open(`${url}#scene-3`, { width: 390, height: 844 });
    r = await read(narrow);
    assert.equal(r.s.n, 3, 'opening #scene-3 on a phone lands on scene 3 below the sticky stage');
    assert.equal(r.s.small, true);
    await narrow.close();
  } finally {
    browser.close();
  }
});
