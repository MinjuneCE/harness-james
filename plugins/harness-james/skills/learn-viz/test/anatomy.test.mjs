import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { findChrome, launch } from '../lib/chrome.mjs';
import { loadViz } from '../lib/frame.mjs';
import { ROOT, node, tmp } from './helpers.mjs';

const T = await import(pathToFileURL(join(ROOT, 'templates', 'anatomy.mjs')).href);
const EX = join(ROOT, 'examples');
const readSrc = (name) => JSON.parse(readFileSync(join(EX, name, 'viz.json'), 'utf8'));
const viz = loadViz();
const chrome = findChrome();

function loadModel(name) {
  const ctx = vm.createContext({ TextEncoder, TextDecoder });
  vm.runInContext(`${readFileSync(join(EX, name, 'model.js'), 'utf8')}\n;globalThis.__m = MODEL;`, ctx);
  return ctx.__m;
}
const plain = (v) => JSON.parse(JSON.stringify(v));
function buildExample(name) {
  const dir = tmp('lv-anatomy-');
  const out = join(dir, 'out');
  const pub = join(dir, 'pub');
  const r = node('viz-build.mjs', [join(EX, name), '--out', out, '--publish-dir', pub]);
  assert.equal(r.code, 0, r.err + r.out);
  return { dir, out, pub, html: readFileSync(join(out, 'visual.html'), 'utf8'), visual: JSON.parse(readFileSync(join(out, 'visual.json'), 'utf8')) };
}

