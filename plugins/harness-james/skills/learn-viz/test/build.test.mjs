import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ROOT, builtPage, copyFixtures } from './helpers.mjs';

test('builds visual.html, visual.json and a publish copy from the fixture', () => {
  const p = builtPage();
  assert.match(p.html, /^<!doctype html>/);
  assert.match(p.html, /<title>표본 개념 시험<\/title>/);
  assert.match(p.html, /<span class="badge" id="viz-badge" data-format="replay"><b>형식 ③<\/b> 단계 재생형<\/span>/);
  assert.match(p.html, /<li id="scene-1">/, 'stageHtml output is inlined');
  assert.ok(!/\/\*@@|<!--@@/.test(p.html), 'no placeholder left');
  assert.deepEqual(Object.keys(p.visual), ['schema', 'slug', 'title', 'format', 'reason', 'url', 'published', 'scenes']);
  assert.equal(p.visual.schema, 'learn-visual/1');
  assert.equal(p.visual.reason, '과정을 다루는 개념이라 단계 재생형으로 보여 줘요.');
  assert.equal(p.visual.url, null);
  assert.deepEqual(p.visual.scenes.map((s) => s.id), ['scene-1', 'scene-2', 'scene-3', 'scene-4']);
  assert.deepEqual(p.visual.scenes[2].covers, [1, 2]);
  assert.equal(p.visual.scenes[3].branch, '지터 끄기');
});

test('keeps user text containing </script> from closing the data script', () => {
  const p = builtPage();
  const opens = (p.html.match(/<script\b/gi) || []).length;
  const closes = (p.html.match(/<\/script>/gi) || []).length;
  assert.equal(closes, opens, 'every </script> belongs to a real script element');
  const json = /<script type="application\/json" id="viz-data">([\s\S]*?)<\/script>/.exec(p.html)[1];
  assert.match(JSON.parse(json).recap.core[2], /<\/script><script>alert\(1\)<\/script>/);
  assert.match(p.html, /핵심 셋이에요\. &lt;\/script&gt;/);
});

