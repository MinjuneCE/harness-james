#!/usr/bin/env node
// quiz-page-check: drives a built quiz page in headless Chrome (pass criteria, guide/quiz.md section 4).
// - console errors 0 and no horizontal overflow at 390/1280 x light/dark
// - solves the page to the end with keyboard events only, with no `claude` runtime (sample null, db null)
// - same run with a fake runtime: db rows land in data/users/<id>/{progress,answers}, sample grades short answers
// - wrong-answer path: re-explain, twin, walkthrough after two misses, the stuck point returns in the final check
// - #review (on request only, no dates): asks restudied points not yet confirmed; a right answer confirms;
//   an old progress/1 record with review dates is read and its dates are ignored
// Usage: node quiz-page-check.mjs <quiz.html> [--shots <dir>] [--deep]   (exit 0 = all pass)
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export async function launch() {
  const profile = mkdtempSync(join(tmpdir(), 'ls-quiz-'));
  const proc = spawn(CHROME, ['--headless', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-sync',
    '--host-resolver-rules=MAP * ~NOTFOUND', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'],
  { stdio: ['ignore', 'ignore', 'ignore'], detached: true });
  let ws = null;
  const portFile = join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 200 && !ws; i++) {
    if (existsSync(portFile)) { const [port, path] = readFileSync(portFile, 'utf8').trim().split('\n'); if (port && path) ws = `ws://127.0.0.1:${port}${path}`; }
    if (!ws) await sleep(100);
  }
  if (!ws) throw new Error('Chrome did not start');
  const sock = new WebSocket(ws);
  await new Promise((res, rej) => { sock.onopen = res; sock.onerror = rej; });
  let id = 0; const waiting = new Map(); const listeners = new Set();
  sock.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.rej(new Error(`${w.method}: ${m.error.message}`)) : w.res(m.result); }
    else if (m.method) for (const fn of listeners) fn(m);
  };
  const send = (method, params = {}, sessionId) => { const i = ++id; sock.send(JSON.stringify({ id: i, method, params, sessionId })); return new Promise((res, rej) => waiting.set(i, { res, rej, method })); };
  const close = () => { try { sock.close(); } catch {} try { process.kill(-proc.pid, 'SIGKILL'); } catch {} rmSync(profile, { recursive: true, force: true }); };
  return { send, listeners, close };
}

export async function openPage(b, url, { width = 1280, height = 900, dark = false, reduced = false, initScript = null } = {}) {
  const { targetId } = await b.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId: s } = await b.send('Target.attachToTarget', { targetId, flatten: true });
  const errors = [];
  const onMsg = (m) => {
    if (m.sessionId !== s) return;
    if (m.method === 'Runtime.exceptionThrown') errors.push(`exception: ${m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text}`);
    if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'assert')) errors.push(`console.${m.params.type}: ${m.params.args.map((a) => a.value ?? a.description).join(' ')}`);
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(`log: ${m.params.entry.text} ${m.params.entry.url || ''}`);
  };
  b.listeners.add(onMsg);
  await b.send('Page.enable', {}, s); await b.send('Runtime.enable', {}, s); await b.send('Log.enable', {}, s);
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: 'try { localStorage.clear(); } catch (_) {}' + (initScript ? '\n' + initScript : '') }, s);
  await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, s);
  await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }, { name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' }] }, s);
  let loaded; const p = new Promise((r) => { loaded = (m) => m.sessionId === s && m.method === 'Page.loadEventFired' && r(); b.listeners.add(loaded); });
  await b.send('Page.navigate', { url }, s);
  await Promise.race([p, sleep(10000)]); b.listeners.delete(loaded);
  await sleep(300);
  const ev = async (expression) => {
    const r = await b.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, s);
    if (r.exceptionDetails) throw new Error(`eval: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}\n  in: ${expression.slice(0, 160)}`);
    return r.result.value;
  };
  const KEYS = { Enter: ['Enter', 13], ' ': ['Space', 32], Tab: ['Tab', 9], ArrowDown: ['ArrowDown', 40], ArrowUp: ['ArrowUp', 38] };
  const key = async (k, mods = 0) => {
    const [code, kc] = KEYS[k];
    await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: kc, modifiers: mods, text: k === 'Enter' ? '\r' : k === ' ' ? ' ' : undefined }, s);
    await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: kc, modifiers: mods }, s);
    await sleep(30);
  };
  const type = async (text) => { await b.send('Input.insertText', { text }, s); await sleep(20); };
  const shot = async (file) => {
    const h = await ev('Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)');
    await b.send('Emulation.setDeviceMetricsOverride', { width, height: Math.min(16000, Math.max(height, h)), deviceScaleFactor: 1, mobile: false }, s);
    await sleep(250);
    const { data } = await b.send('Page.captureScreenshot', { format: 'png' }, s);
    writeFileSync(file, Buffer.from(data, 'base64'));
    await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, s);
  };
  const close = async () => { b.listeners.delete(onMsg); await b.send('Target.closeTarget', { targetId }).catch(() => {}); };
  return { ev, key, type, shot, close, errors };
}

