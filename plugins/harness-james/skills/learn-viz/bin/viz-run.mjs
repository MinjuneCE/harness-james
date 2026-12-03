#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { findChrome, launch } from '../lib/chrome.mjs';

const USAGE = '쓰는 법: node bin/viz-run.mjs <visual.html> [--json <visual.json>] [--shots <폴더>] [--name <이름>]';
const WIDTHS = [390, 768, 1280];
const AUTOPLAY_WAIT_MS = 1200;

const PROBE = `(() => {
  const de = document.documentElement;
  const cw = de.clientWidth;
  const sw = Math.max(de.scrollWidth, document.body ? document.body.scrollWidth : 0);
  const wide = [];
  if (sw > cw) {
    for (const el of document.body.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.width && r.right > cw + 0.5 && getComputedStyle(el).position !== 'fixed') wide.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\\s+/)[0] : '')) + ' → ' + Math.round(r.right));
      if (wide.length >= 4) break;
    }
  }
  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id).filter((id) => /^scene-\\d+$/.test(id));
  const text = (sel) => { const el = document.querySelector(sel); return el ? el.textContent.trim() : null; };
  const running = document.getAnimations ? document.getAnimations().filter((a) => a.playState === 'running').length : 0;
  let checks = null;
  let checkErr = null;
  try { checks = typeof window.__vizCheck === 'function' ? window.__vizCheck() : null; } catch (e) { checkErr = String(e && e.message || e); }
  return {
    overflow: sw - cw, wide, ids, running, checks, checkErr,
    booted: typeof Viz !== 'undefined' && !!Viz.data,
    badge: text('#viz-badge'), reason: text('#viz-reason'), title: text('#viz-title'),
    core: document.querySelectorAll('#viz-core > li').length,
    sources: document.querySelectorAll('#viz-sources a[href]').length,
    next: !!document.getElementById('next-step'),
  };
})()`;

const TERM_PROBE = `(async () => {
  const t = document.querySelector('.term[data-term]');
  if (!t) return { skipped: true };
  t.focus();
  const tip = document.getElementById('viz-term-tip');
  const shown = !!tip && tip.classList.contains('is-on') && tip.textContent.trim().length > 0;
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  const hidden = !!tip && !tip.classList.contains('is-on');
  t.blur();
  return { shown, hidden };
})()`;

const COPY_PROBE = `(async () => {
  const b = document.getElementById('next-step');
  if (!b) return { skipped: true };
  b.click();
  await new Promise((r) => setTimeout(r, 300));
  const out = document.getElementById('next-step-text');
  const msg = document.getElementById('next-step-msg');
  return { copied: /복사했어요/.test(msg.textContent), fallback: !out.hidden && out.value === b.dataset.copy, msg: msg.textContent };
})()`;

