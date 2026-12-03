import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DEFAULT_CHROME = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
const READ_METHODS = ['GET', 'HEAD', 'OPTIONS'];
const STORE_WRITE_PATHS = /^\/(cart|checkout|checkouts|account|orders)(\/|$|\?)/i;

export function isAllowedRequest(url, method) {
  if (!isLocalUrl(url) || !READ_METHODS.includes(method)) return false;
  try {
    return !STORE_WRITE_PATHS.test(new URL(url).pathname);
  } catch {
    return false;
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function isLocalUrl(raw) {
  try {
    const u = new URL(raw);
    if (['file:', 'data:', 'blob:', 'about:'].includes(u.protocol)) return true;
    return ['http:', 'https:', 'ws:', 'wss:'].includes(u.protocol) && LOCAL_HOSTS.includes(u.hostname);
  } catch {
    return false;
  }
}

export function findChrome() {
  const fromEnv = process.env.CHROME_BIN;
  if (fromEnv) return fromEnv;
  return DEFAULT_CHROME.find((p) => existsSync(p)) ?? null;
}

export async function launch({ chrome = findChrome(), timeoutMs = 20_000 } = {}) {
  if (!chrome) throw new Error('Chrome을 못 찾았어요. CHROME_BIN에 실행 파일 경로를 주세요');
  const profile = mkdtempSync(join(tmpdir(), 'layout-check-'));
  const proc = spawn(
    chrome,
    [
      '--headless',
      '--disable-gpu',
      '--hide-scrollbars',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--metrics-recording-only',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--allow-file-access-from-files',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'], detached: true },
  );
  let stderr = '';
  proc.stderr.on('data', (d) => (stderr += d));

  const close = () => {
    try {
      process.kill(-proc.pid, 'SIGKILL');
    } catch {
      try {
        proc.kill('SIGKILL');
      } catch {}
    }
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {}
  };

  let wsUrl = null;
  const portFile = join(profile, 'DevToolsActivePort');
  for (let i = 0; i < timeoutMs / 100 && !wsUrl; i += 1) {
    if (existsSync(portFile)) {
      const [port, path] = readFileSync(portFile, 'utf8').trim().split('\n');
      if (port && path) wsUrl = `ws://127.0.0.1:${port}${path}`;
    }
    if (!wsUrl) await sleep(100);
  }
  if (!wsUrl) {
    close();
    throw new Error(`Chrome이 뜨지 않았어요\n${stderr.slice(-1500)}`);
  }

  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = () => rej(new Error('Chrome DevTools에 붙지 못했어요'));
  });
  let nextId = 0;
  const waiting = new Map();
  const listeners = new Set();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && waiting.has(msg.id)) {
      const w = waiting.get(msg.id);
      waiting.delete(msg.id);
      if (msg.error) w.rej(new Error(`${w.method}: ${msg.error.message}`));
      else w.res(msg.result);
    } else if (msg.method) {
      for (const fn of listeners) fn(msg);
    }
  };
  const send = (method, params = {}, sessionId) => {
    const id = ++nextId;
    ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((res, rej) => waiting.set(id, { res, rej, method }));
  };

  async function open(url, { width, height = 900, settleMs = 500, clicks = [], readyTimeoutMs = 20_000 }) {
    if (!isLocalUrl(url)) throw new Error(`localhost와 file://만 열어요: ${url}`);
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId: s } = await send('Target.attachToTarget', { targetId, flatten: true });
    const blocked = [];
    const warnings = [];
    const onPaused = (msg) => {
      if (msg.sessionId !== s || msg.method !== 'Fetch.requestPaused') return;
      const { requestId, request } = msg.params;
      if (isAllowedRequest(request.url, request.method)) send('Fetch.continueRequest', { requestId }, s).catch(() => {});
      else {
        blocked.push(request.method === 'GET' ? request.url : `${request.method} ${request.url}`);
        send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }, s).catch(() => {});
      }
    };
    listeners.add(onPaused);
    await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] }, s);
    await send('Page.enable', {}, s);
    await send('Runtime.enable', {}, s);
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, s);
    let onLoad;
    const loaded = new Promise((res) => {
      onLoad = (msg) => msg.sessionId === s && msg.method === 'Page.loadEventFired' && res();
      listeners.add(onLoad);
    });
    const nav = await send('Page.navigate', { url }, s);
    if (nav.errorText) throw new Error(`열지 못했어요(${nav.errorText}): ${url}`);
    await Promise.race([loaded, sleep(readyTimeoutMs)]);
    listeners.delete(onLoad);

    const evaluate = async (expression, { awaitPromise = false } = {}) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise }, s);
      if (r.exceptionDetails) throw new Error(`페이지 안 스크립트 오류: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
      return r.result.value;
    };

    let ready = 'none';
    for (let i = 0; i < readyTimeoutMs / 100; i += 1) {
      ready = await evaluate('document.documentElement.dataset.preview || "none"');
      if (ready !== 'pending') break;
      await sleep(100);
    }
    if (ready === 'pending' || ready === 'timeout') warnings.push(`미리보기 준비 신호가 '${ready}'예요(찍기 전 동작이 덜 됐을 수 있음)`);
    for (const selector of clicks) {
      const ok = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`);
      if (!ok) warnings.push(`누를 대상을 못 찾았어요: ${selector}`);
      await sleep(400);
    }
    await evaluate('document.fonts ? document.fonts.ready.then(() => true) : true', { awaitPromise: true });
    await sleep(settleMs);

    async function screenshot() {
      const full = await evaluate(`(() => {
        const doc = Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0);
        let inner = 0;
        for (const el of document.querySelectorAll('*')) {
          const o = getComputedStyle(el).overflowY;
          if ((o === 'auto' || o === 'scroll') && el.scrollHeight > el.clientHeight + 1) inner = Math.max(inner, el.scrollHeight - el.clientHeight);
        }
        return Math.max(doc, innerHeight + inner);
      })()`);
      const h = Math.min(Math.max(height, Math.ceil(full)), 16000);
      await send('Emulation.setDeviceMetricsOverride', { width, height: h, deviceScaleFactor: 1, mobile: false }, s);
      await sleep(250);
      const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, s);
      return { png: Buffer.from(data, 'base64'), height: h };
    }

    async function close() {
      listeners.delete(onPaused);
      await send('Target.closeTarget', { targetId }).catch(() => {});
    }

    return { evaluate, screenshot, close, blocked, warnings, ready };
  }

  return {
    open,
    close: () => {
      try {
        ws.close();
      } catch {}
      close();
    },
  };
}