// Fake claude runtime: memory db (data/users/<id>/...), user id, sample that grades by keyword.
export const FAKE_RUNTIME = `(() => {
  const store = (window.__fakeDb = {});
  const snap = (path) => ({ id: path.split('/').pop(), exists: path in store, data: () => (path in store ? JSON.parse(JSON.stringify(store[path])) : undefined), metadata: { fromCache: false, hasPendingWrites: false } });
  const docRef = (path) => ({ id: path.split('/').pop(), path,
    get: async () => { if (window.__fakeGetDelay) await new Promise((r) => setTimeout(r, window.__fakeGetDelay)); return snap(path); },
    set: async (d) => { if (!path.startsWith('data/users/u_test/')) throw { code: 'invalid_argument', message: 'outside own subtree' }; store[path] = JSON.parse(JSON.stringify(d)); },
    update: async (d) => { if (!(path in store)) throw { code: 'invalid_argument' }; Object.assign(store[path], d); },
    delete: async () => { delete store[path]; } });
  const db = Object.freeze({ doc: docRef, collection: (c) => ({ path: c, doc: (id) => docRef(c + '/' + id) }) });
  const user = Object.freeze({ id: async () => 'u_test', isOwner: async () => true, canEdit: async () => true, can: async () => true });
  window.__sampleCalls = [];
  const sample = async (input) => ({ text: '', truncated: false });
  sample.json = async (input) => {
    window.__sampleCalls.push(String(input).slice(0, 120));
    if (/짧은 서술 답을 채점/.test(input)) return { correct: /안 된다|안된다/.test(input.split('학습자 답:')[1] || ''), missing: [], wrong: [], feedback: '판단과 까닭이 들어 있다.' };
    if (/자기 말로 설명/.test(input)) return { accuracy: 'partial', missing: ['정한 횟수에서 멈춘다.'], wrong: [], rewrite: '지수 백오프는 다시 보낼 때마다 더 오래 기다린다.' };
    if (/쌍둥이 문제를 만든다/.test(input)) return { prompt: '새 쌍둥이 문제다. 맞는 것을 고른다.', options: ['틀린 보기다.', '맞는 보기다.'], answer: 1, why: '새 쌍둥이의 이유다.' };
    if (/다른 길/.test(input)) return { text: 'Claude가 쓴 새 설명이다.' };
    throw { code: 'invalid_json', message: 'unknown prompt' };
  };
  const ns = { db, user, sample };
  window.claude = Object.freeze({ use: async (name) => ns[name] || null });
})();`;

