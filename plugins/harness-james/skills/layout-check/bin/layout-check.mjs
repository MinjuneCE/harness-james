#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isLocalUrl, launch } from '../lib/browser.mjs';
import { markScript, renderMarkdown, slug } from '../lib/report.mjs';
import { applyAllow, counts, judge } from '../lib/rules.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const PROBE = readFileSync(join(here, '..', 'lib', 'probe.js'), 'utf8');
const DEFAULT_WIDTHS = [760, 1024, 1440, 2000];
const DEFAULT_ZOOM_BASE = 1280;

const USAGE = `쓰는 법: layout-check.mjs <주소> [<주소> ...] [옵션]
  주소              localhost·127.0.0.1·file:// 만 열어요. 여러 화면(탭, 상태)은 주소를 여럿 줘요
  --widths 760,1024,1440,2000   검사할 창 폭(px)
  --zoom 1280       이 폭의 200% 확대(폭/2 CSS px)를 한 번 더 봐요. 0이면 끔
  --out <폴더>      결과 폴더(기본: 임시 폴더 아래 layout-check/<시각>)
  --click <선택자>  찍기 전에 누를 요소(여러 번 줄 수 있음)
  --allow <파일>    받아들인 항목 목록(JSON 배열: {rule, match?, widths?, why})
  --settle <ms>     준비 뒤 기다림(기본 500)
  --no-shots        캡처를 남기지 않음(검사만)
  --json            요약 대신 report.json 내용을 표준 출력으로
종료 코드: 0 FAIL 없음 · 1 FAIL 있음 · 2 인자·연결 오류`;

export function parseArgs(argv) {
  const opts = { urls: [], widths: DEFAULT_WIDTHS, zoom: DEFAULT_ZOOM_BASE, out: null, clicks: [], allow: [], settle: 500, shots: true, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    const value = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} 뒤에 값이 없어요`);
      return v;
    };
    if (a === '--widths') {
      opts.widths = value().split(',').map((x) => Number(x.trim()));
      if (!opts.widths.length || opts.widths.some((w) => !Number.isInteger(w) || w < 200 || w > 4000)) throw new Error('--widths는 200~4000 사이 정수를 쉼표로 이어 줘요');
    } else if (a === '--zoom') {
      opts.zoom = Number(value());
      if (!Number.isInteger(opts.zoom) || (opts.zoom !== 0 && opts.zoom < 400)) throw new Error('--zoom은 0(끔)이나 400 이상 정수예요');
    } else if (a === '--out') opts.out = resolve(value());
    else if (a === '--click') opts.clicks.push(value());
    else if (a === '--allow') opts.allow = JSON.parse(readFileSync(value(), 'utf8'));
    else if (a === '--settle') opts.settle = Number(value());
    else if (a === '--no-shots') opts.shots = false;
    else if (a === '--json') opts.json = true;
    else if (a === '-h' || a === '--help') opts.help = true;
    else if (a.startsWith('--')) throw new Error(`모르는 옵션: ${a}`);
    else opts.urls.push(a);
  }
  if (!opts.help && !opts.urls.length) throw new Error('주소를 하나 이상 주세요');
  for (const u of opts.urls) if (!isLocalUrl(u)) throw new Error(`localhost와 file://만 열어요: ${u}`);
  if (!Array.isArray(opts.allow)) throw new Error('--allow 파일은 JSON 배열이에요');
  return opts;
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export async function run(opts) {
  const out = opts.out ?? join(tmpdir(), 'layout-check', stamp());
  mkdirSync(out, { recursive: true });
  const runs = [];
  for (const url of opts.urls) {
    for (const w of opts.widths) runs.push({ url, width: w, widthLabel: `${w}` });
    if (opts.zoom) runs.push({ url, width: Math.round(opts.zoom / 2), widthLabel: `${opts.zoom} 200%(${Math.round(opts.zoom / 2)})` });
  }
  const labels = new Map();
  for (const url of opts.urls) {
    let label = slug(url);
    while ([...labels.values()].includes(label)) label += '-x';
    labels.set(url, label);
  }

  const browser = await launch();
  const pages = [];
  const blocked = new Set();
  try {
    for (const r of runs) {
      const label = labels.get(r.url);
      const page = { url: r.url, label, width: r.width, widthLabel: r.widthLabel, findings: [], warnings: [] };
      pages.push(page);
      let tab;
      try {
        tab = await browser.open(r.url, { width: r.width, settleMs: opts.settle, clicks: opts.clicks });
        page.warnings.push(...tab.warnings);
        const raw = await tab.evaluate(PROBE);
        page.findings = applyAllow(judge(raw), opts.allow, r.width);
        if (opts.shots) {
          const base = `${label}-${r.width}`;
          const plain = await tab.screenshot();
          writeFileSync(join(out, `${base}.png`), plain.png);
          page.shot = join(out, `${base}.png`);
          if (page.findings.some((f) => f.level !== 'ALLOW')) {
            await tab.evaluate(markScript(page.findings));
            const marked = await tab.screenshot();
            writeFileSync(join(out, `${base}-marked.png`), marked.png);
            page.marked = join(out, `${base}-marked.png`);
          }
        }
        page.raw = raw;
        tab.blocked.forEach((u) => blocked.add(u));
      } catch (error) {
        page.error = error instanceof Error ? error.message : String(error);
      } finally {
        if (tab) await tab.close();
      }
    }
  } finally {
    browser.close();
  }

  const report = { startedAt: new Date().toISOString(), out, pages, blocked: [...blocked] };
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
  writeFileSync(join(out, 'report.md'), renderMarkdown(report));
  return report;
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`${error.message}\n\n${USAGE}`);
    process.exit(2);
  }
  if (opts.help) {
    console.log(USAGE);
    return;
  }
  const hardStop = setTimeout(() => {
    console.error('10분 안에 끝나지 않았어요');
    process.exit(2);
  }, 600_000);
  let report;
  try {
    report = await run(opts);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(2);
  }
  clearTimeout(hardStop);
  const all = report.pages.flatMap((p) => p.findings);
  const c = counts(all);
  const errors = report.pages.filter((p) => p.error);
  if (opts.json) console.log(JSON.stringify(report, (k, v) => (k === 'raw' ? undefined : v), 1));
  else {
    console.log(renderMarkdown(report).split('\n## ')[0]);
    for (const p of report.pages) p.findings.filter((f) => f.level !== 'ALLOW').forEach((f) => console.log(`${f.level}  ${p.label} ${p.widthLabel}  ${f.rule}  ${f.message}`));
    console.log(`\n보고서: ${join(report.out, 'report.md')}`);
    if (report.blocked.length) console.log(`막은 바깥 요청 ${report.blocked.length}개`);
  }
  if (errors.length) {
    for (const p of errors) console.error(`열지 못함: ${p.url} ${p.widthLabel}: ${p.error}`);
    process.exit(2);
  }
  process.exit(c.FAIL ? 1 : 0);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