function parseArgs(argv) {
  const o = { file: null, json: null, shots: null, name: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--json') o.json = resolve(argv[(i += 1)] ?? '');
    else if (a === '--shots') o.shots = resolve(argv[(i += 1)] ?? '');
    else if (a === '--name') o.name = argv[(i += 1)];
    else if (a === '-h' || a === '--help') { console.log(USAGE); process.exit(0); }
    else if (!o.file) o.file = resolve(a);
    else { console.error(USAGE); process.exit(2); }
  }
  if (!o.file) { console.error(USAGE); process.exit(2); }
  return o;
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (!existsSync(o.file)) { console.error(`파일이 없어요: ${o.file}`); process.exit(2); }
  const rows = [];
  const add = (level, rule, detail) => { rows.push(level); console.log(`${level.padEnd(4)}  ${rule}  ${detail}`); };

  const chrome = findChrome();
  if (!chrome) {
    add('SKIP', 'chrome', 'Chrome을 못 찾아 열어 보지 않았어요. CHROME_BIN에 실행 파일 경로를 주면 돌아요.');
    console.log('요약: SKIP (Chrome 없음)');
    process.exit(0);
  }

  const jsonPath = o.json ?? join(dirname(o.file), 'visual.json');
  let visual = null;
  if (existsSync(jsonPath)) visual = JSON.parse(readFileSync(jsonPath, 'utf8'));
  else add('WARN', 'scenes', `visual.json이 없어 장면 목록과 맞대 보지 않아요: ${jsonPath}`);
  const scenes = visual && Array.isArray(visual.scenes) ? visual.scenes : null;
  const name = o.name || (visual && visual.slug) || basename(o.file, extname(o.file));
  if (o.shots) mkdirSync(o.shots, { recursive: true });

  const url = pathToFileURL(o.file).href;
  const runs = [];
  for (const width of WIDTHS) for (const mode of ['light', 'dark']) runs.push({ width, mode });
  runs.push({ width: 1280, mode: 'reduced' });

  const browser = await launch({ chrome });
  try {
    for (const run of runs) {
      const tag = `[${run.width} ${run.mode}]`;
      const page = await browser.open(url, { width: run.width, dark: run.mode === 'dark', reduced: run.mode === 'reduced' });
      try {
        const p = await page.evaluate(PROBE);
        if (page.blocked.length) add('FAIL', 'network', `${tag} 바깥 요청을 막았어요: ${[...new Set(page.blocked)].slice(0, 5).join(', ')}`);
        if (page.errors.length) add('FAIL', 'console', `${tag} ${page.errors.slice(0, 5).join(' | ')}`);
        else add('PASS', 'console', `${tag} 콘솔 오류 0`);
        if (p.overflow > 0) add('FAIL', 'overflow', `${tag} 가로로 ${p.overflow}px 넘쳐요${p.wide.length ? `: ${p.wide.join(', ')}` : ''}`);
        else add('PASS', 'overflow', `${tag} 가로 넘침 0`);

        const frameBad = [];
        if (!p.booted) frameBad.push('Viz.boot 안 됨');
        if (!p.badge || !/형식 [①②③④⑤]/.test(p.badge)) frameBad.push('배지');
        if (!p.reason) frameBad.push('고른 이유');
        if (!p.title) frameBad.push('제목');
        if (p.core !== 3) frameBad.push(`핵심 ${p.core}줄`);
        if (!p.sources) frameBad.push('출처');
        if (!p.next) frameBad.push('다음 단계 단추');
        if (frameBad.length) add('FAIL', 'frame', `${tag} 틀이 덜 그려졌어요: ${frameBad.join(', ')}`);

        const dup = p.ids.filter((id, i) => p.ids.indexOf(id) !== i);
        const sceneBad = [];
        if (dup.length) sceneBad.push(`겹친 id ${[...new Set(dup)].join(', ')}`);
        if (scenes) {
          const known = new Set(scenes.map((s) => s.id));
          const stray = p.ids.filter((id) => !known.has(id));
          const missing = scenes.filter((s) => !s.branch && !p.ids.includes(s.id)).map((s) => s.id);
          if (stray.length) sceneBad.push(`visual.json에 없는 id ${stray.join(', ')}`);
          if (missing.length) sceneBad.push(`페이지에 없는 id ${missing.join(', ')}`);
        }
        if (sceneBad.length) add('FAIL', 'scenes', `${tag} ${sceneBad.join(' / ')}`);
        else if (run.width === 1280 && run.mode === 'light') add('PASS', 'scenes', `${tag} 장면 id ${p.ids.length}개가 visual.json과 맞아요`);

        if (run.width === 1280 && run.mode !== 'dark') {
          if (p.checkErr) add('FAIL', 'vizcheck', `${tag} __vizCheck가 오류를 냈어요: ${p.checkErr}`);
          else if (!p.checks) add('FAIL', 'vizcheck', `${tag} window.__vizCheck가 없어요(frame/common.js가 안 돌았어요)`);
          else {
            const bad = p.checks.filter((r) => r.ok !== true);
            for (const r of bad) add('FAIL', 'vizcheck', `${tag} ${r.name}: 기대 ${JSON.stringify(r.want)}, 페이지 ${JSON.stringify(r.got)}`);
            if (!bad.length) add('PASS', 'vizcheck', `${tag} 숫자 확인 ${p.checks.length}행 모두 맞아요`);
          }
        }
        if (run.mode === 'reduced') {
          if (p.running > 0) add('FAIL', 'reduced-motion', `${tag} 움직임 줄이기인데 도는 애니메이션이 ${p.running}개예요`);
          else add('PASS', 'reduced-motion', `${tag} 도는 애니메이션 0`);
        }
        if (run.width === 1280 && run.mode === 'light') {
          const before = await page.evaluate('document.body.innerHTML');
          await new Promise((r) => setTimeout(r, AUTOPLAY_WAIT_MS));
          const after = await page.evaluate('document.body.innerHTML');
          if (before !== after) add('WARN', 'autoplay', `${tag} 아무것도 안 눌렀는데 ${AUTOPLAY_WAIT_MS}ms 사이에 화면이 바뀌어요(자동 재생?)`);
          else add('PASS', 'autoplay', `${tag} 누르기 전에는 그대로예요`);
          const t = await page.evaluate(TERM_PROBE, { awaitPromise: true });
          if (t.skipped) add('WARN', 'term-tip', `${tag} 용어가 없어 말풍선을 못 봤어요`);
          else if (!t.shown || !t.hidden) add('FAIL', 'term-tip', `${tag} 용어 말풍선: 포커스로 ${t.shown ? '뜸' : '안 뜸'}, Esc로 ${t.hidden ? '닫힘' : '안 닫힘'}`);
          else add('PASS', 'term-tip', `${tag} 포커스로 뜨고 Esc로 닫혀요`);
        }
        if (o.shots) {
          const png = await page.screenshot();
          writeFileSync(join(o.shots, `${name}-${run.width}-${run.mode}.png`), png);
        }
        if (run.width === 1280 && run.mode === 'light') {
          const c = await page.evaluate(COPY_PROBE, { awaitPromise: true });
          if (c.skipped) add('FAIL', 'next-step', `${tag} 복사 단추가 없어요`);
          else if (c.copied || c.fallback) add('PASS', 'next-step', `${tag} ${c.copied ? '복사했어요' : '복사가 막혀 글을 선택해 두었어요'}`);
          else add('FAIL', 'next-step', `${tag} 눌러도 복사도 대체 표시도 없어요: ${c.msg}`);
        }
      } finally {
        await page.close();
      }
    }

    for (const s of (scenes || []).filter((x) => x.branch)) {
      const tag = `[1280 light #${s.id}]`;
      const page = await browser.open(`${url}#${s.id}`, { width: 1280 });
      try {
        const found = await page.evaluate(`!!document.getElementById(${JSON.stringify(s.id)})`);
        if (page.errors.length) add('FAIL', 'console', `${tag} ${page.errors.slice(0, 3).join(' | ')}`);
        add(found ? 'PASS' : 'FAIL', 'branch-hash', `${tag} 갈림길 "${s.branch}" 장면이 해시로 ${found ? '열려요' : '안 열려요'}`);
      } finally {
        await page.close();
      }
    }
  } finally {
    browser.close();
  }

  const n = { PASS: 0, WARN: 0, FAIL: 0 };
  for (const l of rows) if (l in n) n[l] += 1;
  console.log(`요약: PASS ${n.PASS}, WARN ${n.WARN}, FAIL ${n.FAIL}${o.shots ? ` · 캡처 ${o.shots}` : ''}`);
  process.exit(n.FAIL ? 1 : 0);
}

main().catch((e) => {
  console.error(`오류: ${e.message}`);
  process.exit(1);
});
