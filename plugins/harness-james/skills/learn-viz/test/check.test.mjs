import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkPage, summarize } from '../bin/viz-check.mjs';
import { builtPage, node } from './helpers.mjs';

const page = builtPage();
const levelOf = (rows, rule) => rows.filter((r) => r.rule === rule).map((r) => r.level);
const run = (html, opts = {}) => checkPage(html, { visual: page.visual, ...opts });

test('built fixture page passes every rule', () => {
  const rows = run(page.html);
  assert.deepEqual(rows.filter((r) => r.level !== 'PASS'), []);
});

test('publish copy passes in publish mode', () => {
  const rows = run(page.pubHtml, { publish: true });
  assert.deepEqual(rows.filter((r) => r.level !== 'PASS'), []);
});

test('cli exits 0 on the good page and 1 with a summary on a broken one', () => {
  const ok = node('viz-check.mjs', [join(page.out, 'visual.html')]);
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /요약: PASS \d+, WARN 0, FAIL 0/);
  const bad = join(page.dir, 'bad.html');
  writeFileSync(bad, page.html.replace('<title>표본 개념 시험</title>', '<title>하나</title>'));
  const r = node('viz-check.mjs', [bad, '--json', join(page.out, 'visual.json')]);
  assert.equal(r.code, 1);
  assert.match(r.out, /^FAIL  title-words  /m);
});

