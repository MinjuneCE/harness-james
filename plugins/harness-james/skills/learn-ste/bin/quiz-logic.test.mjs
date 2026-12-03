import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

await import(new URL('../templates/quiz/quiz-logic.js', import.meta.url).href);
const L = globalThis.QuizLogic;
const bank = JSON.parse(readFileSync(fileURLToPath(new URL('../examples/quiz-backoff/quiz.json', import.meta.url)), 'utf8'));
const T0 = Date.parse('2026-12-01T07:00:00Z');

test('first-try right answer learns the point and leaves nothing to review', () => {
  const p = L.emptyProgress(bank);
  const r = L.applyAnswer(p, 'p1', true, 'c1', T0);
  assert.equal(r.learnedNow, true);
  assert.deepEqual([p.points.p1.status, p.points.p1.restudies, p.points.p1.reviewedAt], ['learned', 0, null]);
  assert.deepEqual(L.reviewPoints(p), []);
  assert.equal(L.reviewState(p.points.p1), 'none');
});

test('new progress uses schema 2 and writes no review-date fields', () => {
  const p = L.emptyProgress(bank);
  assert.equal(p.schema, 'learn-ste.progress/2');
  L.applyAnswer(p, 'p1', false, 'c1', T0);
  L.applyAnswer(p, 'p1', true, 'c1', T0 + 1000);
  for (const v of Object.values(p.points)) assert.ok(!('reviewStep' in v) && !('nextReview' in v), JSON.stringify(v));
});

test('wrong then right makes a review point with no date (D16)', () => {
  const p = L.emptyProgress(bank);
  L.applyAnswer(p, 'p1', false, 'c1', T0);
  assert.equal(p.points.p1.status, 'learning');
  assert.deepEqual(L.reviewPoints(p), [], 'a point still being learned is not a review point');
  L.applyAnswer(p, 'p1', true, 'c1', T0 + 1000);
  assert.deepEqual(L.reviewPoints(p), ['p1']);
  assert.equal(L.reviewState(p.points.p1), 'open');
  // Any time later it is still a review point: dates are not looked at.
  assert.deepEqual(L.reviewPoints(JSON.parse(JSON.stringify(p))), ['p1']);
});

test('two misses on one point mark it stuck once', () => {
  const p = L.emptyProgress(bank);
  assert.equal(L.applyAnswer(p, 'p2', false, 'c1', T0).becameStuck, false);
  assert.equal(L.applyAnswer(p, 'p2', false, 'c1', T0).becameStuck, true);
  assert.equal(L.applyAnswer(p, 'p2', false, 'c1', T0).becameStuck, false);
  assert.equal(p.points.p2.stuck, true);
});

test('a right review answer confirms the point and takes it out of review', () => {
  const p = L.emptyProgress(bank);
  L.applyAnswer(p, 'p1', false, 'c1', T0);
  L.applyAnswer(p, 'p1', true, 'c1', T0 + 1000);
  const r = L.applyAnswer(p, 'p1', true, 'review', T0 + 2000, { hints: 0 });
  assert.equal(r.confirmed, true);
  assert.equal(p.points.p1.reviewedAt, new Date(T0 + 2000).toISOString());
  assert.deepEqual(L.reviewPoints(p), []);
  assert.equal(L.reviewState(p.points.p1), 'confirmed');
  assert.deepEqual(L.restudiedPoints(p), ['p1'], 'a confirmed point can still be asked again');
});

test('a wrong review answer: relearn through the twin, point stays a review point with one more restudy', () => {
  const p = L.emptyProgress(bank);
  L.applyAnswer(p, 'p1', false, 'c1', T0);
  L.applyAnswer(p, 'p1', true, 'c1', T0 + 1000);
  L.applyAnswer(p, 'p1', false, 'review', T0 + 2000);
  assert.deepEqual([p.points.p1.status, p.points.p1.restudies, p.points.p1.reviewedAt], ['learning', 2, null]);
  const twin = L.applyAnswer(p, 'p1', true, 'review', T0 + 3000);
  assert.deepEqual([twin.learnedNow, twin.confirmed], [true, false]);
  assert.deepEqual(L.reviewPoints(p), ['p1']);
});

test('asking a confirmed point again: wrong puts it back into review', () => {
  const p = L.emptyProgress(bank);
  L.applyAnswer(p, 'p2', false, 'c1', T0);
  L.applyAnswer(p, 'p2', true, 'c1', T0);
  L.applyAnswer(p, 'p2', true, 'review', T0);
  assert.deepEqual(L.reviewPoints(p), []);
  L.applyAnswer(p, 'p2', false, 'review', T0 + 1000);
  L.applyAnswer(p, 'p2', true, 'review', T0 + 2000);
  assert.deepEqual([L.reviewPoints(p), p.points.p2.restudies], [['p2'], 2]);
});

test('a right review answer with the third hint open does not confirm', () => {
  const p = L.emptyProgress(bank);
  L.applyAnswer(p, 'p1', false, 'c1', T0);
  L.applyAnswer(p, 'p1', true, 'c1', T0);
  L.applyHint3(p, 'p1', T0 + 1000);
  const r = L.applyAnswer(p, 'p1', true, 'review', T0 + 1000, { hints: 3 });
  assert.equal(r.confirmed, false);
  assert.deepEqual([L.reviewPoints(p), p.points.p1.restudies], [['p1'], 2]);
});

test('opening the third hint counts as a restudy and makes a review point', () => {
  const p = L.emptyProgress(bank);
  L.applyHint3(p, 'p3', T0);
  L.applyAnswer(p, 'p3', true, 'c1', T0);
  assert.deepEqual([p.points.p3.restudies, L.reviewPoints(p)], [1, ['p3']]);
});