// ---- page drivers (keyboard events; JS only reads state and moves focus like Tab would) ----
async function answer(p, { wrong = false, text = null } = {}) {
  const info = await p.ev(`(() => { const c = window.__quiz.state.cur; if (!c || !c.q) return null; return { type: c.q.type, answer: c.q.answer, n: (c.q.options || []).length, phase: c.phase, pid: c.pid }; })()`);
  if (!info) throw new Error('no current question');
  if (info.type === 'ox' || info.type === 'choice' || info.type === 'find-wrong') {
    let idx = info.type === 'ox' ? (info.answer ? 0 : 1) : info.answer;
    if (wrong) idx = (idx + 1) % (info.type === 'ox' ? 2 : info.n);
    await p.ev(`document.querySelectorAll('#qcard .opts input')[${idx}].focus()`);
    await p.key(' ');
    await p.key('Enter');
  } else if (info.type === 'order') {
    const target = wrong ? null : info.answer;
    if (target) {
      for (let pos = 0; pos < target.length; pos++) {
        for (let guard = 0; guard < 10; guard++) {
          const now = await p.ev('window.__quiz.state.cur.orderNow.slice()');
          if (now[pos] === target[pos]) break;
          const from = now.indexOf(target[pos]);
          await p.ev(`document.querySelectorAll('#qcard .order li')[${from}].querySelectorAll('button')[0].focus()`);
          await p.key('Enter');
        }
      }
    }
    await p.ev(`document.querySelector('#qcard button[type=submit]').focus()`);
    await p.key('Enter');
  } else if (info.type === 'number') {
    await p.ev(`document.querySelector('#qcard .numin input').focus()`);
    await p.type(String(wrong ? info.answer + 1 : info.answer));
    await p.key('Enter');
  } else if (info.type === 'short') {
    await p.ev(`document.querySelector('#qcard textarea').focus()`);
    await p.type(text || (wrong ? '그냥 다시 보내도 된다. 문제없다.' : String(info.answer)));
    await p.ev(`document.querySelector('#qcard button[type=submit]').focus()`);
    await p.key('Enter');
    await sleep(80);
    const self = await p.ev(`!!document.querySelector('#qcard .fb .btn-row button')&&window.__quiz.state.cur.phase==='self'`);
    if (self) {
      await p.ev(`document.querySelectorAll('#qcard .fb .btn-row button')[${wrong ? 1 : 0}].focus()`);
      await p.key('Enter');
    }
  }
  await sleep(60);
  return info;
}
const pressFocused = async (p) => { await p.key('Enter'); await sleep(60); };
async function pressButton(p, selector, label) {
  const ok = await p.ev(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(selector)})].find((x) => x.textContent.includes(${JSON.stringify(label)}) && !x.disabled); if (!b) return false; b.focus(); return true; })()`);
  if (!ok) throw new Error(`button not found: ${label}`);
  await pressFocused(p);
}
const stage = (p) => p.ev('window.__quiz.state.prog.resume.stage');

async function solveAll(p, { mistakes = {}, limit = 200 } = {}) {
  const trace = [];
  for (let i = 0; i < limit; i++) {
    const st = await stage(p);
    if (st === 'done') return trace;
    if (st === 'deep') { await pressButton(p, '#stage button', '결과 보기'); continue; }
    const hasQ = await p.ev(`!!(window.__quiz.state.cur && window.__quiz.state.cur.q && window.__quiz.state.cur.phase === 'ask' && document.querySelector('#qcard form'))`);
    if (!hasQ) {
      const next = await p.ev(`(() => { const b = [...document.querySelectorAll('#stage button')].find((x) => /다음으로|결과 보기|깊이 학습으로/.test(x.textContent)); if (!b) return false; b.focus(); return true; })()`);
      if (!next) { await sleep(150); continue; }
      await pressFocused(p); continue;
    }
    const pid = await p.ev('window.__quiz.state.cur.pid');
    const left = mistakes[pid] || 0;
    const info = await answer(p, { wrong: left > 0 });
    trace.push({ stage: st, pid, type: info.type, wrong: left > 0 });
    if (left > 0) {
      mistakes[pid] = left - 1;
      const fb = await p.ev(`(() => ({ walk: !!document.querySelector('#qcard .walk'), reex: !!document.querySelector('#qcard .reex'), focus: document.activeElement && document.activeElement.className }))()`);
      trace[trace.length - 1].fb = fb;
      await pressButton(p, '#qcard .fb button', '쌍둥이 문제로 다시 풀기');
    } else {
      await pressButton(p, '#qcard .fb button', '다음');
    }
  }
  throw new Error('did not reach the end');
}

async function overflow(p) { return p.ev('Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)'); }

export async function runChecks(file, { shotsDir = null, deep = false } = {}) {
  const url = pathToFileURL(resolve(file)).href;
  const results = [];
  const ok = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail });
  const b = await launch();
  try {
    for (const width of [390, 1280]) for (const dark of [false, true]) {
      const p = await openPage(b, url, { width, dark });
      ok(`load ${width} ${dark ? 'dark' : 'light'}: console errors 0`, p.errors.length === 0, p.errors.join(' | '));
      ok(`load ${width} ${dark ? 'dark' : 'light'}: overflow 0`, (await overflow(p)) === 0, `${await overflow(p)}px`);
      if (shotsDir) { mkdirSync(shotsDir, { recursive: true }); await p.shot(join(shotsDir, `quiz-${width}-${dark ? 'dark' : 'light'}.png`)); }
      await p.close();
    }

    {
      const p = await openPage(b, url, { width: 390 });
      const noClaude = await p.ev('typeof window.claude === "undefined" && window.__quiz.store.kind');
      ok('no runtime: store falls back to local', noClaude === 'local', String(noClaude));
      const trace = await solveAll(p);
      const c = await p.ev('window.__quiz.logic.counts(window.__quiz.state.prog, window.__quiz.bank)');
      ok('no runtime: keyboard-only run reaches the end', (await stage(p)) === 'done' && c.learned === c.total, `${c.learned}/${c.total}, ${trace.length} answers`);
      ok('no runtime: overflow 0 at 390 after the run', (await overflow(p)) === 0);
      ok('no runtime: console errors 0 during the run', p.errors.length === 0, p.errors.join(' | '));
      if (shotsDir) await p.shot(join(shotsDir, 'quiz-390-done.png'));
      await p.close();
    }

    {
      const p = await openPage(b, url, { width: 1280, initScript: FAKE_RUNTIME });
      await sleep(300);
      ok('fake runtime: store uses db', (await p.ev('window.__quiz.store.kind')) === 'db');
      const pts = await p.ev('window.__quiz.logic.allPoints(window.__quiz.bank).map((x) => x.id)');
      const first = pts[0];
      const mistakes = { [first]: 2, [pts[pts.length - 1]]: 1 };
      const trace = await solveAll(p, { mistakes });
      const firstWrong = trace.filter((t) => t.pid === first && t.wrong);
      ok('wrong once: re-explain shown before the twin', firstWrong[0] && firstWrong[0].fb.reex && !firstWrong[0].fb.walk, JSON.stringify(firstWrong[0]));
      ok('wrong twice: walkthrough shown', firstWrong[1] && firstWrong[1].fb.walk, JSON.stringify(firstWrong[1]));
      ok('feedback takes focus after an answer', firstWrong[0] && /fb/.test(firstWrong[0].fb.focus || ''), firstWrong[0] && firstWrong[0].fb.focus);
      ok('stuck point returns in the final check', trace.some((t) => t.stage === 'final' && t.pid === first), trace.filter((t) => t.stage === 'final').map((t) => t.pid).join(','));
      const db = await p.ev('window.__quiz.store.chain.then(() => JSON.parse(JSON.stringify(window.__fakeDb)))');
      const prog = db['data/users/u_test/progress'];
      const ans = db['data/users/u_test/answers'];
      ok('db: progress document written in form learn-ste.progress/2', prog && prog.schema === 'learn-ste.progress/2' && prog.points && prog.points[first], prog && Object.keys(prog).join(','));
      ok('db: answers document keeps the log', ans && ans.schema === 'learn-ste.answers/1' && ans.items.length === trace.length + (deep ? 0 : 0), ans && `${ans.items.length} vs ${trace.length}`);
      const pf = prog && prog.points[first];
      const noDates = (v) => v && !('reviewStep' in v) && !('nextReview' in v);
      ok('db: restudied point is a review point with no date', pf && pf.stuck === true && pf.restudies >= 2 && pf.reviewedAt === null && noDates(pf), JSON.stringify(pf));
      const clean = prog && Object.entries(prog.points).filter(([id]) => !(id in mistakes)).every(([, v]) => v.status === 'learned' && v.restudies === 0 && v.reviewedAt === null && noDates(v));
      ok('db: points learned first time are not review points', clean);
      ok('db: progress reaches done', prog && prog.resume.stage === 'done' && !!prog.doneAt);
      const shortGraded = await p.ev(`window.__sampleCalls.some((c) => /짧은 서술 답을 채점/.test(c))`);
      const hasShort = await p.ev(`window.__quiz.bank.questions.some((q) => q.type === 'short')`);
      ok('sample: short answer graded by Claude', !hasShort || shortGraded);
      ok('fake runtime: console errors 0', p.errors.length === 0, p.errors.join(' | '));

      const DATE_WORDS = /복습일|일 뒤|오늘 복습|미리 풀기|다음 복습|1일|3일|7일/;
      await p.ev(`location.hash = 'review'`); await sleep(200);
      const same = await p.ev(`({ pid: window.__quiz.state.cur && window.__quiz.state.cur.pid, text: document.querySelector('main').textContent + document.getElementById('stage-note').textContent })`);
      ok('#review: asks a restudied point right away (no date to wait for)', same.pid in mistakes, String(same.pid));
      ok('#review: no date or schedule words', !DATE_WORDS.test(same.text), (same.text.match(DATE_WORDS) || [''])[0]);
      await p.close();

      const seedScript = FAKE_RUNTIME + `\n;Object.assign(window.__fakeDb, ${JSON.stringify(db)});`;
      const r = await openPage(b, url + '#review', { width: 390, initScript: seedScript });
      await sleep(300);
      const asked = await r.ev('window.__quiz.state.cur && window.__quiz.state.cur.pid');
      const view = await r.ev('window.__quiz.state.view');
      ok('#review: opens in review mode and asks a review point', view === 'review' && asked in mistakes, `${view} ${asked}`);
      await answer(r);
      const fbText = await r.ev(`document.querySelector('#qcard .fb') && document.querySelector('#qcard .fb').textContent`);
      await pressButton(r, '#qcard .fb button', '다음');
      const step = await r.ev(`window.__quiz.state.prog.points[${JSON.stringify(asked)}]`);
      const left = await r.ev('window.__quiz.logic.reviewPoints(window.__quiz.state.prog)');
      ok('#review: right answer confirms the point and takes it out of review', !!step.reviewedAt && !left.includes(asked) && /복습에서 확인했어요/.test(fbText || ''), JSON.stringify({ step, left }));
      for (let guard = 0; guard < 20; guard++) {
        const cur = await r.ev('window.__quiz.state.cur && window.__quiz.state.cur.phase');
        if (cur !== 'ask') break;
        await answer(r); await pressButton(r, '#qcard .fb button', '다음');
      }
      const end = await r.ev(`({ text: document.querySelector('main').textContent, left: window.__quiz.logic.reviewPoints(window.__quiz.state.prog).length, again: [...document.querySelectorAll('main button')].some((x) => /전체 다시 풀기/.test(x.textContent)) })`);
      ok('#review: after all review points: none left, no date words, "전체 다시 풀기" offered', end.left === 0 && !DATE_WORDS.test(end.text) && end.again && /복습할 점이 없어요/.test(end.text), JSON.stringify({ left: end.left, again: end.again, date: (end.text.match(DATE_WORDS) || [''])[0] }));
      const table = await r.ev(`[...document.querySelectorAll('.rtable th')].map((x) => x.textContent).join(',') + '|' + [...document.querySelectorAll('.rtable td')].map((x) => x.textContent).join(',')`);
      ok('result table: 복습 column shows 확인함 / 없음', /,복습\|/.test(table) && /확인함/.test(table) && /없음/.test(table) && !/다음 복습/.test(table), table.slice(0, 120));
      ok('#review: overflow 0 at 390', (await overflow(r)) === 0);
      ok('#review: console errors 0', r.errors.length === 0, r.errors.join(' | '));
      if (shotsDir) await r.shot(join(shotsDir, 'quiz-390-review.png'));
      await r.close();

      // Old record (progress/1) with review dates far away: dates are ignored, restudied learned points are asked.
      const old = JSON.parse(JSON.stringify(db));
      const op = old['data/users/u_test/progress'];
      op.schema = 'learn-ste.progress/1';
      for (const v of Object.values(op.points)) { delete v.reviewedAt; v.reviewStep = v.restudies > 0 ? 1 : 0; v.nextReview = v.restudies > 0 ? '2099-01-01T00:00:00.000Z' : null; }
      const o = await openPage(b, url + '#review', { width: 390, initScript: FAKE_RUNTIME + `\n;Object.assign(window.__fakeDb, ${JSON.stringify(old)});` });
      await sleep(300);
      const oq = await o.ev(`({ pid: window.__quiz.state.cur && window.__quiz.state.cur.pid, total: window.__quiz.state.review && window.__quiz.state.review.total, text: document.querySelector('main').textContent })`);
      ok('old progress/1: review dates ignored, restudied points asked', oq.pid in mistakes && oq.total === Object.keys(mistakes).length && !DATE_WORDS.test(oq.text), JSON.stringify({ pid: oq.pid, total: oq.total }));
      await answer(o); await pressButton(o, '#qcard .fb button', '다음');
      const ow = await o.ev(`window.__quiz.store.chain.then(() => JSON.parse(JSON.stringify(window.__fakeDb['data/users/u_test/progress'])))`);
      ok('old progress/1: next write is progress/2 without the old date fields', ow.schema === 'learn-ste.progress/2' && Object.values(ow.points).every(noDates), ow.schema);
      ok('old progress/1: console errors 0', o.errors.length === 0, o.errors.join(' | '));
      await o.close();

      // Slow db: an answer given before the saved record arrives must not be taken, and must not overwrite the record.
      const saved = JSON.parse(JSON.stringify(db));
      const slowScript = FAKE_RUNTIME + `\n;window.__fakeGetDelay = 1500; Object.assign(window.__fakeDb, ${JSON.stringify(saved)});`;
      const sl = await openPage(b, url, { width: 390, initScript: slowScript });
      await sleep(200);
      const early = await sl.ev(`({ loading: window.__quiz.store.loading, q: !!(window.__quiz.state.cur && window.__quiz.state.cur.q) })`);
      if (early.q) await answer(sl);
      const held = await sl.ev(`({ phase: window.__quiz.state.cur && window.__quiz.state.cur.phase, note: document.getElementById('store-note').textContent })`);
      ok('slow db: an answer before the record loads is not taken', early.loading && early.q && held.phase === 'ask' && /불러오는 중/.test(held.note), JSON.stringify({ early, held }));
      await sleep(1700);
      const after = await sl.ev(`({ stage: window.__quiz.state.prog.resume.stage, kind: window.__quiz.store.kind, db: JSON.stringify(window.__fakeDb['data/users/u_test/progress']) })`);
      ok('slow db: the saved record is loaded and left as it was', after.kind === 'db' && after.stage === 'done' && after.db === JSON.stringify(saved['data/users/u_test/progress']), JSON.stringify({ stage: after.stage, kind: after.kind, same: after.db === JSON.stringify(saved['data/users/u_test/progress']) }));
      await sl.close();
    }

    if (deep) {
      const html = readFileSync(resolve(file), 'utf8');
      const deepHtml = html.replace(/("mode":)"quiz"/, '$1"deep"');
      const tmp = join(mkdtempSync(join(tmpdir(), 'ls-quiz-deep-')), 'quiz-deep.html');
      writeFileSync(tmp, deepHtml);
      const p = await openPage(b, pathToFileURL(tmp).href, { width: 390, initScript: FAKE_RUNTIME });
      await sleep(300);
      await p.ev(`window.__quiz.state.prog.resume.stage = 'deep'; window.__quiz.render()`);
      const has = await p.ev(`({ ta: !!document.querySelector('#stage textarea'), bnd: document.querySelectorAll('#stage .cards .panel').length, ste: !!(window.LearnSte && window.LearnSte.checkText) })`);
      ok('deep: explain box, boundary cards, in-page ste-check', has.ta && has.bnd >= 2 && has.ste, JSON.stringify(has));
      await p.ev(`document.querySelector('#stage textarea').focus()`);
      await p.type('지수 백오프는 요청이 수행되어지고 있다. 기다리는 시간을 두 배씩 늘린다.');
      await pressButton(p, '#stage button', '점검받기');
      await sleep(150);
      const res = await p.ev(`({ fail: document.querySelectorAll('#stage .ste-list .lv.FAIL').length, rewrite: document.querySelector('#stage').textContent.includes('고쳐 쓴 본보기') })`);
      ok('deep: own-words check shows ste-check FAIL and Claude rewrite', res.fail > 0 && res.rewrite, JSON.stringify(res));
      const d = await p.ev('window.__quiz.store.chain.then(() => window.__fakeDb["data/users/u_test/deep"])');
      ok('deep: db deep document written', d && d.schema === 'learn-ste.deep/1' && d.explains.length === 1 && d.explains[0].accuracy === 'partial', JSON.stringify(d));
      await pressButton(p, '#stage .cards button', '쓰지 않는다');
      ok('deep: overflow 0 at 390', (await overflow(p)) === 0);
      ok('deep: console errors 0', p.errors.length === 0, p.errors.join(' | '));
      if (shotsDir) await p.shot(join(shotsDir, 'quiz-390-deep.png'));
      await p.close();
    }
  } finally { b.close(); }
  return results;
}

async function main(argv) {
  const args = argv.slice(2);
  if (!args.length || args.includes('-h') || args.includes('--help') || args[0].startsWith('--')) {
    console.log('쓰는 법: node quiz-page-check.mjs <quiz.html> [--shots <dir>] [--deep]\n헤드리스 Chrome으로 페이지를 끝까지 풀어 본다. 종료 코드: 0 모두 PASS · 1 FAIL 있음 · 2 인자 오류');
    return 2;
  }
  if (!existsSync(resolve(args[0]))) { console.error(`파일이 없다: ${args[0]}`); return 2; }
  const i = args.indexOf('--shots');
  const results = await runChecks(args[0], { shotsDir: i >= 0 ? resolve(args[i + 1]) : null, deep: args.includes('--deep') });
  for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.pass || !r.detail ? '' : `  — ${r.detail}`}`);
  const f = results.filter((r) => !r.pass).length;
  console.log(`quiz-page-check · ${results.length - f}/${results.length} PASS`);
  return f ? 1 : 0;
}

if (process.argv[1] && process.argv[1].endsWith('quiz-page-check.mjs')) main(process.argv).then((c) => { process.exitCode = c; }, (e) => { console.error(e); process.exitCode = 2; });
