#!/usr/bin/env node
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadViz } from '../lib/frame.mjs';
import { blankRawBlocks, jsonScript, scriptBlocks, styleBlocks } from '../lib/html.mjs';
import { FORMAT_IDS, VISUAL_SCHEMA, titleWords, validateCommon, validateScenes, walkStrings } from '../lib/schema.mjs';

const USAGE = '쓰는 법: node bin/viz-check.mjs <visual.html> [--json <visual.json>] [--publish]';

export const TOKENS = {
  '--bg': ['#f7f7f5', '#141416'],
  '--surface': ['#ffffff', '#1d1d21'],
  '--text': ['#1d1d1f', '#ececf0'],
  '--muted': ['#5f6368', '#a1a1aa'],
  '--border': ['#dcdcd7', '#33333a'],
  '--accent': ['#2a63c9', '#7aa2ff'],
  '--ok': ['#1f7a44', '#4cc27a'],
  '--fail': ['#c23a3a', '#ff6b6b'],
  '--giveup': ['#6e6e6e', '#8b8b94'],
  '--band-alert': ['rgba(194,58,58,.10)', 'rgba(255,107,107,.12)'],
  '--s1': ['#257de0', '#338ced'],
  '--s2': ['#f47230', '#e76624'],
  '--s3': ['#00b894', '#00a888'],
  '--s4': ['#6a4ce2', '#9887ef'],
  '--s5': ['#ee7fac', '#e24d8b'],
  '--s6': ['#f2a600', '#d28e05'],
};
const NS_OK = /^https?:\/\/www\.w3\.org\/(2000\/svg|1999\/xlink|1999\/xhtml|XML\/1998\/namespace)/;
const MAX_BYTES = 16 * 1024 * 1024;

const norm = (v) => v.replace(/\s+/g, '').toLowerCase();

function blockAfter(css, startIdx) {
  const open = css.indexOf('{', startIdx);
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  return null;
}

function declsOf(block) {
  const out = {};
  if (!block) return out;
  for (const m of block.matchAll(/(--[\w-]+|color-scheme)\s*:\s*([^;{}]+)/g)) out[m[1]] = m[2].trim();
  return out;
}

function tokenDiff(decls, col) {
  const bad = [];
  for (const [name, vals] of Object.entries(TOKENS)) {
    if (!(name in decls)) bad.push(`${name} 없음`);
    else if (norm(decls[name]) !== norm(vals[col])) bad.push(`${name}: ${decls[name]} (약속 ${vals[col]})`);
  }
  return bad;
}

function region(text, start, end) {
  const a = text.indexOf(start);
  const b = text.indexOf(end);
  if (a < 0 || b < a) return { inside: '', outside: text, found: false };
  return { inside: text.slice(a, b + end.length), outside: text.slice(0, a) + text.slice(b + end.length), found: true };
}

const textOf = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, 'x').replace(/\s+/g, ' ').trim();

function elementInner(masked, id, tag) {
  const re = new RegExp(`<${tag}\\b[^>]*\\bid="${id}"[^>]*>([\\s\\S]*?)</${tag}>`, 'i');
  const m = re.exec(masked);
  return m ? m[1] : null;
}

