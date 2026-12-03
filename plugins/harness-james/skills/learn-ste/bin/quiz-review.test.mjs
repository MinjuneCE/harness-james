import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reviewReport, formatReport, findProgress } from './quiz-review.mjs';

const point = (o = {}) => ({ status: 'learned', attempts: 1, wrong: 0, restudies: 0, stuck: false, lastAt: null, learnedAt: null, reviewedAt: null, ...o });
const progress = (points, extra = {}) => ({ schema: 'learn-ste.progress/2', slug: 's', points, resume: { stage: 'done' }, ...extra });

function setup(concepts) {
  const root = mkdtempSync(join(tmpdir(), 'qr-'));
  const dir = join(root, 'dl'); const learn = join(root, 'learn');
  const index = { schema: 'learn-index/1', concepts: [] };
  for (const c of concepts) {
    index.concepts.push({ slug: c.slug, title: c.title, quiz: { url: `https://claude.ai/artifact/${c.slug}`, mode: 'quiz' } });
    mkdirSync(join(learn, c.slug), { recursive: true });
    writeFileSync(join(learn, c.slug, 'quiz.json'), JSON.stringify({ chunks: [{ id: 'c1', points: [{ id: 'p1', label: '첫 점' }, { id: 'p2', label: '둘째 점' }, { id: 'p3', label: '셋째 점' }] }] }));
    if (c.file !== undefined) {
      const d = join(dir, c.slug, 'data', 'users', 'u_abc');
      mkdirSync(d, { recursive: true });
      writeFileSync(join(d, 'progress.json'), typeof c.file === 'string' ? c.file : JSON.stringify(c.file));
    }
  }
  index.concepts.push({ slug: 'viz-only', title: '그림만', visual: { url: 'https://claude.ai/artifact/v' } });
  return { root, dir, learnDir: learn, index };
}

test('restudied, unconfirmed points come back with labels, restudies and the #review address', () => {
  const env = setup([{ slug: 'a', title: '가', file: progress({ p1: point({ restudies: 2 }), p2: point(), p3: point({ restudies: 1, reviewedAt: '2026-12-01T08:00:00Z' }) }) }]);
  const [it] = reviewReport(env);
  assert.equal(it.state, 'review');
  assert.deepEqual(it.points, [{ id: 'p1', label: '첫 점', restudies: 2 }]);
  assert.equal(it.confirmed, 1);
  assert.equal(it.reviewUrl, 'https://claude.ai/artifact/a#review');
});

test('an old progress/1 record is read and its review dates are ignored', () => {
  // An old progress/1 record: two restudied learned points and one still being learned.
  const env = setup([{ slug: 'old', title: '옛 기록', file: { schema: 'learn-ste.progress/1', slug: 'old', resume: { stage: 'c3' }, points: {
    p1: { status: 'learned', restudies: 2, reviewStep: 1, nextReview: '2099-01-01T00:00:00Z' },
    p2: { status: 'learned', restudies: 1, reviewStep: 3, nextReview: null },
    p3: { status: 'learning', restudies: 1, reviewStep: 0, nextReview: null },
  } } }]);
  const [it] = reviewReport(env);
  assert.equal(it.state, 'review');
  assert.deepEqual(it.points.map((p) => [p.id, p.restudies]), [['p1', 2], ['p2', 1]]);
});

test('all restudied points confirmed, or none restudied, means nothing to review', () => {
  const env = setup([
    { slug: 'b', title: '나', file: progress({ p1: point({ restudies: 1, reviewedAt: '2026-12-01T08:00:00Z' }), p2: point() }) },
    { slug: 'c', title: '다', file: progress({ p1: point(), p2: point() }) },
  ]);
  const items = reviewReport(env);
  assert.deepEqual(items.map((i) => [i.state, i.confirmed]), [['clear', 1], ['clear', 0]]);
  const text = formatReport(items);
  assert.match(text, /나 — 복습할 점 없음 \(복습에서 확인한 점 1개\)/);
  assert.match(text, /다 — 복습할 점 없음$/m);
});