test('publish copy drops the document wrapper and starts with title', () => {
  const p = builtPage();
  assert.match(p.pubHtml, /^<title>표본 개념 시험<\/title>\n<meta name="claude:viewport-fit-sides" content="cover">/);
  for (const re of [/<!doctype/i, /<html\b/i, /<\/html>/i, /<head\b/i, /<\/head>/i, /<body\b/i, /<\/body>/i, /<meta charset/i, /name="viewport"/]) {
    assert.ok(!re.test(p.pubHtml), `publish copy must not contain ${re}`);
  }
  assert.match(p.pubHtml, /<style>[\s\S]*--bg: #f7f7f5[\s\S]*<\/style>/);
  assert.equal((p.pubHtml.match(/<script\b/g) || []).length, (p.html.match(/<script\b/g) || []).length);
});

test('rebuild preserves url and published already written to visual.json', () => {
  const p = builtPage();
  const vj = join(p.out, 'visual.json');
  const prev = JSON.parse(readFileSync(vj, 'utf8'));
  writeFileSync(vj, JSON.stringify({ ...prev, url: 'https://claude.ai/artifact/abc', published: '2026-12-01T10:00:00+09:00' }));
  assert.equal(p.build().code, 0);
  const next = JSON.parse(readFileSync(vj, 'utf8'));
  assert.equal(next.url, 'https://claude.ai/artifact/abc');
  assert.equal(next.published, '2026-12-01T10:00:00+09:00');
});

test('builds without model.js and defines MODEL as null', () => {
  const f = copyFixtures();
  rmSync(join(f.src, 'model.js'));
  assert.equal(f.build().code, 0);
  assert.match(readFileSync(join(f.out, 'visual.html'), 'utf8'), /const MODEL = null;/);
});

const BAD_DATA = [
  ['bad slug', (d) => { d.slug = 'Bad_Slug'; }, /slug:/],
  ['long slug', (d) => { d.slug = 'a'.repeat(41); }, /slug:/],
  ['wrong schema', (d) => { d.schema = 'x'; }, /schema:/],
  ['docTitle with one word', (d) => { d.docTitle = '하나'; }, /docTitle: .*1낱말/],
  ['docTitle with five words', (d) => { d.docTitle = '하나 둘 셋 넷 다섯'; }, /docTitle: .*5낱말/],
  ['unknown format', (d) => { d.format = 'movie'; }, /format:/],
  ['bad reason kind', (d) => { d.reason.kind = 'guess'; }, /reason\.kind/],
  ['two learn items', (d) => { d.learn.pop(); }, /learn: .*3개/],
  ['two core lines', (d) => { d.recap.core.pop(); }, /recap\.core/],
  ['three myths', (d) => { d.recap.myths = [1, 2, 3].map(() => ({ claim: 'c', fix: 'f' })); }, /recap\.myths/],
  ['no sources', (d) => { d.sources = []; }, /sources:/],
  ['non-http source', (d) => { d.sources[0].url = 'javascript:alert(1)'; }, /sources\[0\]\.url/],
  ['unknown term reference in stage', (d) => { d.stage.steps[0].text = '[[ghost]]'; }, /없는 용어.*stage\.steps\[0\]\.text: \[\[ghost\]\]/],
  ['term reference inside a term definition', (d) => { d.terms.retry.def = '[[jitter]]와 비슷해요'; }, /terms\.retry\.def/],
  ['missing stage', (d) => { delete d.stage; }, /stage:/],
  ['template stage validation', (d) => { d.stage.steps = []; }, /stage\.steps: 단계를 1개 이상/],
];
for (const [name, edit, re] of BAD_DATA) {
  test(`rejects viz.json with ${name}`, () => {
    const f = copyFixtures();
    f.editData(edit);
    const r = f.build();
    assert.equal(r.code, 1, r.out);
    assert.match(r.err, re);
    assert.ok(!existsSync(join(f.out, 'visual.html')), 'nothing is written on error');
  });
}

test('rejects unreadable viz.json with its path', () => {
  const f = copyFixtures();
  writeFileSync(join(f.src, 'viz.json'), '{ nope');
  const r = f.build();
  assert.equal(r.code, 1);
  assert.match(r.err, /viz\.json을 JSON으로 읽지 못했어요/);
});

test('rejects a format whose template is missing', () => {
  const f = copyFixtures();
  f.editData((d) => { d.format = 'lab'; });
  const r = f.build();
  assert.equal(r.code, 1);
  assert.match(r.err, /형식 틀이 없어요: lab/);
});

test('rejects model.js with a syntax error or a closing script tag', () => {
  const f = copyFixtures();
  writeFileSync(join(f.src, 'model.js'), 'const MODEL = {');
  assert.match(f.build().err, /model\.js 문법 오류/);
  writeFileSync(join(f.src, 'model.js'), "const MODEL = { s: '</script>' };");
  assert.match(f.build().err, /model\.js: <\/script/);
  writeFileSync(join(f.src, 'model.js'), 'const X = 1;');
  assert.match(f.build().err, /전역 MODEL/);
});

test('rejects templates that miss, repeat or invent placeholders', () => {
  const f = copyFixtures();
  f.editFile('templates/replay.html', (s) => s.replace('<!--@@FRAME_BOTTOM@@-->', ''));
  assert.match(f.build().err, /자리표가 없어요: @@FRAME_BOTTOM@@/);
  const g = copyFixtures();
  g.editFile('templates/replay.html', (s) => s.replace('<!--@@STAGE@@-->', '<!--@@STAGE@@--><!--@@STAGE@@--><!--@@NOPE@@-->'));
  const r = g.build();
  assert.match(r.err, /2번 있어요.*@@STAGE@@/);
  assert.match(r.err, /모르는 자리표예요: @@NOPE@@/);
});

test('rejects an engine export without an ENGINE placeholder', () => {
  const f = copyFixtures();
  f.editFile('templates/replay.html', (s) => s.replace('/*@@ENGINE@@*/', ''));
  assert.match(f.build().err, /\/\*@@ENGINE@@\*\/가 없어요/);
});

test('rejects scene lists that skip numbers', () => {
  const f = copyFixtures();
  f.editFile('templates/replay.mjs', (s) => s.replace('id: `scene-${i + 1}`', 'id: `scene-${i + 2}`'));
  assert.match(f.build().err, /차례대로 scene-1이어야/);
});

test('frame/skeleton.html builds as a template and passes viz-check', async () => {
  const { checkPage } = await import('../bin/viz-check.mjs');
  const f = copyFixtures();
  f.editFile('templates/replay.html', () => readFileSync(join(ROOT, 'frame', 'skeleton.html'), 'utf8'));
  const r = f.build();
  assert.equal(r.code, 0, r.err);
  const html = readFileSync(join(f.out, 'visual.html'), 'utf8');
  const visual = JSON.parse(readFileSync(join(f.out, 'visual.json'), 'utf8'));
  const bad = checkPage(html, { visual }).filter((x) => x.level !== 'PASS');
  assert.deepEqual(bad, []);
});
