// Decision IDs (D14 …) in this skill's code, tests and guides link to references/decisions.md.
// Every ID used must have a row there, so the rule behind it can be found inside the skill folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SKIP = new Set(['examples', 'references', 'node_modules']);
const files = (d) => readdirSync(d).flatMap((n) => {
  if (SKIP.has(n)) return [];
  const p = join(d, n);
  return statSync(p).isDirectory() ? files(p) : /\.(md|mjs|js|json|html|css)$/.test(n) ? [p] : [];
});
const ID = /(?<![A-Za-z0-9#_.-])D(\d{1,2})\b/g;

test('every decision ID used in the skill has a row in references/decisions.md', () => {
  const table = readFileSync(join(ROOT, 'references', 'decisions.md'), 'utf8');
  const rows = new Set([...table.matchAll(/^\| (D\d+) \|/gm)].map((m) => m[1]));
  const missing = [];
  const outside = [];
  for (const f of files(ROOT)) {
    const text = readFileSync(f, 'utf8');
    for (const m of text.matchAll(ID)) if (!rows.has(`D${m[1]}`)) missing.push(`${relative(ROOT, f)}: D${m[1]}`);
    if (/설계 \d|docs\/design\//.test(text)) outside.push(relative(ROOT, f));
  }
  assert.deepEqual(missing, [], 'decision ID with no row in references/decisions.md');
  assert.deepEqual(outside, [], 'points at a design document outside the skill folder');
});