const ANATOMY_PROBE = (reduced) => `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (s) => document.querySelector(s);
  const fire = (el) => el.dispatchEvent(new Event('input', { bubbles: true }));
  const r = {};
  const cover = q('#anat-cover');
  const slider = q('#anat-explode');
  const btn = q('#anat-toggle');
  const layers = [...document.querySelectorAll('.layer')];
  r.start = Number(slider.value);
  btn.click(); await wait(${reduced ? 50 : 800});
  r.afterToggle = Number(slider.value);
  btn.click(); await wait(${reduced ? 50 : 800});
  r.afterToggle2 = Number(slider.value);
  slider.value = '0'; fire(slider); await wait(50);
  r.assembledInert = layers.every((L) => L.inert) && !cover.inert && getComputedStyle(cover).visibility === 'visible';
  const part = cover.querySelector('[data-piece]');
  if (part) {
    part.focus();
    part.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await wait(50);
    const n = cover.querySelector('.piece-note');
    r.coverPiece = part.classList.contains('on') && !n.hidden && n.textContent.length > 10;
    part.click(); await wait(30);
  }
  slider.value = '100'; fire(slider); await wait(50);
  r.coverHidden = getComputedStyle(cover).visibility === 'hidden' && cover.inert;
  const tops = layers.map((L) => parseInt(L.style.top, 10));
  r.layersApart = tops.every((t, i) => i === 0 || t > tops[i - 1] + 40);
  const h0 = layers[1].offsetHeight;
  const cb = q('[data-show="1"]');
  cb.click(); await wait(80);
  r.toggleOff = layers[1].classList.contains('off') && layers[1].offsetHeight < h0 && layers[1].querySelector('[data-state]').textContent.length > 0;
  cb.click(); await wait(80);
  r.toggleOn = !layers[1].classList.contains('off') && layers[1].offsetHeight === h0;
  const pieceEls = [...document.querySelectorAll('.layer [data-piece]')];
  r.pieceCount = pieceEls.length;
  const focusIds = new Set([...document.querySelectorAll('.chart [data-focus]')].flatMap((el) => el.getAttribute('data-focus').split(/\\s+/)));
  const p = pieceEls.find((b) => focusIds.has(b.dataset.piece)) || pieceEls.find((b) => b.closest('.blk-formula')) || pieceEls[0];
  p.focus(); p.click(); await wait(50);
  const note = p.closest('[data-note-host]').querySelector('.piece-note');
  r.pieceOn = p.classList.contains('on') && p.getAttribute('aria-pressed') === 'true' && !note.hidden && note.textContent.length > 10;
  const chart = q('.chart svg');
  r.chartDrawn = !!chart && chart.childElementCount > 3;
  r.chartDims = chart ? chart.querySelectorAll('.dim').length : 0;
  p.click(); await wait(50);
  r.pieceOff = !p.classList.contains('on');
  const ch = [...document.querySelectorAll('[data-choice]')].find((b) => b.getAttribute('aria-pressed') === 'false');
  const ro = q('.readout');
  const before = ro ? ro.textContent : '';
  ch.click(); await wait(50);
  r.choicePressed = ch.getAttribute('aria-pressed') === 'true';
  r.readoutChanged = ro ? ro.textContent !== before : null;
  const hit = q('.chart [data-set]');
  if (hit) {
    hit.dispatchEvent(new MouseEvent('click', { bubbles: true })); await wait(30);
    r.chartSetPressed = [...document.querySelectorAll('[data-choice]')].some((b) => b.getAttribute('aria-pressed') === 'true' && b !== ch);
  }
  const demo = q('[data-demo]');
  const idle = demo.querySelector('[data-out]').textContent;
  demo.querySelector('[data-play]').click(); await wait(${reduced ? 300 : 4200});
  r.demoOut = demo.querySelector('[data-out]').textContent;
  r.demoChanged = r.demoOut !== idle && r.demoOut.length > 0;
  r.demoOk = !!demo.querySelector('[data-out] .mk-ok');
  r.demoEnvs = demo.querySelectorAll('.env').length;
  r.demoLedger = demo.querySelector('[data-ledger]').textContent;
  const sw = demo.querySelector('[data-switch]');
  if (sw) {
    sw.click(); await wait(30);
    r.switchHidesLines = [...document.querySelectorAll('[data-when],[data-unless]')].some((el) => el.hidden);
    demo.querySelector('[data-play]').click(); await wait(${reduced ? 300 : 4200});
    r.demoAltOut = demo.querySelector('[data-out]').textContent;
    r.demoFail = !!demo.querySelector('[data-out] .mk-fail');
    sw.click(); await wait(30);
  }
  const act = q('[data-action="demo"]');
  if (act) { act.click(); await wait(${reduced ? 300 : 4200}); r.lineRunsDemo = !!demo.querySelector('[data-out] .mk-ok'); }
  r.running = document.getAnimations().filter((a) => a.playState === 'running').length;
  r.badChecks = window.__vizCheck().filter((x) => !x.ok).map((x) => x.name + ' ' + JSON.stringify(x.got));
  r.overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  return r;
})()`;

test('validate accepts both anatomy examples', () => {
  for (const name of ['backoff-anatomy', 'jwt-structure']) assert.deepEqual(T.validate(readSrc(name)), [], name);
});

const BAD = [
  ['missing stage title', (s) => { delete s.title; }, /stage\.title/],
  ['explode outside 0..1', (s) => { s.explode = 2; }, /stage\.explode/],
  ['one layer only', (s) => { s.layers = s.layers.slice(0, 1); }, /stage\.layers: 층을 2~6개/],
  ['unknown block type', (s) => { s.layers[0].blocks[0].type = 'table'; }, /stage\.layers\[0\]\.blocks\[0\]\.type/],
  ['line pointing at a missing piece', (s) => { s.layers[0].blocks[0].lines[1].piece = 'ghost'; }, /없는 조각 "ghost"/],
  ['piece that nothing can click', (s) => { s.pieces.extra = { name: '남는 조각', text: '설명' }; }, /stage\.pieces\.extra: 어디에서도/],
  ['choice var without a start value', (s) => { delete s.vars.ra; }, /blocks\[2\]\.var: stage\.vars/],
  ['flow on the last layer', (s) => { s.layers[2].flow = { label: '끝' }; }, /마지막 층에는/],
  ['bad condition', (s) => { s.layers[0].blocks[0].lines[1].when = 'ra > 1'; }, /when: "이름"/],
  ['demo step with an unknown field', (s) => { s.layers[2].blocks[2].steps[0].fly = true; }, /steps\[0\]\.fly: 모르는 칸/],
  ['switch without alt steps', (s) => { delete s.layers[2].blocks[2].altSteps; }, /altSteps/],
  ['assembled part on a missing layer', (s) => { s.assembled.parts = [{ text: 'x', layer: 9 }]; }, /assembled\.parts\[0\]\.layer/],
];
for (const [name, edit, re] of BAD) {
  test(`validate rejects a stage with ${name}`, () => {
    const d = readSrc('backoff-anatomy');
    edit(d.stage);
    const errs = T.validate(d);
    assert.ok(errs.some((e) => re.test(e)), `expected ${re} in:\n${errs.join('\n')}`);
  });
}

