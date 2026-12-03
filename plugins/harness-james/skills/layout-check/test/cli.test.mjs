import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findChrome } from '../lib/browser.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BIN = join(root, 'bin', 'layout-check.mjs');
const fixture = (name) => pathToFileURL(join(root, 'test', 'fixtures', name)).href;
const run = (...args) => spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8', timeout: 120_000 });
const noChrome = findChrome() ? false : 'Chrome not installed';

test('arguments that are missing, unknown or point outside localhost exit with 2 without opening a browser', () => {
  assert.equal(run().status, 2);
  assert.equal(run(fixture('good.html'), '--nope').status, 2);
  const remote = run('https://admin.example.com/store/x');
  assert.equal(remote.status, 2);
  assert.match(remote.stderr, /localhost와 file:\/\/만/);
  assert.equal(run(fixture('good.html'), '--widths', '760,abc').status, 2);
});

test('a page with layout defects exits with 1 and names every defect class in the report', { skip: noChrome }, () => {
  const out = mkdtempSync(join(tmpdir(), 'layout-check-test-'));
  const r = run(fixture('bad.html'), '--widths', '1024', '--zoom', '0', '--out', out);
  assert.equal(r.status, 1, r.stderr);
  const report = JSON.parse(readFileSync(join(out, 'report.json'), 'utf8'));
  const found = new Set(report.pages.flatMap((p) => p.findings.map((f) => f.rule)));
  for (const rule of ['page-overflow', 'scroll-small', 'scroll', 'text-clip', 'row-height', 'row-align', 'row-empty', 'row-fill', 'table-fill', 'graphic-overlap', 'contrast']) {
    assert.ok(found.has(rule), `${rule} expected, got ${[...found].join(', ')}`);
  }
  const overflow = report.pages[0].findings.find((f) => f.rule === 'page-overflow');
  assert.match(overflow.message, /span\.visually-hidden '순서 바꾸기'/, 'the escaping element is named');
  assert.ok(existsSync(join(out, 'bad-1024.png')), 'plain capture saved');
  assert.ok(existsSync(join(out, 'bad-1024-marked.png')), 'marked capture saved');
  assert.match(readFileSync(join(out, 'report.md'), 'utf8'), /판정: FAIL/);
});

test('a tidy page passes at every width including the 200 percent zoom width', { skip: noChrome }, () => {
  const out = mkdtempSync(join(tmpdir(), 'layout-check-test-'));
  const r = run(fixture('good.html'), '--widths', '760,1440', '--zoom', '1280', '--out', out, '--no-shots');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const report = JSON.parse(readFileSync(join(out, 'report.json'), 'utf8'));
  assert.deepEqual(report.pages.map((p) => p.width), [760, 1440, 640]);
  assert.deepEqual(report.pages.flatMap((p) => p.findings), []);
  assert.ok(!existsSync(join(out, 'good-760.png')), '--no-shots leaves no capture');
});

test('requests to hosts other than localhost are blocked and reported', { skip: noChrome }, () => {
  const out = mkdtempSync(join(tmpdir(), 'layout-check-test-'));
  const r = run(fixture('remote.html'), '--widths', '760', '--zoom', '0', '--out', out, '--no-shots');
  assert.equal(r.status, 0, r.stderr);
  const report = JSON.parse(readFileSync(join(out, 'report.json'), 'utf8'));
  assert.ok(report.blocked.some((u) => u.startsWith('https://example.com/')), JSON.stringify(report.blocked));
});

test('form submissions and other writes are blocked even to localhost so a local proxy cannot relay them', { skip: noChrome }, async () => {
  const { createServer } = await import('node:http');
  const methods = [];
  const page = '<!doctype html><meta charset="utf-8"><form id="f" method="post" action="/order"><button id="go">보내기</button></form><script>fetch("/api", { method: "POST", body: "x" }).catch(() => {});</script>';
  const server = createServer((req, res) => {
    methods.push(`${req.method} ${req.url}`);
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(page);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const out = mkdtempSync(join(tmpdir(), 'layout-check-test-'));
  try {
    const { spawn } = await import('node:child_process');
    const child = spawn(process.execPath, [BIN, `http://127.0.0.1:${server.address().port}/`, '--widths', '760', '--zoom', '0', '--click', '#go', '--out', out, '--no-shots']);
    const code = await new Promise((r) => child.on('exit', r));
    assert.equal(code, 0);
    assert.deepEqual(methods.filter((m) => !m.startsWith('GET')), [], 'the server never sees a write');
    const report = JSON.parse(readFileSync(join(out, 'report.json'), 'utf8'));
    assert.ok(report.blocked.some((u) => u.startsWith('POST ')), JSON.stringify(report.blocked));
  } finally {
    server.close();
  }
});