export function checkPage(html, { visual = null, visualLabel = 'visual.json', publish = false } = {}) {
  const rows = [];
  const add = (level, rule, detail) => rows.push({ level, rule, detail });
  const masked = blankRawBlocks(html);
  const css = styleBlocks(html).join('\n');
  const scripts = scriptBlocks(html);
  const code = scripts.filter((s) => !/type\s*=\s*["']application\/json["']/i.test(s.attrs)).map((s) => s.body).join('\n');

  const bytes = Buffer.byteLength(html);
  if (bytes > MAX_BYTES) add('FAIL', 'size', `${(bytes / 1048576).toFixed(1)} MB예요. 16 MB 아래여야 해요.`);
  else add(bytes > 2 * 1048576 ? 'WARN' : 'PASS', 'size', `${(bytes / 1024).toFixed(1)} KB`);

  if (publish) {
    const left = [];
    if (/<!doctype/i.test(masked)) left.push('<!doctype>');
    for (const t of ['html', 'head', 'body']) if (new RegExp(`</?${t}\\b`, 'i').test(masked)) left.push(`<${t}>`);
    if (/<meta\b[^>]*\bcharset\s*=/i.test(masked)) left.push('meta charset');
    if (/<meta\b[^>]*\bname\s*=\s*["']?viewport\b/i.test(masked)) left.push('meta viewport');
    if (left.length) add('FAIL', 'publish-wrapper', `게시용 사본에 틀 태그가 남았어요: ${left.join(', ')}`);
    else add('PASS', 'publish-wrapper', '틀 태그와 charset·viewport meta가 없어요');
    if (!/^\s*<title\b/i.test(html)) add('FAIL', 'publish-title-first', '게시용 사본은 <title>로 시작해야 해요');
    else add('PASS', 'publish-title-first', '<title>로 시작해요');
  } else {
    const miss = [];
    if (!/^\s*<!doctype html>/i.test(html)) miss.push('<!doctype html>');
    if (!/<html\b[^>]*\blang="ko"/i.test(masked)) miss.push('<html lang="ko">');
    if (!/<meta\b[^>]*charset="?utf-8/i.test(masked)) miss.push('meta charset');
    if (!/<meta\b[^>]*name="viewport"/i.test(masked)) miss.push('meta viewport');
    if (miss.length) add('FAIL', 'doc-shell', `없어요: ${miss.join(', ')}`);
    else add('PASS', 'doc-shell', 'doctype, lang, charset, viewport');
  }
  if (!/<meta\b[^>]*name="claude:viewport-fit-sides"[^>]*content="cover"/i.test(masked)) add('WARN', 'viewport-fit', 'claude:viewport-fit-sides meta가 없어요');

  const ph = [...html.matchAll(/\/\*@@([A-Z_]+)@@\*\/|<!--@@([A-Z_]+)@@-->/g)].map((m) => m[1] || m[2]);
  if (ph.length) add('FAIL', 'placeholders', `채우지 않은 자리표: ${[...new Set(ph)].join(', ')}`);
  else add('PASS', 'placeholders', '남은 자리표 없음');

  const titles = [...masked.matchAll(/<title\b[^>]*>([\s\S]*?)<\/title>/gi)];
  if (titles.length !== 1) add('FAIL', 'title-words', `<title>이 ${titles.length}개예요. 하나여야 해요`);
  else {
    const t = textOf(html.slice(titles[0].index, titles[0].index + titles[0][0].length));
    const n = titleWords(t);
    add(n >= 2 && n <= 4 ? 'PASS' : 'FAIL', 'title-words', `"${t}" ${n}낱말 (2~4)`);
  }

  const ext = [];
  for (const m of masked.matchAll(/<(script|link|img|iframe|frame|object|embed|video|audio|source|track|image|use|input|form)\b[^>]*>/gi)) {
    const tag = m[1].toLowerCase();
    const attrs = m[0];
    if (tag === 'iframe' || tag === 'frame' || tag === 'object' || tag === 'embed') { ext.push(`<${tag}>`); continue; }
    if (tag === 'script' && /\bsrc\s*=/i.test(attrs)) { ext.push(`<script src>: ${attrs}`); continue; }
    if (tag === 'link' && /\bhref\s*=/i.test(attrs)) { ext.push(`<link href>: ${attrs}`); continue; }
    if (tag === 'form' && /\baction\s*=\s*["']?(https?:)?\/\//i.test(attrs)) { ext.push(`<form action>: ${attrs}`); continue; }
    for (const a of attrs.matchAll(/\b(src|href|xlink:href|srcset|poster|data)\s*=\s*["']?\s*((?:https?:)?\/\/[^"'\s>]+)/gi)) {
      if (!NS_OK.test(a[2])) ext.push(`<${tag} ${a[1]}>: ${a[2]}`);
    }
  }
  const styleAttrs = [...masked.matchAll(/\bstyle\s*=\s*"([^"]*)"/gi)].map((m) => m[1]).join('\n');
  const allCss = `${css}\n${styleAttrs}`;
  if (/@import\b/i.test(allCss)) ext.push('CSS @import');
  for (const m of allCss.matchAll(/url\(\s*["']?([^"')\s]+)/gi)) if (!/^(data:|#)/i.test(m[1])) ext.push(`CSS url(${m[1]})`);
  for (const m of code.matchAll(/https?:\/\/[^\s"'`)<>]+/gi)) if (!NS_OK.test(m[0])) ext.push(`스크립트 안 주소: ${m[0]}`);
  if (ext.length) add('FAIL', 'external-url', `바깥을 부르는 곳: ${[...new Set(ext)].slice(0, 8).join(' | ')}`);
  else add('PASS', 'external-url', '출처 링크 말고 바깥 주소 없음');

  const apis = [];
  for (const [re, name] of [[/\bfetch\s*\(/, 'fetch()'], [/\bXMLHttpRequest\b/, 'XMLHttpRequest'], [/\bnew\s+WebSocket\b/, 'WebSocket'],
    [/\bEventSource\b/, 'EventSource'], [/\bsendBeacon\b/, 'sendBeacon'], [/\bimport\s*\(/, 'import()'], [/\bimportScripts\b/, 'importScripts'],
    [/\bnew\s+Worker\b/, 'Worker']]) if (re.test(code)) apis.push(name);
  if (apis.length) add('FAIL', 'network-api', `네트워크 API를 써요: ${apis.join(', ')}`);
  else add('PASS', 'network-api', '네트워크 API 없음');

  if (/\bwindow\s*\.\s*top\b|\btop\s*\.\s*location\b|\bwindow\s*\.\s*parent\b|\bparent\s*\.\s*location\b/.test(code)) add('FAIL', 'window-top', 'window.top이나 window.parent를 써요');
  else add('PASS', 'window-top', 'window.top 없음');

  const rootIdx = css.search(/(^|[}\s;])\:root\s*\{/);
  const light = rootIdx < 0 ? null : declsOf(blockAfter(css, rootIdx));
  if (!light) add('FAIL', 'tokens', ':root { … } 토큰 블록이 없어요');
  else {
    const bad = tokenDiff(light, 0);
    if (!/light/.test(light['color-scheme'] || '')) bad.push('color-scheme: light 없음');
    add(bad.length ? 'FAIL' : 'PASS', 'tokens', bad.length ? bad.join('; ') : `밝음 토큰 ${Object.keys(TOKENS).length}개가 약속과 같아요`);
  }
  const mediaIdx = css.search(/@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)/);
  const mediaBlock = mediaIdx < 0 ? null : blockAfter(css, mediaIdx);
  const guardIdx = mediaBlock == null ? -1 : mediaBlock.search(/:root:not\(\[data-theme=["']?light["']?\]\)\s*\{/);
  const darkA = guardIdx < 0 ? null : declsOf(blockAfter(mediaBlock, guardIdx));
  const attrIdx = css.search(/:root\[data-theme=["']?dark["']?\]\s*\{/);
  const darkB = attrIdx < 0 ? null : declsOf(blockAfter(css, attrIdx));
  const darkBad = [];
  if (!darkA) darkBad.push('@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { … } } 없음');
  else darkBad.push(...tokenDiff(darkA, 1).map((x) => `media 가드 ${x}`), ...(/dark/.test(darkA['color-scheme'] || '') ? [] : ['media 가드 color-scheme: dark 없음']));
  if (!darkB) darkBad.push(':root[data-theme="dark"] { … } 없음');
  else darkBad.push(...tokenDiff(darkB, 1).map((x) => `data-theme 가드 ${x}`), ...(/dark/.test(darkB['color-scheme'] || '') ? [] : ['data-theme 가드 color-scheme: dark 없음']));
  add(darkBad.length ? 'FAIL' : 'PASS', 'dark-guard', darkBad.length ? darkBad.join('; ') : '다크 가드 두 곳이 약속과 같아요');

  const bodyIdx = css.search(/(^|[}\s])body\s*\{/);
  const bodyDecl = bodyIdx < 0 ? '' : blockAfter(css, bodyIdx) || '';
  if (/background(-color)?\s*:\s*var\(--bg\)/.test(bodyDecl)) add('PASS', 'body-bg', 'body { background: var(--bg) }');
  else add('FAIL', 'body-bg', 'body 배경을 var(--bg)로 정하지 않았어요');

  const cssOwn = region(css, '/* viz:common-css:start */', '/* viz:common-css:end */');
  const overridden = Object.keys(TOKENS).filter((t) => new RegExp(`${t}\\s*:`).test(cssOwn.outside));
  if (overridden.length) add('WARN', 'token-override', `형식 틀이 공통 토큰을 다시 정해요: ${overridden.join(', ')}`);

  const jsOwn = region(code, '/* viz:common-js:start */', '/* viz:common-js:end */');
  if (!/@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/.test(css)) add('FAIL', 'reduced-motion', '@media (prefers-reduced-motion: reduce)가 없어요');
  else if (/requestAnimationFrame|\.animate\s*\(|setInterval\s*\(/.test(jsOwn.outside) && !/Viz\.reduced\s*\(|prefers-reduced-motion/.test(jsOwn.outside)) {
    add('WARN', 'reduced-motion', '틀 스크립트가 움직이는데 Viz.reduced()를 보지 않아요');
  } else add('PASS', 'reduced-motion', 'prefers-reduced-motion 처리 있음');

  const slotMiss = [];
  for (const [id, tag] of [['viz-root', 'div'], ['viz-band', 'header'], ['viz-badge', 'span'], ['viz-reason', 'span'], ['viz-head', 'section'], ['viz-title', 'h1'],
    ['viz-stage', 'main'], ['viz-recap', 'section'], ['viz-foot', 'footer']]) {
    if (!new RegExp(`<${tag}\\b[^>]*\\bid="${id}"`, 'i').test(masked)) slotMiss.push(`<${tag} id="${id}">`);
  }
  if (!jsOwn.found) slotMiss.push('frame/common.js');
  if (!cssOwn.found) slotMiss.push('frame/common.css');
  add(slotMiss.length ? 'FAIL' : 'PASS', 'frame-slots', slotMiss.length ? `없어요: ${slotMiss.join(', ')}` : '틀 자리와 공통 CSS·JS가 다 있어요');

  const dataJ = jsonScript(html, 'viz-data');
  let data = null;
  if (!dataJ.found) add('FAIL', 'data', '<script type="application/json" id="viz-data">가 없어요');
  else if (dataJ.error) add('FAIL', 'data', `viz-data JSON을 못 읽어요: ${dataJ.error}`);
  else {
    data = dataJ.value;
    const { errors } = validateCommon(data, loadViz());
    add(errors.length ? 'FAIL' : 'PASS', 'data', errors.length ? errors.join(' / ') : 'viz-data 공통 칸이 맞아요');
    const textUrls = [];
    walkStrings(data, (s, path) => {
      if (/^sources\[\d+\]\.url$/.test(path)) return;
      if (/https?:\/\//i.test(s)) textUrls.push(path);
    });
    if (textUrls.length) add('WARN', 'data-url', `출처 말고 글 안에 주소가 있어요(불러오지는 않아요): ${textUrls.join(', ')}`);
  }

  const band = elementInner(masked, 'viz-band', 'header');
  const badge = elementInner(masked, 'viz-badge', 'span');
  const fmt = data && FORMAT_IDS.includes(data.format) ? loadViz().FORMATS[data.format] : null;
  const badgeText = badge == null ? '' : textOf(badge);
  const reasonText = band == null ? '' : textOf(band).replace(badgeText, '').trim();
  if (!badge || !/형식 [①②③④⑤]/.test(badgeText)) add('FAIL', 'badge-reason', '형식 배지(형식 ①~⑤)가 없어요');
  else if (fmt && !badgeText.includes(fmt.name)) add('FAIL', 'badge-reason', `배지 "${badgeText}"가 format ${data.format}(${fmt.name})과 달라요`);
  else if (!reasonText) add('FAIL', 'badge-reason', '고른 이유 줄이 비었어요');
  else add('PASS', 'badge-reason', `${badgeText} · ${reasonText}`);

  const count = (inner, tag) => (inner == null ? -1 : (inner.match(new RegExp(`<${tag}\\b`, 'gi')) || []).length);
  const core = count(elementInner(masked, 'viz-core', 'ol'), 'li');
  const mythsInner = (/<div\b[^>]*\bid="viz-myths"[^>]*>([\s\S]*?)<\/div>/i.exec(masked) || [])[1];
  const myths = count(mythsInner ?? null, 'p');
  const simp = count(elementInner(masked, 'viz-simplified', 'ul'), 'li');
  const recapBad = [];
  if (core !== 3) recapBad.push(`핵심 ${core < 0 ? '없음' : `${core}줄`}(3줄)`);
  if (myths < 1 || myths > 2) recapBad.push(`흔한 오해 ${myths < 0 ? '없음' : `${myths}개`}(1~2개)`);
  if (simp < 1) recapBad.push('단순화한 것 없음');
  add(recapBad.length ? 'FAIL' : 'PASS', 'recap', recapBad.length ? recapBad.join(', ') : `핵심 3줄, 오해 ${myths}개, 단순화 ${simp}개`);

  const srcInner = elementInner(masked, 'viz-sources', 'ul');
  const links = srcInner == null ? 0 : (srcInner.match(/<a\b[^>]*href="https?:\/\//gi) || []).length;
  add(links > 0 ? 'PASS' : 'FAIL', 'sources', links > 0 ? `출처 링크 ${links}개` : '출처 링크가 없어요');

  const btn = /<button\b[^>]*\bid="next-step"[^>]*>/i.exec(masked);
  const copy = btn && /data-copy="([^"]+)"/.exec(btn[0]);
  const nextOk = copy && /\bid="next-step-text"/.test(masked) && /\bid="next-step-msg"/.test(masked);
  add(nextOk ? 'PASS' : 'FAIL', 'next-step', nextOk ? `복사 단추: ${copy[1]}` : '다음 단계 복사 단추(#next-step, #next-step-text, #next-step-msg)가 없어요');

  const scJ = jsonScript(html, 'viz-scenes');
  let manifest = null;
  if (!scJ.found) add('FAIL', 'scenes', '<script type="application/json" id="viz-scenes">가 없어요');
  else if (scJ.error) add('FAIL', 'scenes', `viz-scenes JSON을 못 읽어요: ${scJ.error}`);
  else {
    manifest = scJ.value;
    const errs = validateScenes(manifest);
    const ids = new Set(Array.isArray(manifest) ? manifest.map((s) => s && s.id) : []);
    const staticIds = [...masked.matchAll(/\bid="(scene-\d+)"/g)].map((m) => m[1]);
    const dup = staticIds.filter((id, i) => staticIds.indexOf(id) !== i);
    const stray = staticIds.filter((id) => !ids.has(id));
    if (dup.length) errs.push(`HTML에 겹친 장면 id: ${[...new Set(dup)].join(', ')}`);
    if (stray.length) errs.push(`장면 목록에 없는 id: ${stray.join(', ')}`);
    add(errs.length ? 'FAIL' : 'PASS', 'scenes', errs.length ? errs.join(' / ') : `장면 ${manifest.length}개 (HTML에 바로 있는 것 ${staticIds.length}개)`);
  }

  if (!visual) add('WARN', 'visual-json', `${visualLabel}이 없어 장면 목록을 맞대 보지 못했어요`);
  else {
    const bad = [];
    if (visual.schema !== VISUAL_SCHEMA) bad.push(`schema ${JSON.stringify(visual.schema)}`);
    if (data && visual.slug !== data.slug) bad.push(`slug ${visual.slug} ≠ ${data.slug}`);
    if (data && visual.format !== data.format) bad.push(`format ${visual.format} ≠ ${data.format}`);
    if (data && visual.title !== data.title) bad.push(`title ${visual.title} ≠ ${data.title}`);
    if (manifest && JSON.stringify(visual.scenes) !== JSON.stringify(manifest)) {
      const a = (visual.scenes || []).map((s) => s.id).join(',');
      const b = manifest.map((s) => s.id).join(',');
      bad.push(a === b ? '장면 제목·branch·covers가 페이지와 달라요' : `장면 id [${a}] ≠ 페이지 [${b}]`);
    }
    add(bad.length ? 'FAIL' : 'PASS', 'visual-json', bad.length ? bad.join('; ') : `${visualLabel}과 페이지가 같아요`);
  }
  return rows;
}

export function summarize(rows) {
  const n = { PASS: 0, WARN: 0, FAIL: 0 };
  for (const r of rows) n[r.level] += 1;
  return n;
}

function main() {
  const argv = process.argv.slice(2);
  let file = null;
  let jsonPath = null;
  let publish = false;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--json') jsonPath = resolve(argv[(i += 1)] ?? '');
    else if (argv[i] === '--publish') publish = true;
    else if (argv[i] === '-h' || argv[i] === '--help') { console.log(USAGE); return; }
    else if (!file) file = resolve(argv[i]);
    else { console.error(USAGE); process.exit(2); }
  }
  if (!file) { console.error(USAGE); process.exit(2); }
  if (!existsSync(file)) { console.error(`파일이 없어요: ${file}`); process.exit(2); }
  const html = readFileSync(file, 'utf8');
  const vj = jsonPath ?? join(dirname(file), 'visual.json');
  let visual = null;
  if (existsSync(vj)) {
    try { visual = JSON.parse(readFileSync(vj, 'utf8')); } catch (e) { console.error(`visual.json을 못 읽어요: ${e.message}`); process.exit(2); }
  }
  const rows = checkPage(html, { visual, visualLabel: vj, publish });
  for (const r of rows) console.log(`${r.level.padEnd(4)}  ${r.rule}  ${r.detail}`);
  const n = summarize(rows);
  console.log(`요약: PASS ${n.PASS}, WARN ${n.WARN}, FAIL ${n.FAIL}${publish ? ' (게시용 사본)' : ''}`);
  process.exit(n.FAIL ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main();
