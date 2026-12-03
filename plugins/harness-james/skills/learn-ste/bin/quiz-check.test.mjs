import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkBank, loadSteCheck, proseUnits, pageTitle } from './quiz-check.mjs';

const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
const good = () => JSON.parse(read('../examples/quiz-backoff/quiz.json'));
const steCheck = await loadSteCheck();
const fails = (rows) => rows.filter((r) => r[0] === 'FAIL');
const failRules = (rows) => [...new Set(fails(rows).map((r) => r[1]))].sort();

test('example bank passes with ste-check and the normal card', () => {
  const rows = checkBank(good(), { steCheck, cardText: read('../examples/card-exponential-backoff.md') });
  assert.deepEqual(fails(rows), []);
  assert.equal(rows.filter((r) => r[0] === 'WARN').length, 0);
});

test('evidence missing from the learning text fails', () => {
  const b = good(); b.questions[0].evidence = '학습 글에 없는 문장이다.';
  assert.deepEqual(failRules(checkBank(b)), ['Q7']);
});

test('evidence from a later chunk fails because the learner has not seen it', () => {
  const b = good(); b.questions[0].evidence = b.chunks[2].body[0];
  assert.match(fails(checkBank(b))[0][2], /뒤 토막/);
});

test('hints must be exactly three', () => {
  const b = good(); b.questions[1].hints.pop();
  assert.deepEqual(failRules(checkBank(b)), ['Q8']);
});

test('a point without a question fails', () => {
  const b = good(); b.questions = b.questions.filter((q) => q.point !== 'p9');
  assert.ok(failRules(checkBank(b)).includes('Q4'));
});

test('answer shapes are checked per type', () => {
  const b = good();
  b.questions[0].answer = 9;
  b.questions[3].answer = [0, 1, 2, 3];
  b.questions[4].answer = '8';
  const msgs = fails(checkBank(b)).map((r) => r[2]).join('\n');
  assert.match(msgs, /q1: answer는 options의 번호/);
  assert.match(msgs, /q4: options가 이미 맞는 순서/);
  assert.match(msgs, /q5: number의 answer는 숫자/);
});

test('twins are required for prepared questions and must differ from the main question', () => {
  const b = good(); b.questions[2].twins = [];
  assert.deepEqual(failRules(checkBank(b)), ['Q9']);
  const c = good(); c.questions[2].twins[0].prompt = c.questions[2].prompt; c.questions[2].twins[0].options = c.questions[2].options;
  assert.ok(failRules(checkBank(c)).includes('Q9'));
});

test('chunk count and points per chunk are enforced', () => {
  const b = good(); b.chunks[0].points = b.chunks[0].points.slice(0, 1);
  assert.ok(failRules(checkBank(b)).includes('Q3'));
});

test('scene links must exist in the visual scene list', () => {
  const b = good();
  b.visual = { url: 'https://claude.ai/artifact/abc', scenes: [{ id: 'scene-1', title: 't' }] };
  b.questions[0].reexplain = { via: 'scene', text: '그림으로 본다.', scene: 'scene-4' };
  assert.deepEqual(failRules(checkBank(b)), ['Q10']);
});

test('deep mode needs explain, boundaries with a no-use case, and neighbors', () => {
  const b = good(); b.mode = 'deep';
  assert.deepEqual(fails(checkBank(b)), []);
  b.deep.boundaries.forEach((x) => { x.use = true; });
  assert.deepEqual(failRules(checkBank(b)), ['Q14']);
});

test('ste-check failures in question text surface as Q13', { skip: !steCheck && 'ste-check missing' }, () => {
  const b = good(); b.questions[0].why = '요청이 수행되어지고 있다.';
  const rows = checkBank(b, { steCheck });
  assert.deepEqual(failRules(rows), ['Q13']);
  assert.match(fails(rows)[0][2], /q1\.why/);
});

test('learning text is one unit with one paragraph per chunk', () => {
  const units = proseUnits(good());
  assert.equal(units[0].learning, true);
  assert.equal(units[0].text.split('\n\n').length, 3);
});

test('page title adds the mode word', () => {
  assert.equal(pageTitle(good()), '지수 백오프 퀴즈');
  assert.equal(pageTitle({ ...good(), mode: 'deep' }), '지수 백오프 깊이 학습');
});
