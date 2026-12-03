import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyAllow, contrastRatio, counts, judge } from '../lib/rules.mjs';

const empty = (over = {}) => ({ vw: 1024, docScrollWidth: 1024, scrollers: [], peerRows: [], tables: [], graphicOverlaps: [], textOverlaps: [], contrast: [], ...over });
const item = (id, rect, over = {}) => ({ id, sel: `div.card#${id}`, text: '', rect, controlTop: null, headingTop: null, fill: null, ...over });
const row = (items, content = { left: 0, right: 1000, w: 1000 }) => ({ parent: { id: 'p', sel: 'div.grid', display: 'grid', alignItems: 'normal', content }, items });
const rules = (raw) => judge(raw).map((f) => f.rule);

test('a clean page has no findings', () => {
  assert.deepEqual(judge(empty()), []);
});

test('document wider than the window is a page overflow failure naming the escaping element once', () => {
  const culprit = { id: '1', sel: 'th > button > span.visually-hidden', text: '순서 바꾸기', right: 992, position: 'absolute' };
  const [f] = judge(empty({ vw: 760, docScrollWidth: 992, pageOverflow: [culprit, { ...culprit, id: '2' }] }));
  assert.equal(f.rule, 'page-overflow');
  assert.equal(f.level, 'FAIL');
  assert.equal(f.detail.culprits.length, 1, 'same selector is reported once');
  assert.match(f.message, /232px 넘침/);
});

test('a scroller that overflows by a few pixels fails while a wide intended scroller only warns', () => {
  const scroller = (sw, cw) => ({ id: 's', sel: 'div.box', text: '', overflowX: 'auto', textOverflow: 'clip', textLeaf: false, sw, cw, rect: {} });
  assert.deepEqual(rules(empty({ scrollers: [scroller(980, 976)] })), ['scroll-small']);
  assert.deepEqual(rules(empty({ scrollers: [scroller(980, 712)] })), ['scroll']);
  assert.equal(judge(empty({ scrollers: [scroller(980, 712)] }))[0].level, 'WARN');
});

test('hidden overflow cuts content and ellipsis on a text leaf is a text clip warning', () => {
  const cut = { id: 'c', sel: 'div', text: '', overflowX: 'hidden', textOverflow: 'clip', textLeaf: false, sw: 500, cw: 400, rect: {} };
  const clip = { ...cut, textLeaf: true, text: 'A long label', textOverflow: 'ellipsis' };
  assert.deepEqual(rules(empty({ scrollers: [cut, clip] })), ['cut', 'text-clip']);
});

test('side by side boxes with different heights fail, equal heights pass', () => {
  const bad = row([item('a', { x: 0, y: 10, w: 490, h: 206 }), item('b', { x: 510, y: 10, w: 490, h: 222 })]);
  const good = row([item('a', { x: 0, y: 10, w: 490, h: 222 }), item('b', { x: 510, y: 10, w: 490, h: 222 })]);
  assert.deepEqual(rules(empty({ peerRows: [bad] })), ['row-height']);
  assert.deepEqual(rules(empty({ peerRows: [good] })), []);
});

test('boxes whose first control sits at different heights warn as misaligned', () => {
  const r = row([item('a', { x: 0, y: 0, w: 490, h: 86 }, { controlTop: 31 }), item('b', { x: 510, y: 0, w: 490, h: 86 }, { controlTop: 15 })]);
  const [f] = judge(empty({ peerRows: [r] }));
  assert.equal(f.rule, 'row-align');
  assert.match(f.message, /\+31px .* \+15px/);
});

test('a row of boxes covering less than 85 percent of its line warns', () => {
  const r = row([item('a', { x: 0, y: 0, w: 357, h: 86 }), item('b', { x: 369, y: 0, w: 524, h: 86 })], { left: 0, right: 1360, w: 1360 });
  assert.deepEqual(rules(empty({ peerRows: [r] })), ['row-fill']);
});

test('a control box stretched far beyond its content warns as empty but a card with a heading does not', () => {
  const stretched = item('a', { x: 0, y: 0, w: 490, h: 120 }, { controlTop: 15, fill: { used: 28, room: 100 } });
  const card = item('b', { x: 510, y: 0, w: 490, h: 120 }, { headingTop: 16, controlTop: 15, fill: { used: 28, room: 100 } });
  assert.deepEqual(rules(empty({ peerRows: [row([stretched, card])]})), ['row-empty']);
});

test('a table narrower than its container fails and one that fills it passes', () => {
  const table = (w) => ({ id: 't', sel: 'table.rg', w, parent: { id: 'p', sel: 'div', content: { left: 0, right: 1920, w: 1920 }, overflowX: 'auto' } });
  assert.deepEqual(rules(empty({ tables: [table(1044)] })), ['table-fill']);
  assert.deepEqual(rules(empty({ tables: [table(1920)] })), []);
});

test('graphics and text overlapping each other fail', () => {
  const g = { graphic: { id: 'g', sel: 'svg.spark', rect: {} }, text: { id: 'v', sel: 'span.v', text: '12.3%' }, area: 1106 };
  const t = { a: { id: 'a', sel: 'span', text: 'x' }, b: { id: 'b', sel: 'span', text: 'y' }, w: 10, h: 12 };
  assert.deepEqual(rules(empty({ graphicOverlaps: [g], textOverlaps: [t] })), ['graphic-overlap', 'text-overlap']);
});

test('contrast follows WCAG thresholds of 4.5 for normal and 3 for large text', () => {
  assert.equal(contrastRatio('#000000', '#ffffff').toFixed(1), '21.0');
  const combo = (fg, large) => ({ fg, bg: '#ffffff', large, size: large ? 24 : 14, weight: 400, count: 1, sample: { id: 'x', sel: 'p', text: 't' } });
  assert.deepEqual(rules(empty({ contrast: [combo('#767676', false)] })), [], '#767676 on white is 4.54:1');
  assert.deepEqual(rules(empty({ contrast: [combo('#808080', false)] })), ['contrast'], '#808080 on white is 3.95:1');
  assert.deepEqual(rules(empty({ contrast: [combo('#808080', true)] })), [], 'large text only needs 3:1');
});

test('allowed findings are kept but not counted as failures', () => {
  const scroller = { id: 's', sel: 'section.comments div.tb-scroll', text: '', overflowX: 'auto', textOverflow: 'clip', textLeaf: false, sw: 980, cw: 976, rect: {} };
  const findings = judge(empty({ scrollers: [scroller] }));
  const allowed = applyAllow(findings, [{ rule: 'scroll-small', match: 'comments', widths: [1024], why: '사용자가 그대로 두기로 함' }], 1024);
  assert.equal(allowed[0].level, 'ALLOW');
  assert.deepEqual(counts(allowed), { FAIL: 0, WARN: 0, ALLOW: 1 });
  assert.equal(applyAllow(findings, [{ rule: 'scroll-small', widths: [760] }], 1024)[0].level, 'FAIL', 'other widths stay failures');
});