const FAILS = [
  ['doc-shell', (h) => h.replace('<!doctype html>\n', '')],
  ['placeholders', (h) => h.replace('</main>', '<!--@@STAGE@@--></main>')],
  ['title-words', (h) => h.replace('<title>표본 개념 시험</title>', '<title>하나 둘 셋 넷 다섯</title>')],
  ['external-url', (h) => h.replace('</main>', '<script src="https://cdn.example.com/a.js"></script></main>')],
  ['external-url', (h) => h.replace('</main>', '<img src="https://example.com/a.png" alt=""></main>')],
  ['external-url', (h) => h.replace('</main>', '<iframe title="x"></iframe></main>')],
  ['external-url', (h) => h.replace('</style>', '@import "x.css";</style>')],
  ['external-url', (h) => h.replace('</style>', '.x { background: url(https://example.com/a.png); }</style>')],
  ['external-url', (h) => h.replace('(() => {\n  const list', "const U = 'https://evil.example.com/x';\n(() => {\n  const list")],
  ['external-url', (h) => h.replace('<link', '<link').replace('</style>', '</style><link rel="stylesheet" href="https://fonts.example.com/a.css">')],
  ['network-api', (h) => h.replace('(() => {\n  const list', "fetch('data.json');\n(() => {\n  const list")],
  ['window-top', (h) => h.replace('(() => {\n  const list', 'window.top.postMessage(1, "*");\n(() => {\n  const list')],
  ['tokens', (h) => h.replace('--accent: #2a63c9;', '--accent: #2f6fde;')],
  ['tokens', (h) => h.replace(' --s6: #f2a600;', '')],
  ['dark-guard', (h) => h.replace(/:root\[data-theme="dark"\] \{[^}]*\}/, '')],
  ['dark-guard', (h) => h.replace('@media (prefers-color-scheme: dark)', '@media (min-width: 1px)')],
  ['dark-guard', (h) => h.replace(/(:root\[data-theme="dark"\] \{[^}]*?)--fail: #ff6b6b;/, '$1--fail: #ff0000;')],
  ['body-bg', (h) => h.replace('background: var(--bg); color: var(--text); font-family', 'color: var(--text); font-family')],
  ['reduced-motion', (h) => h.replace('@media (prefers-reduced-motion: reduce)', '@media (min-width: 1px)')],
  ['frame-slots', (h) => h.replace('<main id="viz-stage"', '<div id="viz-stage"').replace('</main>', '</div>')],
  ['frame-slots', (h) => h.replace('/* viz:common-js:start */', '')],
  ['data', (h) => h.replace('<script type="application/json" id="viz-data">{', '<script type="application/json" id="viz-data">{,')],
  ['data', (h) => h.replace('"learn":["첫째로 알게 되는 것",', '"learn":[')],
  ['badge-reason', (h) => h.replace('<b>형식 ③</b> 단계 재생형', '<b>형식</b> 단계 재생형')],
  ['badge-reason', (h) => h.replace('<b>형식 ③</b> 단계 재생형', '<b>형식 ②</b> 실험실형')],
  ['badge-reason', (h) => h.replace(/(id="viz-reason"[^>]*>)[^<]*/, '$1')],
  ['recap', (h) => h.replace('<li>핵심 하나예요.</li>', '')],
  ['recap', (h) => h.replace(/<div class="panel myth" id="viz-myths"><h2>흔한 오해<\/h2>.*?<\/div>/, '<div class="panel myth" id="viz-myths"><h2>흔한 오해</h2></div>')],
  ['sources', (h) => h.replace(/<ul id="viz-sources" data-ste="skip">.*?<\/ul>/, '<ul id="viz-sources" data-ste="skip"></ul>')],
  ['next-step', (h) => h.replace('id="next-step" data-copy', 'id="next" data-copy')],
  ['scenes', (h) => h.replace('<li id="scene-1">', '<li id="scene-9">')],
  ['scenes', (h) => h.replace('<li id="scene-2">', '<li id="scene-1">')],
  ['scenes', (h) => h.replace('{"id":"scene-2","title":"실패"},', '')],
];
for (const [rule, mutate] of FAILS) {
  test(`fails rule ${rule} when the page breaks it: ${mutate.toString().slice(12, 70)}`, () => {
    const html = mutate(page.html);
    assert.notEqual(html, page.html, 'mutation applied');
    const rows = run(html);
    assert.ok(levelOf(rows, rule).includes('FAIL'), `${rule} should FAIL\n${rows.filter((r) => r.level !== 'PASS').map((r) => `${r.level} ${r.rule} ${r.detail}`).join('\n')}`);
  });
}

test('fails visual-json when visual.json scenes differ from the page', () => {
  const visual = { ...page.visual, scenes: page.visual.scenes.slice(0, 3) };
  assert.ok(levelOf(checkPage(page.html, { visual }), 'visual-json').includes('FAIL'));
  const renamed = { ...page.visual, scenes: page.visual.scenes.map((s, i) => (i === 0 ? { ...s, title: '다름' } : s)) };
  assert.ok(levelOf(checkPage(page.html, { visual: renamed }), 'visual-json').includes('FAIL'));
});

test('warns when visual.json is missing', () => {
  assert.deepEqual(levelOf(checkPage(page.html, { visual: null }), 'visual-json'), ['WARN']);
});

test('fails publish-wrapper when the full document is checked as a publish copy', () => {
  const rows = run(page.html, { publish: true });
  assert.ok(levelOf(rows, 'publish-wrapper').includes('FAIL'));
  assert.ok(levelOf(rows, 'publish-title-first').includes('FAIL'));
});

test('fails size above 16 MB', () => {
  const big = page.html.replace('</main>', `<!-- ${'x'.repeat(16 * 1024 * 1024)} --></main>`);
  assert.ok(levelOf(run(big), 'size').includes('FAIL'));
});

test('warns on token overrides in template CSS and on URLs in data text', () => {
  const html = page.html
    .replace('.steps {', '.x { --accent: red; }\n.steps {')
    .replace('"definition":"', '"definition":"https://example.com ');
  const rows = run(html);
  assert.deepEqual(levelOf(rows, 'token-override'), ['WARN']);
  assert.deepEqual(levelOf(rows, 'data-url'), ['WARN']);
  assert.equal(summarize(rows).FAIL, 0);
});

test('allows svg namespace urls in scripts', () => {
  const html = page.html.replace('(() => {\n  const list', "const NS = 'http://www.w3.org/2000/svg';\n(() => {\n  const list");
  assert.deepEqual(levelOf(run(html), 'external-url'), ['PASS']);
});
