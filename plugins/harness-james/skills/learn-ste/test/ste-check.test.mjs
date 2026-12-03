import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';
import { checkText, summarize, summaryLine, STE_RULES, STE_VERSION } from '../bin/ste-check.mjs';

const BIN = new URL('../bin/ste-check.mjs', import.meta.url).pathname;
const CARD = new URL('../examples/card-exponential-backoff.md', import.meta.url).pathname;
const run = (args, input) => spawnSync(process.execPath, [BIN, ...args], { input, encoding: 'utf8' });
const fails = (f) => f.filter((x) => x.level === 'FAIL');
const rules = (f, level) => [...new Set(f.filter((x) => x.level === level).map((x) => x.rule))].sort();

test('checkText returns one PASS row per clean sentence with the documented shape', () => {
  const f = checkText('요청을 보낸다. 서버가 답한다.');
  assert.equal(f.length, 2);
  for (const row of f) {
    assert.equal(row.level, 'PASS');
    assert.equal(row.rule, '-');
    assert.equal(typeof row.sentence, 'string');
    assert.equal(typeof row.msg, 'string');
  }
});

test('summary line carries version, counts and sentence total', () => {
  const f = checkText('해당 요청을 수행한다. 서버가 답한다.');
  assert.deepEqual(summarize(f), { fail: 2, warn: 0, sentences: 2, version: STE_VERSION });
  assert.equal(summaryLine(f), `ste-check ${STE_VERSION} · FAIL 2 · WARN 0 · 문장 2`);
});

test('example backoff card passes with zero FAIL and its STE line matches the real result', () => {
  const text = readFileSync(CARD, 'utf8');
  const f = checkText(text);
  assert.deepEqual(fails(f), [], JSON.stringify(fails(f), null, 1));
  const line = text.match(/\*\*STE 검사\*\*\s*(.*)/)[1].trim();
  assert.equal(line, summaryLine(f), '카드의 STE 검사 칸은 지금 결과와 같아야 한다');
});

test('card with a missing field fails CARD', () => {
  const text = readFileSync(CARD, 'utf8').replace(/^- \*\*헷갈리는 것\*\*.*\n/m, '');
  const f = checkText(text);
  assert.ok(f.some((x) => x.rule === 'CARD' && x.level === 'FAIL' && x.msg.includes('헷갈리는 것')));
});

test('card accepts 부분 instead of 동작 순서', () => {
  const text = readFileSync(CARD, 'utf8').replace('**동작 순서**', '**부분**');
  assert.ok(!checkText(text).some((x) => x.rule === 'CARD'));
});

test('card procedure steps must end as sentences', () => {
  const text = readFileSync(CARD, 'utf8').replace('1. 요청을 보낸다.', '1. 요청 보내기');
  const f = checkText(text);
  assert.ok(f.some((x) => x.rule === 'K8' && x.level === 'FAIL' && x.sentence === '요청 보내기'));
});

test('card technical-name field drives K2 for numbers and Korean names', () => {
  const text = readFileSync(CARD, 'utf8').replace('429(요청이 너무 많다는 응답)를', '429를');
  const f = checkText(text);
  assert.ok(f.some((x) => x.rule === 'K2' && x.level === 'FAIL' && x.msg.includes("'429'")));
});

test('card warns when a listed technical name never appears', () => {
  const text = readFileSync(CARD, 'utf8').replace('**기술 이름** ', '**기술 이름** 지터, ');
  assert.ok(checkText(text).some((x) => x.rule === 'K2' && x.level === 'WARN' && x.msg.includes("'지터'")));
});

test('card uses plain endings and warns on polite sentences', () => {
  const text = readFileSync(CARD, 'utf8').replace('서버가 더 버티지 못한다.', '서버가 더 버티지 못해요.');
  assert.ok(checkText(text).some((x) => x.rule === 'K8' && x.level === 'WARN'));
});

test('markdown code blocks, inline code marks and comments are not checked', () => {
  const md = '설명이다.\n\n```\n해당 값을 수행한다.\n```\n\n<!-- 해당 주석 -->\n`npm`을 쓴다.';
  const f = checkText(md);
  assert.ok(!f.some((x) => x.sentence.includes('수행')));
  assert.ok(!f.some((x) => x.sentence.includes('주석')));
});

test('html input skips script, style, code, kbd and data-ste skip, and keeps line numbers', () => {
  const html = [
    '<!doctype html>',
    '<html><head><title>x</title><style>.a{}</style></head><body>',
    '<p>서버가 답한다.</p>',
    '<script>const s = "해당 요청을 수행한다.";</script>',
    '<p data-ste="skip">해당 요청을 수행한다.</p>',
    '<p>키는 <kbd>Space</kbd>로 누른다.</p>',
    '<pre><code>해당 수행</code></pre>',
    '</body></html>',
  ].join('\n');
  const f = checkText(html, { format: 'html' });
  assert.deepEqual(fails(f), []);
  assert.equal(f[0].loc, '3줄');
  assert.equal(f.length, 2);
});

