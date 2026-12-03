import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { record, recordCard, upsertIndex, cardTitle, kstStamp } from './quiz-index.mjs';

const example = fileURLToPath(new URL('../examples/quiz-backoff/quiz.json', import.meta.url));
const URL1 = 'https://claude.ai/artifact/AbC123_-x';
const T = Date.parse('2026-12-01T07:40:00Z');

test('kstStamp writes KST with offset', () => {
  assert.equal(kstStamp(T), '2026-12-01T16:40:00+09:00');
});

test('record fills publish and creates the index when missing', () => {
  const d = mkdtempSync(join(tmpdir(), 'qi-'));
  copyFileSync(example, join(d, 'quiz.json'));
  const idx = join(d, 'learn', 'index.json');
  record(join(d, 'quiz.json'), { url: URL1, indexPath: idx, now: T });
  const bank = JSON.parse(readFileSync(join(d, 'quiz.json'), 'utf8'));
  assert.deepEqual(bank.publish, { url: URL1, published: '2026-12-01T16:40:00+09:00', capabilities: ['sample', 'db', 'user'] });
  const index = JSON.parse(readFileSync(idx, 'utf8'));
  assert.equal(index.schema, 'learn-index/1');
  assert.deepEqual(index.concepts[0], { slug: 'exponential-backoff', title: '지수 백오프', created: '2026-12-01', updated: '2026-12-01', quiz: { url: URL1, mode: 'quiz', published: '2026-12-01T16:40:00+09:00' } });
});

test('upsert keeps the visual field and unknown fields of other writers', () => {
  const before = { schema: 'learn-index/1', note: 'keep', concepts: [{ slug: 'exponential-backoff', title: '지수 백오프와 지터', created: '2026-11-30', updated: '2026-11-30', visual: { url: 'https://claude.ai/artifact/v', format: 'replay', published: 'x' }, extra: 1 }, { slug: 'jwt', title: 'JWT' }] };
  const after = upsertIndex(before, { slug: 'exponential-backoff', title: '지수 백오프', url: URL1, mode: 'deep', published: '2026-12-01T16:40:00+09:00' });
  const row = after.concepts[0];
  assert.equal(after.note, 'keep');
  assert.equal(row.title, '지수 백오프와 지터');
  assert.equal(row.created, '2026-11-30');
  assert.equal(row.updated, '2026-12-01');
  assert.equal(row.extra, 1);
  assert.equal(row.visual.format, 'replay');
  assert.equal(row.quiz.mode, 'deep');
  assert.equal(after.concepts.length, 2);
  assert.equal(before.concepts[0].quiz, undefined);
});

test('record refuses a URL that is not a claude.ai artifact', () => {
  const d = mkdtempSync(join(tmpdir(), 'qi-'));
  copyFileSync(example, join(d, 'quiz.json'));
  assert.throws(() => record(join(d, 'quiz.json'), { url: 'https://example.com/x', indexPath: join(d, 'i.json') }), /claude\.ai/);
});

test('an index with an unknown schema is not overwritten', () => {
  assert.throws(() => upsertIndex({ schema: 'learn-index/9', concepts: [] }, { slug: 's', title: 't', url: URL1, mode: 'quiz', published: '2026-12-01T00:00:00+09:00' }), /schema/);
});

const CARD = '- **이름** 지수 백오프 (exponential backoff)\n- **정의** 실패한 요청을 다시 보낸다.\n';
function learnDir() {
  const d = mkdtempSync(join(tmpdir(), 'qi-'));
  mkdirSync(join(d, 'exponential-backoff'));
  writeFileSync(join(d, 'exponential-backoff', 'card.md'), CARD);
  return d;
}

test('cardTitle takes the name line without the English in brackets', () => {
  assert.equal(cardTitle(CARD), '지수 백오프');
  assert.equal(cardTitle('- **이름** JWT'), 'JWT');
  assert.equal(cardTitle('no name line'), null);
});

test('--card lists a card-only concept and keeps the old index readable', () => {
  const d = learnDir();
  const idx = join(d, 'index.json');
  const old = { schema: 'learn-index/1', concepts: [{ slug: 'jwt', title: 'JWT', created: '2026-11-30', updated: '2026-11-30', visual: { url: 'https://claude.ai/artifact/v', format: 'anatomy', published: 'x' } }] };
  writeFileSync(idx, JSON.stringify(old));
  recordCard(join(d, 'exponential-backoff', 'card.md'), { indexPath: idx, now: T });
  const index = JSON.parse(readFileSync(idx, 'utf8'));
  assert.equal(index.schema, 'learn-index/1');
  assert.deepEqual(index.concepts[0], old.concepts[0]);
  assert.deepEqual(index.concepts[1], { slug: 'exponential-backoff', title: '지수 백오프', created: '2026-12-01', updated: '2026-12-01', card: { path: 'exponential-backoff/card.md', written: '2026-12-01T16:40:00+09:00' } });
});

test('--card on an existing row changes only card and updated', () => {
  const d = learnDir();
  const idx = join(d, 'index.json');
  const row = { slug: 'exponential-backoff', title: '지수 백오프와 지터', created: '2026-11-29', updated: '2026-11-29', quiz: { url: URL1, mode: 'quiz', published: 'q' }, visual: { url: 'v' } };
  writeFileSync(idx, JSON.stringify({ schema: 'learn-index/1', concepts: [row] }));
  recordCard(join(d, 'exponential-backoff', 'card.md'), { indexPath: idx, now: T, title: '무시되는 제목' });
  const [after] = JSON.parse(readFileSync(idx, 'utf8')).concepts;
  assert.deepEqual(after, { ...row, updated: '2026-12-01', card: { path: 'exponential-backoff/card.md', written: '2026-12-01T16:40:00+09:00' } });
});

test('--card refuses a card outside <index folder>/<slug>/card.md', () => {
  const d = learnDir();
  writeFileSync(join(d, 'card.md'), CARD);
  assert.throws(() => recordCard(join(d, 'card.md'), { indexPath: join(d, 'index.json') }), /<slug>\/card\.md/);
  mkdirSync(join(d, 'Bad_Slug'));
  writeFileSync(join(d, 'Bad_Slug', 'card.md'), CARD);
  assert.throws(() => recordCard(join(d, 'Bad_Slug', 'card.md'), { indexPath: join(d, 'index.json') }), /slug/);
  assert.throws(() => recordCard(join(d, 'nope', 'card.md'), { indexPath: join(d, 'index.json') }), /없다/);
});

test('publishing a quiz also fills card when card.md sits beside quiz.json, but never replaces one', () => {
  const d = learnDir();
  copyFileSync(example, join(d, 'exponential-backoff', 'quiz.json'));
  const idx = join(d, 'index.json');
  record(join(d, 'exponential-backoff', 'quiz.json'), { url: URL1, indexPath: idx, now: T });
  let [row] = JSON.parse(readFileSync(idx, 'utf8')).concepts;
  assert.equal(row.card.path, 'exponential-backoff/card.md');
  assert.equal(row.quiz.url, URL1);
  const kept = { path: 'exponential-backoff/card.md', written: '2026-11-01T00:00:00+09:00' };
  writeFileSync(idx, JSON.stringify({ schema: 'learn-index/1', concepts: [{ ...row, card: kept }] }));
  record(join(d, 'exponential-backoff', 'quiz.json'), { url: URL1, indexPath: idx, now: T });
  [row] = JSON.parse(readFileSync(idx, 'utf8')).concepts;
  assert.deepEqual(row.card, kept);
});
