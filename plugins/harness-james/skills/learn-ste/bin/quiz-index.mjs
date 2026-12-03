#!/usr/bin/env node
// quiz-index: records learn-ste outputs in ~/learn/index.json (form: guide/quiz.md 0.2).
//   <quiz.json> --url <URL>   published quiz page → quiz.json `publish` + the row's `quiz` field (and `card` if card.md is beside it and the row has none)
//   --card <slug>/card.md     normal card → the row's `card` field (D14: card-only concepts are listed too)
// Only its own fields and `updated` are written; other fields are kept.
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';

export const INDEX_SCHEMA = 'learn-index/1';
export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
const URL_RE = /^https:\/\/claude\.ai\/(?:code\/)?artifact\/[A-Za-z0-9_-]+$/;

export function kstStamp(t = Date.now()) {
  const d = new Date(t + 9 * 3600000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}+09:00`;
}
export const kstDate = (t = Date.now()) => kstStamp(t).slice(0, 10);

function withRow(index, { slug, title, day }, change) {
  const base = index && typeof index === 'object' ? index : {};
  const out = { ...base, schema: base.schema || INDEX_SCHEMA, concepts: Array.isArray(base.concepts) ? base.concepts.map((c) => ({ ...c })) : [] };
  if (out.schema !== INDEX_SCHEMA) throw new Error(`index.json schema '${out.schema}'를 모른다`);
  let row = out.concepts.find((c) => c.slug === slug);
  if (!row) { row = { slug, title, created: day }; out.concepts.push(row); }
  if (!row.title) row.title = title;
  if (!row.created) row.created = day;
  row.updated = day;
  change(row);
  return out;
}

export function upsertIndex(index, { slug, title, url, mode, published, card = null }) {
  return withRow(index, { slug, title, day: published.slice(0, 10) }, (row) => {
    row.quiz = { url, mode, published };
    if (card && !row.card) row.card = card;
  });
}

// card = { path: '<slug>/card.md', written: KST ISO }
export function upsertCard(index, { slug, title, card }) {
  return withRow(index, { slug, title, day: card.written.slice(0, 10) }, (row) => { row.card = card; });
}

// Title from the card's '- **이름** 지수 백오프 (exponential backoff)' line → '지수 백오프'.
export function cardTitle(text) {
  const m = /^\s*-\s*\*\*이름\*\*\s*(.+)$/m.exec(text || '');
  if (!m) return null;
  return m[1].replace(/\s*[(（][^()（）]*[)）]\s*$/, '').trim() || null;
}

export function applyPublish(bank, { url, published, capabilities = ['sample', 'db', 'user'] }) {
  return { ...bank, publish: { url, published, capabilities } };
}

function writeAtomic(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, text);
  renameSync(tmp, path);
}

const DEFAULT_INDEX = () => join(homedir(), 'learn', 'index.json');
const readIndex = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null);

export function record(bankPath, { url, indexPath = DEFAULT_INDEX(), now = Date.now() }) {
  if (!URL_RE.test(url)) throw new Error(`URL이 claude.ai 아티팩트 주소가 아니다: ${url}`);
  const file = resolve(bankPath);
  const bank = JSON.parse(readFileSync(file, 'utf8'));
  const published = kstStamp(now);
  const index = readIndex(indexPath);
  const cardFile = join(dirname(file), 'card.md');
  const card = existsSync(cardFile) && dirname(dirname(file)) === dirname(resolve(indexPath))
    ? { path: `${bank.slug}/card.md`, written: kstStamp(statSync(cardFile).mtimeMs) } : null;
  const next = upsertIndex(index, { slug: bank.slug, title: bank.title, url, mode: bank.mode === 'deep' ? 'deep' : 'quiz', published, card });
  writeAtomic(file, JSON.stringify(applyPublish(bank, { url, published }), null, 2) + '\n');
  writeAtomic(indexPath, JSON.stringify(next, null, 2) + '\n');
  return { published, indexPath, concepts: next.concepts.length };
}

export function recordCard(cardPath, { title = null, indexPath = DEFAULT_INDEX(), now = Date.now() }) {
  const file = resolve(cardPath);
  if (!existsSync(file)) throw new Error(`카드 파일이 없다: ${file}`);
  const idxDir = dirname(resolve(indexPath));
  const rel = relative(idxDir, file).split(sep).join('/');
  const slug = basename(dirname(file));
  if (basename(file) !== 'card.md' || rel !== `${slug}/card.md`) throw new Error(`카드는 ${idxDir}/<slug>/card.md에 있어야 한다: ${file}`);
  if (!SLUG_RE.test(slug)) throw new Error(`폴더 이름 '${slug}'가 slug 규칙(영문 소문자·숫자·-, 40자 이하)에 맞지 않는다`);
  const t = title || cardTitle(readFileSync(file, 'utf8')) || slug;
  const card = { path: rel, written: kstStamp(now) };
  const next = upsertCard(readIndex(indexPath), { slug, title: t, card });
  writeAtomic(indexPath, JSON.stringify(next, null, 2) + '\n');
  return { slug, title: t, card, indexPath, concepts: next.concepts.length };
}

function main(argv) {
  const args = argv.slice(2);
  const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
  const help = args.includes('-h') || args.includes('--help');
  if (!args.length || help || (!opt('--url') && !opt('--card'))) {
    console.log('쓰는 법:\n  node quiz-index.mjs <quiz.json> --url <https://claude.ai/artifact/…> [--index ~/learn/index.json]\n  node quiz-index.mjs --card ~/learn/<slug>/card.md [--title <제목>] [--index ~/learn/index.json]\n종료 코드: 0 · 1 실패 · 2 인자 오류');
    return help ? 0 : 2;
  }
  const indexPath = opt('--index') ? resolve(opt('--index')) : undefined;
  if (opt('--card')) {
    try {
      const r = recordCard(opt('--card'), { title: opt('--title'), indexPath });
      console.log(`기록함: ${r.indexPath} · ${r.slug}(${r.title}) card ${r.card.path} · ${r.card.written} (개념 ${r.concepts}개)`);
      return 0;
    } catch (e) { console.error(`실패: ${e.message}`); return 1; }
  }
  try {
    const r = record(args[0], { url: opt('--url'), indexPath });
    console.log(`기록함: quiz.json publish · ${r.indexPath} (개념 ${r.concepts}개) · ${r.published}`);
    return 0;
  } catch (e) { console.error(`실패: ${e.message}`); return 1; }
}

if (process.argv[1] && process.argv[1].endsWith('quiz-index.mjs')) process.exitCode = main(process.argv);
