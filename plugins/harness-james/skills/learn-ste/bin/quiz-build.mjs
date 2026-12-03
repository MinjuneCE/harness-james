#!/usr/bin/env node
// quiz-build: puts a question bank into the quiz page template and writes one self-contained HTML file.
// Full document (file://) by default; --publish-out also writes the publish copy without the document wrapper.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkBank, loadSteCheck, formatLines, pageTitle } from './quiz-check.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const TEMPLATE_DIR = join(here, '..', 'templates', 'quiz');
const STE_START = '// ---- ste-core 시작 ----';
const STE_END = '// ---- ste-core 끝 ----';

const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const jsonForScript = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

export function bankHash(text) { return createHash('sha256').update(text).digest('hex').slice(0, 8); }

export function steCoreBlock(steSource) {
  if (!steSource) return '';
  const a = steSource.indexOf(STE_START), b = steSource.indexOf(STE_END);
  if (a < 0 || b < 0 || b < a) return '';
  const core = steSource.slice(a, b + STE_END.length);
  return `(function () {\n${core}\nwindow.LearnSte = { checkText: checkText };\n})();`;
}

// Returns {head, body}: head = <title>/<meta>/<style>, body = page markup and scripts.
export function renderPage(bank, { templateDir = TEMPLATE_DIR, steSource = null } = {}) {
  const read = (f) => readFileSync(join(templateDir, f), 'utf8');
  let src = read('quiz.src.html');
  const parts = {
    '/*@@CSS@@*/': read('frame.css').trim() + '\n' + read('quiz.css').trim(),
    '/*@@JS@@*/': read('quiz-logic.js').trim() + '\n' + read('quiz.js').trim(),
    '/*@@BANK@@*/': jsonForScript(bank),
    '/*@@STE@@*/': steCoreBlock(steSource),
    '@@TITLE@@': escHtml(pageTitle(bank)),
    '@@BADGE@@': bank.mode === 'deep' ? '깊이 학습' : '퀴즈',
    '@@BAND_NOTE@@': escHtml(bank.mode === 'deep' ? '퀴즈에 내 말로 설명, 경계 사례, 이웃 개념을 더했어요.' : '토막마다 읽고, 그 토막의 점을 문제로 익혀요.'),
  };
  for (const [k, v] of Object.entries(parts)) src = src.split(k).join(v);
  const rest = src.replace(/<script type="application\/json" id="bank">[\s\S]*?<\/script>/, '').replace('<!--@@BODY@@-->', '');
  if (/\/\*@@|@@[A-Z_]+@@/.test(rest)) throw new Error('template: unreplaced placeholder');
  const cut = src.indexOf('<!--@@BODY@@-->');
  if (cut < 0) throw new Error('template: <!--@@BODY@@--> marker missing');
  return { head: src.slice(0, cut).trim(), body: src.slice(cut + '<!--@@BODY@@-->'.length).trim() };
}

export function fullDocument({ head, body }) {
  return `<!doctype html>\n<html lang="ko">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n${head}\n</head>\n<body>\n${body}\n</body>\n</html>\n`;
}
export function publishDocument({ head, body }) { return `${head}\n${body}\n`; }

export async function build(bankPath, { out = null, publishOut = null, skipCheck = false } = {}) {
  const file = resolve(bankPath);
  const text = readFileSync(file, 'utf8');
  const bank = JSON.parse(text);
  const dir = dirname(file);
  if (!bank.visual && existsSync(join(dir, 'visual.json'))) {
    const v = JSON.parse(readFileSync(join(dir, 'visual.json'), 'utf8'));
    bank.visual = { url: v.url || null, scenes: (v.scenes || []).map((s) => ({ id: s.id, title: s.title, covers: s.covers })) };
  }
  const steCheck = await loadSteCheck();
  const cardText = existsSync(join(dir, 'card.md')) ? readFileSync(join(dir, 'card.md'), 'utf8') : null;
  const rows = checkBank(bank, { steCheck, cardText });
  const fails = rows.filter((r) => r[0] === 'FAIL');
  if (fails.length && !skipCheck) return { ok: false, rows };
  bank.build = { hash: bankHash(text), at: new Date().toISOString(), tool: 'quiz-build/1' };
  const steSrcPath = join(here, 'ste-check.mjs');
  const steSource = existsSync(steSrcPath) ? readFileSync(steSrcPath, 'utf8') : null;
  const page = renderPage(bank, { steSource });
  const outPath = resolve(out || join(dir, 'quiz.html'));
  writeFileSync(outPath, fullDocument(page));
  let publishPath = null;
  if (publishOut) { publishPath = resolve(publishOut); writeFileSync(publishPath, publishDocument(page)); }
  return { ok: true, rows, outPath, publishPath, hash: bank.build.hash, ste: !!steCoreBlock(steSource) };
}

async function main(argv) {
  const args = argv.slice(2);
  if (!args.length || args.includes('-h') || args.includes('--help')) {
    console.log('쓰는 법: node quiz-build.mjs <quiz.json> [--out quiz.html] [--publish-out <파일>]\n빌드 전에 quiz-check를 돌려 FAIL이 있으면 멈춘다(종료 코드 1).');
    return args.length ? 0 : 2;
  }
  const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
  let r;
  try { r = await build(args[0], { out: opt('--out'), publishOut: opt('--publish-out') }); } catch (e) { console.error(`빌드 실패: ${e.message}`); return 2; }
  if (!r.ok) {
    for (const line of formatLines(r.rows, { quiet: true })) console.log(line);
    console.log('quiz-check FAIL이 있어 만들지 않았다.');
    return 1;
  }
  const w = r.rows.filter((x) => x[0] === 'WARN').length;
  console.log(`만듦: ${r.outPath}${r.publishPath ? `\n게시용: ${r.publishPath}` : ''}\n은행 지문 ${r.hash} · quiz-check FAIL 0 · WARN ${w} · 페이지 ste-check ${r.ste ? '들어감' : '없음'}`);
  return 0;
}

if (process.argv[1] && process.argv[1].endsWith('quiz-build.mjs')) main(process.argv).then((c) => { process.exitCode = c; });