test('an old progress/1 record is read: review-date fields are dropped and restudied points become review points', () => {
  const saved = {
    schema: 'learn-ste.progress/1', slug: bank.slug, updatedAt: '2026-12-01T07:29:19.621Z',
    resume: { stage: 'c3', qid: 'q9', finalDone: [] }, doneAt: null,
    points: {
      p1: { status: 'learned', attempts: 1, wrong: 0, restudies: 0, stuck: false, reviewStep: 0, nextReview: null },
      p4: { status: 'learned', attempts: 3, wrong: 2, restudies: 2, stuck: true, reviewStep: 1, nextReview: '2026-12-02T07:27:09.740Z' },
      p7: { status: 'learned', attempts: 2, wrong: 1, restudies: 1, stuck: false, reviewStep: 1, nextReview: '2026-12-02T07:28:17.843Z' },
      p9: { status: 'learning', attempts: 1, wrong: 1, restudies: 1, stuck: false, reviewStep: 0, nextReview: null },
    },
  };
  const p = L.mergeProgress(saved, bank);
  assert.equal(p.schema, 'learn-ste.progress/2');
  assert.deepEqual(L.reviewPoints(p), ['p4', 'p7']);
  assert.deepEqual([p.points.p4.restudies, p.points.p4.stuck, p.points.p9.status, p.resume.stage], [2, true, 'learning', 'c3']);
  for (const v of Object.values(p.points)) assert.ok(!('reviewStep' in v) && !('nextReview' in v) && v.reviewedAt === null);
  assert.deepEqual(L.reviewPoints(saved), ['p4', 'p7'], 'reviewPoints reads a raw progress/1 record too');
});

test('grade checks each prepared type', () => {
  assert.equal(L.grade({ type: 'ox', answer: false }, false).correct, true);
  assert.equal(L.grade({ type: 'choice', answer: 1 }, 1).correct, true);
  assert.equal(L.grade({ type: 'order', answer: [1, 0, 2] }, [1, 2, 0]).firstWrong, 1);
  assert.equal(L.grade({ type: 'number', answer: 8, tolerance: 0 }, '8').correct, true);
  assert.equal(L.grade({ type: 'number', answer: 8 }, '1,000').correct, false);
  assert.equal(L.grade({ type: 'number', answer: 8 }, 'abc').invalid, true);
  assert.equal(L.grade({ type: 'short', answer: 'x' }, 'x').correct, null);
});

test('shuffleQuestion keeps the right answer and misses on the moved options', () => {
  const q = { type: 'choice', options: ['a', 'b', 'c', 'd'], answer: 2, misses: { 0: 'not a' } };
  for (let seed = 1; seed < 30; seed++) {
    const s = L.shuffleQuestion(q, L.rng(seed));
    assert.equal(s.options[s.answer], 'c');
    const k = s.options.indexOf('a');
    assert.equal(s.misses[k], 'not a');
    assert.notDeepEqual(s.options, q.options);
  }
  const o = { type: 'order', options: ['x', 'y', 'z'], answer: [2, 0, 1] };
  const s = L.shuffleQuestion(o, L.rng(7));
  assert.deepEqual(s.answer.map((i) => s.options[i]), ['z', 'x', 'y']);
});

test('pickPrepared serves the main question, then twins, then nothing', () => {
  const used = new Set();
  const seen = [];
  for (;;) { const r = L.pickPrepared(bank, 'p1', used); if (!r) break; used.add(r.q.id); seen.push(r.q.id); }
  assert.deepEqual(seen, ['q1', 'q1t1', 'q1t2']);
  const twin = L.inheritTwin(bank.questions[0], bank.questions[0].twins[0]);
  assert.equal(twin.evidence, bank.questions[0].evidence);
  assert.equal(twin.hints.length, 3);
});

test('finalQueue holds stuck points and authored final questions until done', () => {
  const p = L.emptyProgress(bank);
  p.points.p4.stuck = true;
  assert.deepEqual(L.finalQueue(p, bank).map((i) => i.key), ['pt:p4', 'q:f1']);
  p.resume.finalDone.push('pt:p4');
  assert.deepEqual(L.finalQueue(p, bank).map((i) => i.key), ['q:f1']);
});

test('mergeProgress keeps known points and drops unknown ones', () => {
  const saved = { points: { p1: { status: 'learned', attempts: 4 }, gone: { status: 'learned' } }, resume: { stage: 'c2' } };
  const m = L.mergeProgress(saved, bank);
  assert.equal(m.points.p1.attempts, 4);
  assert.equal(m.points.p1.wrong, 0);
  assert.equal('gone' in m.points, false);
  assert.equal(m.resume.stage, 'c2');
  assert.equal(L.mergeProgress({ points: {}, resume: { stage: 'weird' } }, bank).resume.stage, 'c1');
});

test('validateGenerated accepts only well-formed questions of the same type', () => {
  const like = { type: 'choice', point: 'p1' };
  assert.ok(L.validateGenerated({ prompt: 'q', options: ['a', 'b'], answer: 1, why: 'w' }, like));
  assert.equal(L.validateGenerated({ prompt: 'q', options: ['a', 'b'], answer: 2 }, like), null);
  assert.equal(L.validateGenerated({ prompt: 'q', options: ['a', 'b', 'c'], answer: [0, 0, 1] }, { type: 'order' }), null);
  assert.equal(L.validateGenerated({ prompt: 'q', answer: 'x' }, { type: 'ox' }), null);
  assert.equal(L.validateGenerated({ prompt: 'q', answer: '16' }, { type: 'number' }).answer, 16);
});
