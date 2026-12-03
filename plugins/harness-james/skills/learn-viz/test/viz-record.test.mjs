import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { kstNow, parseArgs, recordIndex, run } from '../bin/viz-record.mjs';

const URL = 'https://claude.ai/artifact/AbC123';
const visual = { schema: 'learn-visual/1', slug: 'jwt-structure', title: 'JWT 구조', format: 'anatomy', url: null, published: null, scenes: [{ id: 'scene-1', title: '헤더' }] };

test('kstNow formats a +09:00 ISO time', () => {
  assert.equal(kstNow(new Date('2026-12-01T07:00:00Z')), '2026-12-01T16:00:00+09:00');
});

test('parseArgs rejects a non-artifact url', () => {
  assert.throws(() => parseArgs(['dir', '--url', 'https://example.com/x']), /artifact/);
});

test('recordIndex adds a new concept with created and updated', () => {
  const out = recordIndex(null, visual, { url: URL, published: '2026-12-01T16:00:00+09:00' });
  assert.equal(out.schema, 'learn-index/1');
  assert.deepEqual(out.concepts[0], { slug: 'jwt-structure', title: 'JWT 구조', created: '2026-12-01', updated: '2026-12-01', visual: { url: URL, format: 'anatomy', published: '2026-12-01T16:00:00+09:00' } });
});

test('recordIndex changes only visual and updated on an existing concept', () => {
  const before = { schema: 'learn-index/1', extra: 1, concepts: [{ slug: 'jwt-structure', title: '옛 제목', created: '2026-11-30', updated: '2026-11-30', quiz: { url: 'q', mode: 'quiz' }, other: true }] };
  const out = recordIndex(before, visual, { url: URL, published: '2026-12-01T16:00:00+09:00' });
  const c = out.concepts[0];
  assert.equal(out.extra, 1, 'unknown top-level fields stay');
  assert.equal(c.title, '옛 제목', 'title is not ours to change');
  assert.equal(c.created, '2026-11-30');
  assert.equal(c.updated, '2026-12-01');
  assert.deepEqual(c.quiz, { url: 'q', mode: 'quiz' }, 'quiz field stays');
  assert.equal(c.other, true);
  assert.equal(c.visual.url, URL);
});

test('recordIndex keeps a card-only concept card field and adds visual', () => {
  const card = { path: 'jwt-structure/card.md', written: '2026-12-01T17:30:00+09:00' };
  const before = { schema: 'learn-index/1', concepts: [{ slug: 'jwt-structure', title: 'JWT 구조', created: '2026-12-01', updated: '2026-12-01', card }] };
  const out = recordIndex(before, visual, { url: URL, published: '2026-12-02T09:00:00+09:00' });
  const c = out.concepts[0];
  assert.deepEqual(c.card, card, 'card field (D14) stays as written by learn-ste');
  assert.equal(c.visual.url, URL);
  assert.equal(c.updated, '2026-12-02');
  assert.equal(c.created, '2026-12-01');
  assert.equal(out.schema, 'learn-index/1');
});

test('run writes visual.json url and the index file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'viz-record-'));
  writeFileSync(join(dir, 'visual.json'), JSON.stringify(visual));
  const index = join(dir, 'index.json');
  run([dir, '--url', URL, '--published', '2026-12-01T16:00:00+09:00', '--index', index]);
  const v = JSON.parse(readFileSync(join(dir, 'visual.json'), 'utf8'));
  assert.equal(v.url, URL);
  assert.equal(v.published, '2026-12-01T16:00:00+09:00');
  assert.deepEqual(v.scenes, visual.scenes, 'scenes stay');
  const ix = JSON.parse(readFileSync(index, 'utf8'));
  assert.equal(ix.concepts.length, 1);
});

test('run refuses a folder without visual.json', () => {
  const dir = mkdtempSync(join(tmpdir(), 'viz-record-'));
  assert.throws(() => run([dir, '--url', URL, '--index', join(dir, 'i.json')]), /visual\.json/);
});
