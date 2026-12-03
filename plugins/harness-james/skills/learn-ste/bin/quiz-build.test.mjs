import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, jsonForScript, steCoreBlock } from './quiz-build.mjs';

const example = fileURLToPath(new URL('../examples/quiz-backoff/quiz.json', import.meta.url));
const fresh = () => { const d = mkdtempSync(join(tmpdir(), 'qb-')); copyFileSync(example, join(d, 'quiz.json')); return d; };

test('builds a full document and a publish copy without the wrapper', async () => {
  const d = fresh();
  const r = await build(join(d, 'quiz.json'), { publishOut: join(d, 'pub.html') });
  assert.equal(r.ok, true);
  const full = readFileSync(r.outPath, 'utf8');
  const pub = readFileSync(r.publishPath, 'utf8');
  assert.match(full, /^<!doctype html>/);
  assert.match(full, /<title>지수 백오프 퀴즈<\/title>/);
  const markup = pub.replace(/<script[\s\S]*?<\/script>/g, '');
  assert.doesNotMatch(markup, /<!doctype|<html[\s>]|<head[\s>]|<body[\s>]/i);
  assert.match(pub, /^<title>지수 백오프 퀴즈<\/title>/);
  assert.doesNotMatch(full, /\/\*@@|@@[A-Z_]+@@/);
  assert.equal(pub.includes('window.QuizLogic') || pub.includes('root.QuizLogic'), true);
});

test('page has no external script, style or font loads', async () => {
  const d = fresh();
  const r = await build(join(d, 'quiz.json'));
  const html = readFileSync(r.outPath, 'utf8');
  assert.doesNotMatch(html, /<script[^>]+src=/i);
  assert.doesNotMatch(html, /<link[^>]+href=/i);
  assert.doesNotMatch(html, /@import|url\(\s*['"]?https?:/i);
});

test('embedded bank cannot close its script tag', async () => {
  assert.equal(jsonForScript({ a: '</script><b>' }).includes('</'), false);
  const d = fresh();
  const bank = JSON.parse(readFileSync(join(d, 'quiz.json'), 'utf8'));
  bank.questions[0].why = '맞다. </script> 글자도 안전하다.';
  writeFileSync(join(d, 'quiz.json'), JSON.stringify(bank));
  const r = await build(join(d, 'quiz.json'), { skipCheck: true });
  const html = readFileSync(r.outPath, 'utf8');
  const m = html.match(/<script type="application\/json" id="bank">([\s\S]*?)<\/script>/);
  assert.equal(JSON.parse(m[1]).questions[0].why, bank.questions[0].why);
});

test('bank hash and build stamp go into the page', async () => {
  const d = fresh();
  const r = await build(join(d, 'quiz.json'));
  const html = readFileSync(r.outPath, 'utf8');
  const m = html.match(/<script type="application\/json" id="bank">([\s\S]*?)<\/script>/);
  assert.equal(JSON.parse(m[1]).build.hash, r.hash);
  assert.match(r.hash, /^[0-9a-f]{8}$/);
});

test('a bank with check failures is not built', async () => {
  const d = fresh();
  const bank = JSON.parse(readFileSync(join(d, 'quiz.json'), 'utf8'));
  bank.questions[0].hints = [];
  writeFileSync(join(d, 'quiz.json'), JSON.stringify(bank));
  const r = await build(join(d, 'quiz.json'));
  assert.equal(r.ok, false);
  assert.ok(r.rows.some((x) => x[0] === 'FAIL' && x[1] === 'Q8'));
});

test('visual.json beside the bank feeds scene links', async () => {
  const d = fresh();
  writeFileSync(join(d, 'visual.json'), JSON.stringify({ schema: 'learn-visual/1', url: 'https://claude.ai/artifact/xyz', scenes: [{ id: 'scene-2', title: '대기 계산', covers: ['p5'] }] }));
  const r = await build(join(d, 'quiz.json'));
  const html = readFileSync(r.outPath, 'utf8');
  const m = html.match(/<script type="application\/json" id="bank">([\s\S]*?)<\/script>/);
  assert.deepEqual(JSON.parse(m[1]).visual.scenes[0].id, 'scene-2');
});

test('ste-core block is cut between its markers and exposes checkText', () => {
  const src = 'x\n// ---- ste-core 시작 ----\nfunction checkText(t){return [t];}\n// ---- ste-core 끝 ----\nexport {checkText};';
  const block = steCoreBlock(src);
  assert.doesNotMatch(block, /export/);
  const win = {};
  new Function('window', block)(win);
  assert.deepEqual(win.LearnSte.checkText('a'), ['a']);
  assert.equal(steCoreBlock('no markers'), '');
});

// templates/quiz/frame.css is learn-viz frame/common.css copied as is. Both skills sit side by side
// (the plugin's skills/ folder), so a sibling learn-viz is compared when present.
const frameCopy = fileURLToPath(new URL('../templates/quiz/frame.css', import.meta.url));
const vizFrame = fileURLToPath(new URL('../../learn-viz/frame/common.css', import.meta.url));
test('frame.css matches learn-viz frame/common.css', { skip: !existsSync(vizFrame) && 'learn-viz is not beside learn-ste' }, () => {
  assert.equal(readFileSync(frameCopy, 'utf8'), readFileSync(vizFrame, 'utf8'), 'learn-viz frame이 바뀌었다: frame/common.css를 templates/quiz/frame.css로 다시 복사한다');
});

test('the page carries the frame CSS before the quiz rules', async () => {
  const d = fresh();
  const r = await build(join(d, 'quiz.json'), {});
  const html = readFileSync(r.outPath, 'utf8');
  const a = html.indexOf('/* viz:common-css:start */'), b = html.indexOf('/* viz:common-css:end */'), c = html.indexOf('quiz-only rules');
  assert.ok(a > 0 && b > a && c > b);
  assert.match(html, /<ul class="terms" id="terms">/);
});
