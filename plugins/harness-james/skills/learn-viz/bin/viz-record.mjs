#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const USAGE = `쓰기: node viz-record.mjs <개념 폴더> --url <게시 URL> [--published <ISO 시각>] [--index <index.json 경로>]
  개념 폴더의 visual.json에 url·published를 적고, ~/learn/index.json의 그 개념 줄에서 visual 칸과 updated만 바꾼다.`;

const SLUG = /^[a-z0-9-]{1,40}$/;
const ARTIFACT_URL = /^https:\/\/claude\.ai\/(artifact\/[A-Za-z0-9]+|code\/artifact\/[0-9a-f-]+)$/;

export function kstNow(date = new Date()) {
  const t = new Date(date.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 19);
  return `${t}+09:00`;
}

export function parseArgs(argv) {
  const out = { dir: null, url: null, published: null, index: join(homedir(), 'learn', 'index.json') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url') out.url = argv[++i];
    else if (a === '--published') out.published = argv[++i];
    else if (a === '--index') out.index = argv[++i];
    else if (a.startsWith('--')) throw new Error(`모르는 옵션이에요: ${a}`);
    else if (!out.dir) out.dir = a;
    else throw new Error(`인자가 너무 많아요: ${a}`);
  }
  if (!out.dir) throw new Error('개념 폴더를 주세요.');
  if (!out.url || !ARTIFACT_URL.test(out.url)) throw new Error('--url에 claude.ai artifact 주소를 주세요.');
  if (out.published && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}([+-]\d{2}:\d{2}|Z)$/.test(out.published)) throw new Error('--published는 ISO 8601 시각이어야 해요.');
  return out;
}

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(tmp, path);
}

export function recordVisual(visual, { url, published }) {
  return { ...visual, url, published };
}

export function recordIndex(index, visual, { url, published }) {
  const base = index && typeof index === 'object' ? index : {};
  const concepts = Array.isArray(base.concepts) ? base.concepts.slice() : [];
  const day = published.slice(0, 10);
  const entry = { url, format: visual.format, published };
  const i = concepts.findIndex((c) => c && c.slug === visual.slug);
  if (i >= 0) {
    concepts[i] = { ...concepts[i], visual: entry, updated: day };
  } else {
    concepts.push({ slug: visual.slug, title: visual.title, created: day, updated: day, visual: entry });
  }
  return { schema: base.schema || 'learn-index/1', ...base, concepts };
}

export function run(argv) {
  const opt = parseArgs(argv);
  const vPath = join(opt.dir, 'visual.json');
  if (!existsSync(vPath)) throw new Error(`visual.json이 없어요: ${vPath}. 먼저 viz-build로 만드세요.`);
  const visual = JSON.parse(readFileSync(vPath, 'utf8'));
  if (!SLUG.test(visual.slug || '')) throw new Error(`visual.json의 slug가 규칙(영문 소문자·숫자·-, 40자 이하)에 맞지 않아요: ${visual.slug}`);
  const published = opt.published || kstNow();
  writeJson(vPath, recordVisual(visual, { url: opt.url, published }));
  const index = existsSync(opt.index) ? JSON.parse(readFileSync(opt.index, 'utf8')) : null;
  writeJson(opt.index, recordIndex(index, visual, { url: opt.url, published }));
  return { vPath, index: opt.index, published };
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const r = run(process.argv.slice(2));
    console.log(`적었어요: ${r.vPath}, ${r.index} (published ${r.published})`);
  } catch (e) {
    console.error(`viz-record: ${e.message}\n${USAGE}`);
    process.exit(1);
  }
}
