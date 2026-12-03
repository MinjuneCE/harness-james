#!/usr/bin/env node
// quiz-review: lists concepts that have review points, from progress files saved by ArtifactData (out_dir).
// Review is on request only (D16): a review point is a learned point that was restudied and not yet confirmed
// in review. No dates. Uses reviewPoints / restudiedPoints from templates/quiz/quiz-logic.js so review and the
// page share one rule. Reads progress schema 1 (old: reviewStep/nextReview ignored) and 2.
// Read-only. Usage: node quiz-review.mjs --dir <dir> [--index ~/learn/index.json] [--learn ~/learn] [--json]
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

await import(new URL('../templates/quiz/quiz-logic.js', import.meta.url).href);
const L = globalThis.QuizLogic;
export const PROGRESS_SCHEMAS = ['learn-ste.progress/1', 'learn-ste.progress/2'];

export function findProgress(dir) {
  if (!existsSync(dir)) return null;
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop();
    for (const name of readdirSync(d).sort()) {
      const p = join(d, name);
      const st = statSync(p);
      if (st.isDirectory()) stack.push(p);
      else if (name === 'progress.json') return p;
    }
  }
  return null;
}

function pointLabels(learnDir, slug) {
  const f = join(learnDir, slug, 'quiz.json');
  if (!existsSync(f)) return {};
  try {
    const bank = JSON.parse(readFileSync(f, 'utf8'));
    const out = {};
    for (const c of bank.chunks || []) for (const p of c.points || []) out[p.id] = p.label;
    return out;
  } catch { return {}; }
}

// One concept → {slug, title, url, reviewUrl, state: 'review'|'clear'|'none'|'unread', points:[...], confirmed, reason}
export function concept(row, { dir, learnDir }) {
  const base = { slug: row.slug, title: row.title || row.slug, url: row.quiz && row.quiz.url, reviewUrl: row.quiz && row.quiz.url ? `${row.quiz.url}#review` : null };
  const file = findProgress(join(dir, row.slug));
  if (!file) return { ...base, state: 'none' };
  let prog;
  try { prog = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { return { ...base, state: 'unread', reason: 'JSON이 깨졌다' }; }
  if (prog && prog.data && typeof prog.data === 'object' && !prog.schema) prog = prog.data;
  if (!prog || !PROGRESS_SCHEMAS.includes(prog.schema)) return { ...base, state: 'unread', reason: `schema가 ${JSON.stringify(prog && prog.schema)}다(${PROGRESS_SCHEMAS.join('·')}이 아님)` };
  if (!prog.points || typeof prog.points !== 'object') return { ...base, state: 'unread', reason: 'points 칸이 없다' };
  const labels = pointLabels(learnDir, row.slug);
  const open = L.reviewPoints(prog);
  const confirmed = L.restudiedPoints(prog).length - open.length;
  if (open.length) {
    const points = open.map((id) => ({ id, label: labels[id] || id, restudies: prog.points[id].restudies || 0 }));
    return { ...base, state: 'review', points, confirmed };
  }
  return { ...base, state: 'clear', confirmed };
}

export function reviewReport({ dir, index, learnDir }) {
  const rows = (index.concepts || []).filter((c) => c.quiz && c.quiz.url);
  return rows.map((row) => concept(row, { dir, learnDir }));
}

export function formatReport(items) {
  const lines = ['복습할 점'];
  for (const it of items) {
    if (it.state === 'review') {
      lines.push(`■ ${it.title} — 복습할 점 ${it.points.length}개 · ${it.reviewUrl}`);
      for (const d of it.points) lines.push(`  - ${d.label} (다시 공부 ${d.restudies}번)`);
    } else if (it.state === 'clear') lines.push(`□ ${it.title} — 복습할 점 없음${it.confirmed ? ` (복습에서 확인한 점 ${it.confirmed}개)` : ''}`);
    else if (it.state === 'none') lines.push(`□ ${it.title} — 아직 풀지 않음 · ${it.url}`);
    else lines.push(`! ${it.title} — 기록을 읽지 못함(${it.reason})`);
  }
  const n = (s) => items.filter((i) => i.state === s).length;
  lines.push(`요약: 개념 ${items.length} · 복습할 개념 ${n('review')} · 복습할 점 없음 ${n('clear')} · 아직 안 풂 ${n('none')} · 못 읽음 ${n('unread')}`);
  return lines.join('\n');
}

function main(argv) {
  const args = argv.slice(2);
  const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
  if (args.includes('-h') || args.includes('--help') || !opt('--dir')) {
    console.log('쓰는 법: node quiz-review.mjs --dir <폴더> [--index ~/learn/index.json] [--learn ~/learn] [--json]\n<폴더>/<slug>/ 아래에서 ArtifactData가 저장한 progress.json을 찾아, 개념마다 복습할 점(다시 공부했고 아직 복습에서 확인하지 않은 점)을 보인다. 날짜는 보지 않는다. 파일을 쓰지 않는다. 종료 코드: 0 · 2 인자 오류');
    return 2;
  }
  const learnDir = resolve(opt('--learn') || join(homedir(), 'learn'));
  const indexPath = resolve(opt('--index') || join(learnDir, 'index.json'));
  let index;
  try { index = JSON.parse(readFileSync(indexPath, 'utf8')); } catch (e) { console.error(`index.json을 읽지 못함: ${e.message}`); return 2; }
  const items = reviewReport({ dir: resolve(opt('--dir')), index, learnDir });
  console.log(args.includes('--json') ? JSON.stringify({ items }, null, 2) : formatReport(items));
  return 0;
}

if (process.argv[1] && process.argv[1].endsWith('quiz-review.mjs')) process.exitCode = main(process.argv);