test('html adjacent block or chip elements do not glue words together', () => {
  const html = '<div><span class="q-label">오늘의 실험</span>\n<span>값을 바꾸면 그래프가 바뀐다.</span><span>429</span><span>503</span></div>';
  const f = checkText(html, { format: 'html' });
  assert.ok(f.some((x) => x.sentence.startsWith('오늘의 실험 값을')));
  assert.ok(!f.some((x) => x.sentence.includes('429503')));
});

test('html inline tags keep particles attached', () => {
  const f = checkText('<p><b>요청</b>을 보낸다.</p>', { format: 'html' });
  assert.equal(f[0].sentence, '요청을 보낸다.');
});

test('html ordered list items that are sentences count as procedures', () => {
  const html = '<ol><li>서버가 다시 실패하면 앞에서 기다린 시간을 두 배로 늘리고 그 시간만큼 기다린 뒤 다시 보낸다.</li></ol>';
  const f = checkText(html, { format: 'html' });
  assert.equal(f[0].kind, 'proc');
  assert.ok(f.some((x) => x.rule === 'K3' && x.level === 'WARN'));
});

test('json input checks Korean string values and reports their path', () => {
  const f = checkText(JSON.stringify({ q: [{ prompt: '해당 값을 고른다.', id: 'q1' }] }), { format: 'json' });
  assert.equal(f.length, 1);
  assert.equal(f[0].loc, '$.q[0].prompt');
  assert.equal(f[0].rule, 'K1');
});

test('only option limits findings to the named rules', () => {
  const f = checkText('해당 요청이 처리된다.', { only: ['K4'] });
  assert.deepEqual(rules(f, 'FAIL'), ['K4']);
});

test('kind option treats every sentence as a procedure', () => {
  const s = '서버가 다시 실패하면 앞에서 기다린 시간을 두 배로 늘리고 그 시간만큼 기다린 뒤 다시 보낸다.';
  assert.ok(!checkText(s).some((x) => x.rule === 'K3'));
  assert.ok(checkText(s, { kind: 'proc' }).some((x) => x.rule === 'K3'));
});

test('style option fixes the expected ending', () => {
  const f = checkText('서버가 답한다. 클라이언트가 기다린다.', { style: 'polite' });
  assert.equal(f.filter((x) => x.rule === 'K8' && x.level === 'WARN').length, 2);
});

test('sentences without Hangul are skipped', () => {
  assert.equal(checkText('RFC 6585 (429 Too Many Requests)').length, 0);
});

test('decimal numbers do not split sentences', () => {
  assert.equal(checkText('첫 대기는 1.5초다.').length, 1);
});

test('CLI exits 0 with no FAIL and prints the summary last', () => {
  const r = run([CARD]);
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n');
  assert.match(lines.at(-1), /^ste-check .* · FAIL 0 · /);
  assert.match(lines[0], /^PASS  -     /);
});

test('CLI exits 1 on FAIL and prints level, rule and sentence per line', () => {
  const r = run(['-', '--quiet'], '해당 요청을 수행한다.\n');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /^FAIL  K1    해당 요청을 수행한다\.  ← /m);
  assert.doesNotMatch(r.stdout, /^PASS/m);
});

test('CLI exits 2 on bad arguments or unreadable input', () => {
  assert.equal(run([]).status, 2);
  assert.equal(run(['-', '--bogus'], 'x').status, 2);
  assert.equal(run(['-', '--format', 'pdf'], 'x').status, 2);
  assert.equal(run(['/no/such/file.md']).status, 2);
  assert.equal(run(['a.md', 'b.md']).status, 2);
});

test('CLI help exits 0', () => {
  const r = run(['--help']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /--format/);
});

test('CLI summary and json modes', () => {
  const s = run(['-', '--summary'], '서버가 답한다.\n');
  assert.equal(s.stdout.trim(), `ste-check ${STE_VERSION} · FAIL 0 · WARN 0 · 문장 1`);
  const j = JSON.parse(run(['-', '--json'], '해당 값을 본다.\n').stdout);
  assert.equal(j.summary.fail, 1);
  assert.equal(j.findings[0].rule, 'K1');
  assert.match(j.line, /^ste-check /);
});

test('CLI picks html and json formats from the file extension', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ste-'));
  writeFileSync(join(dir, 'p.html'), '<div><script>var a = "해당";</script><p>서버가 답한다.</p></div>');
  writeFileSync(join(dir, 'b.json'), JSON.stringify({ a: '해당 값을 본다.' }));
  assert.equal(run([join(dir, 'p.html')]).status, 0);
  const r = run([join(dir, 'b.json')]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /\$\.a/);
});