test('scenesOf numbers the assembly, layers, scene blocks and scene pieces in order', () => {
  assert.deepEqual(T.scenesOf(readSrc('backoff-anatomy')).map((s) => s.title), ['재시도 한 번 분해도', '1층 받은 응답', '2층 대기 계산식', '3층 다시 보내는 요청']);
  const jwt = T.scenesOf(readSrc('jwt-structure'));
  assert.deepEqual(jwt.map((s) => s.id), ['scene-1', 'scene-2', 'scene-3', 'scene-4', 'scene-5', 'scene-6', 'scene-7', 'scene-8']);
  assert.deepEqual(jwt.slice(4).map((s) => s.title), ['페이로드를 바꾼 토큰 확인', 'base64url · 글자로 적기', 'alg · 서명 방법', '서명 · 세 번째 부분']);
  assert.deepEqual(jwt[1].covers, [1]);
});

test('stageHtml prerenders every scene id once and fills vars from stage.vars', () => {
  for (const name of ['backoff-anatomy', 'jwt-structure']) {
    const d = readSrc(name);
    const html = T.stageHtml(d, viz);
    const ids = [...html.matchAll(/\bid="(scene-\d+)"/g)].map((m) => m[1]);
    assert.deepEqual(ids.sort(), T.scenesOf(d).map((s) => s.id).sort(), `${name}: each scene id appears exactly once`);
    assert.ok(!/\{\{/.test(html), `${name}: no raw {{var}} left in the prerendered stage`);
  }
  const html = T.stageHtml(readSrc('backoff-anatomy'), viz);
  assert.match(html, /<span class="var" data-var="wait2">2<\/span>초 기다린 뒤/);
  assert.match(html, /data-unless="ra"/);
});

test('backoff model reproduces demo ④ values', () => {
  const M = loadModel('backoff-anatomy');
  assert.deepEqual(plain(M.SAMPLES.slice(0, 6)), [0.44, 1.96, 1.44, 5.12, 9.87, 20.30]);
  assert.equal(M.waitFor(2, 2).wait, 2, 'n=2 → max(2, 1.44) = 2s');
  assert.equal((M.SENT_AT + M.waitFor(2, 2).wait).toFixed(2), '4.40');
  assert.ok(M.checks().every((r) => JSON.stringify(r.want) === JSON.stringify(r.got) || Math.abs(r.want - r.got) <= (r.tol ?? 1e-9)), 'every MODEL.checks() row holds');
});

test('jwt model re-verifies the stored token, tamper and alg none', () => {
  const M = loadModel('jwt-structure');
  const bad = M.checks().filter((r) => JSON.stringify(r.want) !== JSON.stringify(r.got)).map((r) => r.name);
  assert.deepEqual(plain(bad), []);
  assert.equal(M.verify(M.TOKEN, 1796083800).ok, true);
  assert.equal(M.verify(M.tamperedToken(), 1796083800).ok, false);
  assert.equal(M.verify(M.noneToken(), 1796083800).ok, false);
  const parts = readSrc('jwt-structure').stage.assembled.parts.map((p) => p.text).join('');
  assert.equal(parts, M.TOKEN, 'assembled view text in viz.json equals the model token');
});

for (const name of ['backoff-anatomy', 'jwt-structure']) {
  test(`builds ${name} and passes viz-check on the page and the publish copy`, () => {
    const b = buildExample(name);
    assert.match(b.html, /<span class="badge" id="viz-badge" data-format="anatomy"><b>형식 ④<\/b> 분해도형<\/span>/);
    assert.equal(b.visual.format, 'anatomy');
    const c1 = node('viz-check.mjs', [join(b.out, 'visual.html')]);
    assert.equal(c1.code, 0, c1.out);
    const c2 = node('viz-check.mjs', [join(b.pub, 'visual.html'), '--publish', '--json', join(b.out, 'visual.json')]);
    assert.equal(c2.code, 0, c2.out);
  });

  test(`runs ${name} in headless Chrome with viz-run`, { skip: !chrome && 'Chrome not installed', timeout: 180_000 }, () => {
    const b = buildExample(name);
    const r = node('viz-run.mjs', [join(b.out, 'visual.html')]);
    assert.equal(r.code, 0, r.out + r.err);
    assert.ok(!/^(FAIL|WARN)/m.test(r.out), r.out);
  });

  for (const reduced of [false, true]) {
    test(`clicks slider, assemble button, layer toggles, pieces, choices and demo in ${name}${reduced ? ' with reduced motion' : ''}`, { skip: !chrome && 'Chrome not installed', timeout: 120_000 }, async () => {
      const b = buildExample(name);
      const browser = await launch({ chrome });
      try {
        const page = await browser.open(pathToFileURL(join(b.out, 'visual.html')).href, { width: 1280, reduced });
        const r = await page.evaluate(ANATOMY_PROBE(reduced), { awaitPromise: true });
        assert.deepEqual(page.errors, []);
        const start = b.visual.slug === 'jwt-structure' ? 0 : 100;
        assert.equal(r.start, start, 'slider starts at stage.explode');
        assert.equal(r.afterToggle, 100 - start, 'assemble/explode button reaches the other end');
        assert.equal(r.afterToggle2, start, 'second press goes back');
        for (const k of ['assembledInert', 'coverHidden', 'layersApart', 'toggleOff', 'toggleOn', 'pieceOn', 'pieceOff', 'chartDrawn', 'choicePressed', 'readoutChanged', 'chartSetPressed', 'demoChanged', 'demoOk', 'switchHidesLines', 'demoFail', 'lineRunsDemo']) {
          assert.equal(r[k], true, `${k} in ${JSON.stringify(r)}`);
        }
        if (start === 0) assert.equal(r.coverPiece, true, 'assembled token part opens its callout by keyboard');
        assert.ok(r.chartDims > 0, 'a selected piece dims the rest of the chart');
        assert.equal(r.running, 0, 'no animation keeps running after the demo');
        assert.deepEqual(r.badChecks, []);
        assert.equal(r.overflow, 0);
        await page.close();
      } finally {
        browser.close();
      }
    });
  }
}

test('opening a piece scene hash explodes the drawing and selects the piece', { skip: !chrome && 'Chrome not installed', timeout: 60_000 }, async () => {
  const b = buildExample('jwt-structure');
  const browser = await launch({ chrome });
  try {
    const page = await browser.open(`${pathToFileURL(join(b.out, 'visual.html')).href}#scene-7`, { width: 768 });
    const r = await page.evaluate(`(() => { const el = document.getElementById('scene-7'); return { slider: document.getElementById('anat-explode').value, piece: el.dataset.piece, on: el.classList.contains('on'), note: !el.closest('[data-note-host]').querySelector('.piece-note').hidden }; })()`);
    assert.deepEqual(page.errors, []);
    assert.deepEqual(r, { slider: '100', piece: 'alg', on: true, note: true });
    await page.close();
  } finally {
    browser.close();
  }
});
