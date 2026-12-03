import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkText } from '../bin/ste-check.mjs';

const { examples } = JSON.parse(readFileSync(new URL('../rules/examples.json', import.meta.url), 'utf8'));
const RANK = { PASS: 0, WARN: 1, FAIL: 2 };

function worstByRule(findings) {
  const out = {};
  for (const f of findings) {
    if (f.level === 'PASS') continue;
    if (!out[f.rule] || RANK[f.level] > RANK[out[f.rule]]) out[f.rule] = f.level;
  }
  return out;
}

test('example ids are unique', () => {
  const ids = examples.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
});

for (const ex of examples) {
  test(`example ${ex.id}`, () => {
    const findings = checkText(ex.text, ex.opts || {});
    const worst = worstByRule(findings);
    if (ex.clean) {
      assert.deepEqual(worst, {}, `깨끗해야 하는 예문인데 걸렸다: ${JSON.stringify(findings.filter((f) => f.level !== 'PASS'), null, 1)}`);
    }
    for (const [rule, level] of Object.entries(ex.expect || {})) {
      assert.equal(worst[rule] || 'PASS', level, `${rule} 판정이 다르다: ${JSON.stringify(findings.filter((f) => f.rule === rule))}`);
    }
  });
  if (ex.fix) {
    test(`example ${ex.id} fix has no FAIL for the expected rules`, () => {
      const worst = worstByRule(checkText(ex.fix, ex.opts || {}));
      for (const rule of Object.keys(ex.expect || {})) {
        assert.notEqual(worst[rule], 'FAIL', `고친 문장 "${ex.fix}"가 아직 ${rule} FAIL이다`);
      }
    });
  }
}
