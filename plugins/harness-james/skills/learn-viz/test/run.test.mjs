import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { findChrome } from '../lib/chrome.mjs';
import { builtPage, node } from './helpers.mjs';

test('prints SKIP and exits 0 when Chrome is not found', () => {
  const page = builtPage();
  const r = node('viz-run.mjs', [join(page.out, 'visual.html')], { CHROME_BIN: '/nonexistent/chrome' });
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^SKIP  chrome  /m);
});

test('findChrome honours CHROME_BIN only when the file exists', () => {
  assert.equal(findChrome({ CHROME_BIN: '/nonexistent/chrome' }), null);
  assert.equal(findChrome({ CHROME_BIN: process.execPath }), process.execPath);
});

const chrome = findChrome();
test('runs the fixture page in headless Chrome at every width and theme', { skip: !chrome && 'Chrome not installed', timeout: 120_000 }, () => {
  const page = builtPage();
  const shots = join(page.dir, 'shots');
  const r = node('viz-run.mjs', [join(page.out, 'visual.html'), '--shots', shots]);
  assert.equal(r.code, 0, r.out + r.err);
  assert.match(r.out, /PASS  vizcheck  \[1280 light\] 숫자 확인 3행/);
  assert.match(r.out, /PASS  branch-hash  /);
  assert.ok(!/^FAIL/m.test(r.out));
  const files = readdirSync(shots).sort();
  assert.deepEqual(files, [
    'sample-concept-1280-dark.png', 'sample-concept-1280-light.png', 'sample-concept-1280-reduced.png',
    'sample-concept-390-dark.png', 'sample-concept-390-light.png', 'sample-concept-768-dark.png', 'sample-concept-768-light.png',
  ]);
});

test('reports failing model checks, overflow and console errors', { skip: !chrome && 'Chrome not installed', timeout: 120_000 }, () => {
  const page = builtPage();
  page.editFile('src/model.js', (s) => s.replace('want: 4', 'want: 5'));
  page.editFile('templates/replay.html', (s) => s
    .replace('.steps {', '.wide { width: 2000px; height: 1px; }\n.steps {')
    .replace('</main>', '<div class="wide"></div></main>')
    .replace('(() => {\n  const list', "console.error('boom');\n(() => {\n  const list"));
  assert.equal(page.build().code, 0);
  const r = node('viz-run.mjs', [join(page.out, 'visual.html')]);
  assert.equal(r.code, 1);
  assert.match(r.out, /FAIL  vizcheck  \[1280 light\] 2의 두 배: 기대 5, 페이지 4/);
  assert.match(r.out, /FAIL  overflow  \[390 light\] 가로로 \d+px 넘쳐요/);
  assert.match(r.out, /FAIL  console  \[390 light\] console\.error: boom/);
});