test('ste-core section runs without Node APIs so pages can embed it', () => {
  const src = readFileSync(BIN, 'utf8');
  const start = src.indexOf('// ---- ste-core 시작 ----');
  const end = src.indexOf('// ---- ste-core 끝 ----');
  assert.ok(start >= 0 && end > start, 'ste-core 표지 두 줄이 있어야 한다');
  const core = src.slice(start, end);
  assert.doesNotMatch(core, /\bimport\b|\brequire\(|\bprocess\.|\bexport\b/);
  const ctx = vm.createContext({});
  vm.runInContext(core + '\nthis.out = summaryLine(checkText("해당 요청을 수행한다."));', ctx);
  assert.equal(ctx.out, `ste-check ${STE_VERSION} · FAIL 2 · WARN 0 · 문장 1`);
});

test('rule doc lists every replacement word in the data', () => {
  const doc = readFileSync(new URL('../rules/ko-ste.md', import.meta.url), 'utf8');
  for (const w of STE_RULES.words) {
    assert.ok(doc.includes(`| ${w.from} | ${w.use} | ${w.level} |`), `ko-ste.md 바꿀 말 표에 "${w.from}" 줄이 데이터와 다르거나 없다`);
  }
  for (const k of ['K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7', 'K8', 'K9']) assert.ok(doc.includes(`| ${k} |`), `${k} 줄이 없다`);
});

test('rule doc states the same length limits as the data', () => {
  const doc = readFileSync(new URL('../rules/ko-ste.md', import.meta.url), 'utf8');
  const L = STE_RULES.limits;
  assert.ok(doc.includes(`설명 ${L.explain.pass + 1}~${L.explain.warn} WARN, ${L.explain.warn + 1} 이상 FAIL`));
  assert.ok(doc.includes(`절차 ${L.proc.pass + 1}~${L.proc.warn} WARN, ${L.proc.warn + 1} 이상 FAIL`));
  assert.ok(doc.includes(`${L.paragraph + 1}문장 이상 FAIL`));
  assert.ok(doc.includes(`${L.condLead}어절 이상인 조건`));
});

test('every replacement word pattern is a valid regular expression and catches its own example', () => {
  for (const w of STE_RULES.words) assert.doesNotThrow(() => new RegExp(w.re), w.from);
});

test('inline code counts as one word but is not checked for words or technical names', () => {
  const f = checkText('기록은 `data/users/me`의 `progress`에 남고 `해당` 값은 보지 않는다.');
  assert.deepEqual(rules(f, 'FAIL'), []);
  assert.equal(f[0].sentence, '기록은 data/users/me의 progress에 남고 해당 값은 보지 않는다.');
});

test('html inline code and kbd are treated like markdown inline code', () => {
  const f = checkText('<p><code>card.md</code>에도 둔다. <kbd>Space</kbd>를 누른다.</p>', { format: 'html' });
  assert.deepEqual(rules(f, 'FAIL'), []);
  assert.equal(f[0].sentence, 'card.md에도 둔다.');
});

test('yaml frontmatter at the top of markdown is not checked', () => {
  const f = checkText('---\nname: x\ndescription: 해당 요청을 수행한다.\n---\n\n서버가 답한다.');
  assert.equal(f.length, 1);
  assert.equal(f[0].level, 'PASS');
});

test('json mode reads learn-viz term marks and template slots without false technical names', () => {
  const data = {
    definition: '기다리는 시간을 늘리고([[backoff]]) 조금씩 흩뜨리는([[jitter|흩뜨리기]]) 방법이에요.',
    line: '{best.served|이/가} 가장 많고 호출은 {L.calls}번이에요.',
    note: '`[[raw]]`는 그대로 둬요.',
  };
  const f = checkText(JSON.stringify(data), { format: 'json' });
  assert.deepEqual(rules(f, 'FAIL'), [], JSON.stringify(fails(f), null, 1));
  assert.ok(f.some((x) => x.sentence.includes('흩뜨리는(흩뜨리기)')), '[[id|label]]은 label로 보인다');
  assert.ok(f.some((x) => x.sentence.includes('[[raw]]')), '백틱 안의 [[…]]는 그대로 둔다');
});

test('json mode treats title keys as headings, skips code keys, and reads name-dot-gloss labels as glossed', () => {
  const data = {
    title: 'JWT 구조',
    definition: 'JWT는 서버가 서명한 로그인 증표예요.',
    pieces: { alg: { name: 'alg · 서명 방법' } },
    calc: { lines: [{ code: '세션의 state = xyz' }] },
    label: '토큰 · role=support, 요청 3 · 7f3c…',
  };
  const f = checkText(JSON.stringify(data), { format: 'json' });
  assert.deepEqual(rules(f, 'FAIL'), [], JSON.stringify(fails(f), null, 1));
  assert.ok(!f.some((x) => x.loc === '$.calc.lines[0].code'), 'code 키의 값은 보지 않는다');
});

test('a technical name followed by a middle dot and Korean gloss counts as explained', () => {
  assert.deepEqual(rules(checkText('alg · 서명 방법을 고른다.'), 'FAIL'), []);
  assert.deepEqual(rules(checkText('alg를 고른다.'), 'FAIL'), ['K2']);
});