test('the report has no date or schedule words', () => {
  const env = setup([{ slug: 'a', title: '가', file: progress({ p1: point({ restudies: 1 }) }) }, { slug: 'n', title: '안 풂' }]);
  const text = formatReport(reviewReport(env));
  assert.doesNotMatch(text, /복습일|KST|일 뒤|오늘|다음 복습|기준/);
  assert.match(text, /■ 가 — 복습할 점 1개 · https:\/\/claude\.ai\/artifact\/a#review\n {2}- 첫 점 \(다시 공부 1번\)/);
});

test('missing progress file means not solved yet; visual-only rows are skipped', () => {
  const env = setup([{ slug: 'c', title: '다' }]);
  const items = reviewReport(env);
  assert.equal(items.length, 1);
  assert.equal(items[0].state, 'none');
  assert.match(formatReport(items), /다 — 아직 풀지 않음/);
});

test('unknown schema or broken JSON is reported per concept without stopping others', () => {
  const env = setup([
    { slug: 'd', title: '라', file: { schema: 'learn-ste.progress/9', points: {} } },
    { slug: 'e', title: '마', file: '{not json' },
    { slug: 'f', title: '바', file: progress({ p1: point() }) },
  ]);
  const items = reviewReport(env);
  assert.deepEqual(items.map((i) => i.state), ['unread', 'unread', 'clear']);
  assert.match(items[0].reason, /learn-ste\.progress\/9/);
  assert.match(items[1].reason, /JSON/);
  const text = formatReport(items);
  assert.match(text, /! 라 — 기록을 읽지 못함/);
  assert.match(text, /요약: 개념 3 · 복습할 개념 0 · 복습할 점 없음 1 · 아직 안 풂 0 · 못 읽음 2/);
});

test('a wrapped document {id, data, version} is unwrapped', () => {
  const env = setup([{ slug: 'g', title: '사', file: { id: 'progress', version: 3, data: progress({ p1: point({ restudies: 1 }) }) } }]);
  assert.equal(reviewReport(env)[0].state, 'review');
});

test('findProgress searches below the concept folder whatever the user id segment is', () => {
  const root = mkdtempSync(join(tmpdir(), 'qr-'));
  mkdirSync(join(root, 'data', 'users', 'me'), { recursive: true });
  writeFileSync(join(root, 'data', 'users', 'me', 'progress.json'), '{}');
  assert.match(findProgress(root), /data\/users\/me\/progress\.json$/);
  assert.equal(findProgress(join(root, 'nope')), null);
});

test('card-only rows (D14) are skipped like visual-only rows', () => {
  const env = setup([{ slug: 'h', title: '아' }]);
  env.index.concepts.push({ slug: 'card-only', title: '카드만', card: { path: 'card-only/card.md', written: '2026-12-01T17:50:00+09:00' } });
  assert.deepEqual(reviewReport(env).map((i) => i.slug), ['h']);
});

test('CLI prints the report and --json; --dir is required', () => {
  const env = setup([{ slug: 'a', title: '가', file: progress({ p1: point({ restudies: 1 }) }) }]);
  const idx = join(env.root, 'index.json'); writeFileSync(idx, JSON.stringify(env.index));
  const bin = fileURLToPath(new URL('./quiz-review.mjs', import.meta.url));
  const out = execFileSync(process.execPath, [bin, '--dir', env.dir, '--index', idx, '--learn', env.learnDir], { encoding: 'utf8' });
  assert.match(out, /복습할 개념 1/);
  const js = JSON.parse(execFileSync(process.execPath, [bin, '--dir', env.dir, '--index', idx, '--learn', env.learnDir, '--json'], { encoding: 'utf8' }));
  assert.equal(js.items[0].state, 'review');
  assert.throws(() => execFileSync(process.execPath, [bin], { stdio: 'pipe' }), (e) => e.status === 2);
});
