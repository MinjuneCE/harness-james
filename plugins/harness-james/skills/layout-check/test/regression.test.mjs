import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { judge } from '../lib/rules.mjs';

const dir = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'regress');
const load = (name) => JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8')).pages;
const hits = (pages, { view, width, rule, match }) =>
  pages
    .filter((p) => p.label === view && p.width === width)
    .flatMap((p) => judge(p.raw))
    .filter((f) => f.rule === rule && (!match || f.message.includes(match)));

// 회귀 자료(test/fixtures/regress)의 글·선택자·주소·이름표는 합성이에요.
const ANALYSIS = 'dashboard-tab-analysis';
const ITEMS = 'dashboard';
const LAYOUT_CASES = [
  { name: 'status and trend cards differ in height (206 vs 222)', view: ANALYSIS, width: 1440, rule: 'row-height', match: 'section.trend.card' },
  { name: 'group table stops at 1044px in a 1920px card', view: ANALYSIS, width: 2000, rule: 'table-fill', match: 'table.tb.gp' },
  { name: 'group table overflows its card by a few pixels at 760', view: ANALYSIS, width: 760, rule: 'scroll-small', match: 'section.groups.card' },
  { name: 'sparkline crosses the big number at 760', view: ANALYSIS, width: 760, rule: 'graphic-overlap', match: 'svg.sparkline' },
  { name: 'item table overflows its card by 4px at 1024', view: ITEMS, width: 1024, rule: 'scroll-small', match: 'items__box' },
];

for (const c of LAYOUT_CASES) {
  test(`before the layout fixes: ${c.name} is caught`, () => {
    assert.ok(hits(load('before'), c).length > 0, `${c.rule} expected at ${c.width}`);
  });
  test(`after the layout fixes: ${c.name} passes`, () => {
    assert.deepEqual(hits(load('after'), c).map((f) => f.message), []);
  });
}

const FBAR = 'dashboard-compare';
const FBAR_CASES = [
  { name: 'period boxes start their first row at different heights', view: FBAR, width: 1440, rule: 'row-align', match: 'div.period' },
  { name: 'period boxes leave the right part of the filter row empty', view: FBAR, width: 2000, rule: 'row-fill', match: 'div.period' },
];
for (const c of FBAR_CASES) {
  test(`filter bar draft: ${c.name} is caught`, () => {
    assert.ok(hits(load('fbar'), c).length > 0);
  });
  test(`filter bar with the test-only box fix: ${c.name} passes`, () => {
    for (const width of [760, 1024, 1440, 2000]) assert.deepEqual(hits(load('fbar-fixed'), { ...c, width }).map((f) => f.message), [], `width ${width}`);
  });
}

test('the after state has no failure beyond the known visually hidden label escape', () => {
  const left = load('after').flatMap((p) => judge(p.raw).filter((f) => f.level === 'FAIL').map((f) => `${p.label} ${p.width} ${f.rule} ${f.message}`));
  assert.ok(left.every((line) => /page-overflow .*visually-hidden/.test(line)), left.join('\n'));
});
