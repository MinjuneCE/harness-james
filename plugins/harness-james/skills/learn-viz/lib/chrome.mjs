import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DEFAULT_CHROME = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];
const LOCAL_PROTOCOLS = ['file:', 'data:', 'blob:', 'about:'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function isLocalUrl(raw) {
  try {
    return LOCAL_PROTOCOLS.includes(new URL(raw).protocol);
  } catch {
    return false;
  }
}

export function findChrome(env = process.env) {
  if (env.CHROME_BIN) return existsSync(env.CHROME_BIN) ? env.CHROME_BIN : null;
  return DEFAULT_CHROME.find((p) => existsSync(p)) ?? null;
}

export async function launch({ chrome, timeoutMs = 20_000 }) {
  const profile = mkdtempSync(join(tmpdir(), 'learn-viz-run-'));
  const proc = spawn(
    chrome,
    [
      '--headless', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-sync',
      '--metrics-recording-only', '--host-resolver-rules=MAP * ~NOTFOUND', '--remote-debugging-port=0',
      `--user-data-dir=${profile}`, '--allow-file-access-from-files', 'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'], detached: true },
  );
  let stderr = '';
  proc.stderr.on('data', (d) => { stderr += d; });
  const kill = () => {
    try { process.kill(-proc.pid, 'SIGKILL'); } catch { try { proc.kill('SIGKILL'); } catch {} }
    try { rmSync(profile, { recursive: true, force: true }); } catch {}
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
    kill();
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
    } else if (msg.method) for (const fn of listeners) fn(msg);
  };
  const send = (method, params = {}, sessionId) => {
    const id = ++nextId;
    ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((res, rej) => waiting.set(id, { res, rej, method }));
  };

  async function open(url, { width, height = 900, dark = false, reduced = false, settleMs = 400, loadTimeoutMs = 15_000 }) {
    if (!isLocalUrl(url)) throw new Error(`file://만 열어요: ${url}`);
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId: s } = await send('Target.attachToTarget', { targetId, flatten: true });
    const blocked = [];
    const errors = [];
    const onEvent = (msg) => {
      if (msg.sessionId !== s) return;
      if (msg.method === 'Fetch.requestPaused') {
        const { requestId, request } = msg.params;
        if (isLocalUrl(request.url)) send('Fetch.continueRequest', { requestId }, s).catch(() => {});
        else {
          blocked.push(request.url);
          send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }, s).catch(() => {});
        }
      } else if (msg.method === 'Runtime.consoleAPICalled' && (msg.params.type === 'error' || msg.params.type === 'assert')) {
        errors.push(`console.${msg.params.type}: ${msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        errors.push(`예외: ${d.exception?.description ?? d.text} (${d.lineNumber + 1}행)`);
      } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
        errors.push(`log: ${msg.params.entry.text}${msg.params.entry.url ? ` ${msg.params.entry.url}` : ''}`);
      }
    };
    listeners.add(onEvent);
    await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] }, s);
    await send('Page.enable', {}, s);
    await send('Runtime.enable', {}, s);
    await send('Log.enable', {}, s);
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, s);
    await send('Emulation.setEmulatedMedia', {
      features: [
        { name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' },
        { name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference' },
      ],
    }, s);
    let onLoad;
    const loaded = new Promise((res) => {
      onLoad = (msg) => msg.sessionId === s && msg.method === 'Page.loadEventFired' && res(true);
      listeners.add(onLoad);
    });
    const nav = await send('Page.navigate', { url }, s);
    if (nav.errorText) throw new Error(`열지 못했어요(${nav.errorText}): ${url}`);
    const ok = await Promise.race([loaded, sleep(loadTimeoutMs).then(() => false)]);
    listeners.delete(onLoad);
    if (!ok) errors.push(`load 이벤트가 ${loadTimeoutMs}ms 안에 오지 않았어요`);

    const evaluate = async (expression, { awaitPromise = false } = {}) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise }, s);
      if (r.exceptionDetails) throw new Error(`페이지 안 스크립트 오류: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
      return r.result.value;
    };
    await evaluate('document.fonts ? document.fonts.ready.then(() => true) : true', { awaitPromise: true });
    await sleep(settleMs);

    async function screenshot() {
      const full = await evaluate('Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)');
      const h = Math.min(Math.max(height, Math.ceil(full)), 16000);
      await send('Emulation.setDeviceMetricsOverride', { width, height: h, deviceScaleFactor: 1, mobile: false }, s);
      await sleep(200);
      const { data } = await send('Page.captureScreenshot', { format: 'png' }, s);
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, s);
      return Buffer.from(data, 'base64');
    }
    async function close() {
      listeners.delete(onEvent);
      await send('Target.closeTarget', { targetId }).catch(() => {});
    }
    return { evaluate, screenshot, close, blocked, errors };
  }

  return {
    open,
    close: () => {
      try { ws.close(); } catch {}
      kill();
    },
  };
}
