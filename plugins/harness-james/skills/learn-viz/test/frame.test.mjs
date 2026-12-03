import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadViz } from '../lib/frame.mjs';

const viz = loadViz();
const terms = { retry: { name: '재시도', def: '다시 보내는 일' }, '429': { name: '429', def: '너무 많음' } };

test('md escapes html and renders bold, code and term references', () => {
  const out = viz.md('<b>x</b> **굵게** `a<b` [[retry]] [[429|사백이십구]]', { terms });
  assert.equal(out,
    '&lt;b&gt;x&lt;/b&gt; <strong>굵게</strong> <code>a&lt;b</code> <span class="term" data-term="retry" tabindex="0">재시도</span> <span class="term" data-term="429" tabindex="0">사백이십구</span>');
});

test('md keeps escaped markup characters literal and closes an open bold', () => {
  assert.equal(viz.md('\\*\\* \\[\\[retry]] **열림', { terms }), '** [[retry]] <strong>열림</strong>');
});

test('md shows unknown or disabled terms as plain text', () => {
  assert.equal(viz.md('[[nope]] [[retry]]', { terms, noTerms: true }), 'nope 재시도');
  assert.equal(viz.md('[[nope|보임]]', { terms }), '보임');
});

test('md does not treat term syntax inside code as a reference', () => {
  assert.deepEqual([...viz.termRefs('`[[a]]` [[b]] \\[[c]] [[d|라벨]]')], ['b', 'd']);
});

test('frameHtml renders badge, reason, recap and default quiz command', () => {
  const { top, bottom } = viz.frameHtml({
    format: 'lab', title: '개념', reason: { kind: 'requested', text: '요청하신 실험실형이에요.' }, definition: 'd', learn: ['a', 'b', 'c'], terms,
    recap: { core: ['1', '2', '3'], myths: [{ claim: 'c', fix: 'f' }], simplified: ['s'] }, sources: [{ label: 'L', url: 'https://e.org/"x' }],
  });
  assert.match(top, /<b>형식 ②<\/b> 실험실형/);
  assert.match(top, /id="viz-reason" data-kind="requested">요청하신 실험실형이에요\.<\/span>/);
  assert.match(bottom, /data-copy="\/harness-james:learn-ste quiz 개념"/);
  assert.match(bottom, /href="https:\/\/e\.org\/&quot;x"/);
  assert.match(bottom, /<ul id="viz-sources" data-ste="skip">/);
});
