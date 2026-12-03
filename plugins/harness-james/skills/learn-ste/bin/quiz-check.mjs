#!/usr/bin/env node
// quiz-check: checks a learn-ste question bank (quiz.json). Form: guide/quiz.md section 1.
// Output lines: "PASS|FAIL|WARN  <rule>  <message>". Exit 0 = no FAIL, 1 = FAIL, 2 = bad arguments.

export const QUIZ_SCHEMA = 'learn-ste.quiz/1';
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TYPES = ['ox', 'choice', 'order', 'find-wrong', 'number', 'short'];
const TYPES_BY_CHUNK = { c1: ['ox', 'choice'], c2: ['choice', 'order', 'find-wrong', 'number'], c3: ['choice', 'short'] };
const VIA = ['analogy', 'example', 'scene'];
const STE_RULES_NO_K2 = ['K1', 'K3', 'K4', 'K5', 'K6', 'K7', 'K8', 'K9'];

export const RULES = {
  Q1: '은행 머리(schema, slug, title, mode, definition, learn)',
  Q2: '토막 셋과 글',
  Q3: '토막마다 점 2~4개, 점 id 겹침 없음',
  Q4: '점마다 본 문제, 문제마다 있는 점',
  Q5: '문제 종류와 답의 꼴',
  Q6: '토막에 맞는 문제 종류',
  Q7: '근거 문장이 학습 글 안에 있음',
  Q8: '힌트 3칸',
  Q9: '쌍둥이 문제 1~2개',
  Q10: '다시 설명과 장면 링크',
  Q11: '맞았을 때 이유, 틀렸을 때 짚을 곳',
  Q12: 'card.md와 같은 문장',
  Q13: '글의 한국어 STE 검사(ste-check)',
  Q14: 'deep 칸',
  Q15: '페이지 제목 2~4낱말',
  Q16: '용어와 출처',
  Q17: '마무리 문제와 recap',
};

const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
const isStrArr = (a, lo = 1, hi = Infinity) => Array.isArray(a) && a.length >= lo && a.length <= hi && a.every(isStr);

export function pageTitle(bank) {
  const base = String(bank.title || '').trim();
  return `${base} ${bank.mode === 'deep' ? '깊이 학습' : '퀴즈'}`;
}

function checkAnswerShape(q, where, out) {
  const f = (msg) => out.push(['FAIL', 'Q5', `${where}: ${msg}`]);
  if (!TYPES.includes(q.type)) return f(`모르는 type '${q.type}'`);
  if (!isStr(q.prompt)) f('prompt가 없다');
  switch (q.type) {
    case 'ox':
      if (typeof q.answer !== 'boolean') f('ox의 answer는 true 또는 false다');
      if (q.options) f('ox에는 options를 두지 않는다');
      break;
    case 'choice': case 'find-wrong':
      if (!isStrArr(q.options, q.type === 'find-wrong' ? 3 : 2, 5)) f(`options는 문자열 ${q.type === 'find-wrong' ? '3' : '2'}~5개다`);
      else if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length) f('answer는 options의 번호(0부터)다');
      break;
    case 'order': {
      if (!isStrArr(q.options, 3, 6)) { f('options는 단계 3~6개다'); break; }
      const a = q.answer;
      const ok = Array.isArray(a) && a.length === q.options.length && new Set(a).size === a.length && a.every((i) => Number.isInteger(i) && i >= 0 && i < q.options.length);
      if (!ok) f('answer는 options 번호를 맞는 순서로 늘어놓은 배열이다');
      else if (a.every((v, i) => v === i)) f('options가 이미 맞는 순서다. 섞어서 적는다');
      break;
    }
    case 'number':
      if (typeof q.answer !== 'number' || !Number.isFinite(q.answer)) f('number의 answer는 숫자다');
      if (q.tolerance != null && !(typeof q.tolerance === 'number' && q.tolerance >= 0)) f('tolerance는 0 이상의 숫자다');
      if (q.options) f('number에는 options를 두지 않는다');
      break;
    case 'short':
      if (!isStr(q.answer)) f('short의 answer는 모범 답 문장이다');
      if (!isStrArr(q.rubric, 2, 4)) f('short에는 rubric(꼭 들어갈 생각 2~4개)이 있어야 한다');
      break;
  }
}

function checkMisses(q, where, out) {
  if (q.misses == null) return;
  if (typeof q.misses !== 'object' || Array.isArray(q.misses)) { out.push(['FAIL', 'Q11', `${where}: misses는 {보기 번호: 글} 꼴이다`]); return; }
  for (const [k, v] of Object.entries(q.misses)) {
    const n = Number(k);
    if (!isStr(v)) out.push(['FAIL', 'Q11', `${where}: misses.${k}가 비었다`]);
    if (Array.isArray(q.options) && (!Number.isInteger(n) || n < 0 || n >= q.options.length)) out.push(['FAIL', 'Q11', `${where}: misses.${k}는 없는 보기 번호다`]);
    if (n === q.answer) out.push(['WARN', 'Q11', `${where}: 정답 보기(${k})에 misses가 있다`]);
  }
}

// Collects every prose field the page shows, labelled for ste-check. Learning text is one unit (K2 first use).
export function proseUnits(bank) {
  const paras = [];
  for (const c of bank.chunks || []) paras.push((c.body || []).filter(isStr).join(' '));
  const units = [{ loc: 'learning text (chunks[].body, one paragraph per chunk)', text: paras.join('\n\n'), learning: true }];
  if (isStr(bank.definition)) units.push({ loc: 'definition', text: bank.definition });
  const add = (loc, v) => { if (isStr(v)) units.push({ loc, text: v }); };
  (bank.learn || []).forEach((t, i) => add(`learn[${i}]`, t));
  (bank.terms || []).forEach((t, i) => add(`terms[${i}].plain`, t && t.plain));
  for (const c of bank.chunks || []) for (const pt of c.points || []) add(`${pt.id}.label`, pt.label);
  const qs = [...(bank.questions || []), ...(bank.final || [])];
  for (const q of qs) {
    const id = q.id || '?';
    add(`${id}.scenario`, q.scenario);
    add(`${id}.prompt`, q.prompt);
    add(`${id}.why`, q.why);
    if (q.type === 'short') add(`${id}.answer`, q.answer);
    if (q.misses && typeof q.misses === 'object') for (const [k, v] of Object.entries(q.misses)) add(`${id}.misses.${k}`, v);
    if (q.reexplain) add(`${id}.reexplain.text`, q.reexplain.text);
    (q.hints || []).forEach((t, i) => add(`${id}.hints[${i}]`, t));
    (q.walkthrough || []).forEach((t, i) => add(`${id}.walkthrough[${i}]`, t));
    (q.options || []).forEach((t, i) => add(`${id}.options[${i}]`, t));
    for (const t of q.twins || []) {
      const tid = t.id || `${id}~twin`;
      add(`${tid}.scenario`, t.scenario);
      add(`${tid}.prompt`, t.prompt);
      add(`${tid}.why`, t.why);
      if (q.type === 'short') add(`${tid}.answer`, t.answer);
      if (t.misses && typeof t.misses === 'object') for (const [k, v] of Object.entries(t.misses)) add(`${tid}.misses.${k}`, v);
      (t.options || []).forEach((x, i) => add(`${tid}.options[${i}]`, x));
    }
  }
  const r = bank.recap || {};
  for (const k of ['core', 'myths', 'limits']) (r[k] || []).forEach((t, i) => add(`recap.${k}[${i}]`, t));
  const d = bank.deep;
  if (d && typeof d === 'object') {
    if (d.explain) { add('deep.explain.prompt', d.explain.prompt); add('deep.explain.model', d.explain.model); }
    (d.boundaries || []).forEach((b, i) => { add(`deep.boundaries[${i}].case`, b.case); add(`deep.boundaries[${i}].why`, b.why); });
    for (const k of ['before', 'after']) ((d.neighbors || {})[k] || []).forEach((n, i) => add(`deep.neighbors.${k}[${i}].why`, n.why));
  }
  return units;
}

export function checkBank(bank, { cardText = null, steCheck = null, visual = null } = {}) {
  const out = [];
  const fail = (rule, msg) => out.push(['FAIL', rule, msg]);
  const warn = (rule, msg) => out.push(['WARN', rule, msg]);
  if (!bank || typeof bank !== 'object') { fail('Q1', '은행이 JSON 객체가 아니다'); return out; }

  if (bank.schema !== QUIZ_SCHEMA) fail('Q1', `schema는 '${QUIZ_SCHEMA}'다 (지금: ${JSON.stringify(bank.schema)})`);
  if (!isStr(bank.slug) || !SLUG_RE.test(bank.slug) || bank.slug.length > 40) fail('Q1', 'slug는 영문 소문자·숫자·-, 40자 이하다');
  if (!isStr(bank.title)) fail('Q1', 'title이 없다');
  if (!['quiz', 'deep'].includes(bank.mode)) fail('Q1', "mode는 'quiz' 또는 'deep'이다");
  if (!isStr(bank.definition)) fail('Q1', 'definition(한 줄 정의)이 없다');
  if (!isStrArr(bank.learn, 3, 3)) fail('Q1', 'learn(알게 되는 것)은 3개다');

  const chunks = Array.isArray(bank.chunks) ? bank.chunks : [];
  if (chunks.length !== 3) fail('Q2', `chunks는 정확히 3개다 (지금 ${chunks.length})`);
  const chunkIds = ['c1', 'c2', 'c3'];
  chunks.forEach((c, i) => {
    if (c.id !== chunkIds[i]) fail('Q2', `chunks[${i}].id는 '${chunkIds[i]}'다`);
    if (!isStr(c.title)) fail('Q2', `${c.id || i}: title이 없다`);
    if (!isStrArr(c.body, 1)) fail('Q2', `${c.id || i}: body는 문장 배열이다`);
  });

  const pointChunk = new Map();
  chunks.forEach((c) => {
    const pts = Array.isArray(c.points) ? c.points : [];
    if (pts.length < 2 || pts.length > 4) fail('Q3', `${c.id}: 점은 2~4개다 (지금 ${pts.length})`);
    for (const p of pts) {
      if (!isStr(p.id) || !isStr(p.label)) { fail('Q3', `${c.id}: 점에 id와 label이 있어야 한다`); continue; }
      if (pointChunk.has(p.id)) fail('Q3', `점 id '${p.id}'가 겹친다`);
      pointChunk.set(p.id, c.id);
    }
  });

  const sentenceChunk = new Map();
  chunks.forEach((c) => (c.body || []).forEach((s) => { if (isStr(s) && !sentenceChunk.has(s.trim())) sentenceChunk.set(s.trim(), c.id); }));
  if (isStr(bank.definition) && !sentenceChunk.has(bank.definition.trim())) sentenceChunk.set(bank.definition.trim(), 'c1');

  const ids = new Set();
  const seeId = (id, where) => { if (!isStr(id)) fail('Q4', `${where}: id가 없다`); else if (ids.has(id)) fail('Q4', `문제 id '${id}'가 겹친다`); else ids.add(id); };
  const sceneIds = new Set(((visual || bank.visual || {}).scenes || []).map((s) => s.id));
  const hasVisualUrl = !!(visual || bank.visual || {}).url;

  const checkQuestion = (q, where, { inFinal = false } = {}) => {
    seeId(q.id, where);
    if (!pointChunk.has(q.point)) { fail('Q4', `${q.id}: point '${q.point}'가 토막에 없다`); }
    const chunk = pointChunk.get(q.point);
    checkAnswerShape(q, q.id, out);
    if (chunk && !inFinal && TYPES.includes(q.type) && !TYPES_BY_CHUNK[chunk].includes(q.type)) warn('Q6', `${q.id}: ${chunk}에는 ${TYPES_BY_CHUNK[chunk].join('·')}를 쓴다 (지금 ${q.type})`);
    if (!isStr(q.evidence)) fail('Q7', `${q.id}: evidence가 없다`);
    else {
      const ec = sentenceChunk.get(q.evidence.trim());
      if (!ec) fail('Q7', `${q.id}: 근거 문장이 학습 글에 없다 — "${q.evidence}"`);
      else if (chunk && !inFinal && chunkIds.indexOf(ec) > chunkIds.indexOf(chunk)) fail('Q7', `${q.id}: 근거 문장이 뒤 토막(${ec})에 있다. 문제를 풀 때는 아직 안 보인다`);
    }
    if (!isStrArr(q.hints, 3, 3)) fail('Q8', `${q.id}: hints는 정확히 3칸이다(방향 → 범위 좁히기 → 거의 답)`);
    const twins = Array.isArray(q.twins) ? q.twins : [];
    if (twins.length < 1 || twins.length > 2) (inFinal ? warn : fail)('Q9', `${q.id}: 쌍둥이 문제는 1~2개다 (지금 ${twins.length})`);
    twins.forEach((t, i) => {
      const tw = { ...t, type: q.type, rubric: t.rubric || q.rubric };
      seeId(t.id, `${q.id}.twins[${i}]`);
      if (t.type && t.type !== q.type) fail('Q9', `${t.id}: 쌍둥이는 본 문제와 같은 type이다`);
      if (t.point && t.point !== q.point) fail('Q9', `${t.id}: 쌍둥이는 같은 점을 겨눈다`);
      checkAnswerShape(tw, t.id || `${q.id}~twin`, out);
      if (!isStr(t.why)) warn('Q11', `${t.id}: why가 없다`);
      checkMisses(tw, t.id, out);
      if (isStr(t.prompt) && t.prompt.trim() === String(q.prompt).trim() && JSON.stringify(t.options) === JSON.stringify(q.options)) fail('Q9', `${t.id}: 본 문제와 겉모양이 같다`);
    });
    const r = q.reexplain;
    if (!r || !VIA.includes(r.via) || !isStr(r.text)) fail('Q10', `${q.id}: reexplain은 {via: analogy|example|scene, text}다`);
    else if (r.scene != null) {
      if (!/^scene-\d+$/.test(r.scene)) fail('Q10', `${q.id}: reexplain.scene은 'scene-N' 꼴이다`);
      else if (sceneIds.size && !sceneIds.has(r.scene)) fail('Q10', `${q.id}: 장면 '${r.scene}'가 visual.scenes에 없다`);
      else if (!hasVisualUrl) warn('Q10', `${q.id}: visual.url이 없어 장면 링크를 걸지 않는다`);
    } else if (r.via === 'scene') fail('Q10', `${q.id}: via가 scene이면 scene을 적는다`);
    if (!isStr(q.why)) fail('Q11', `${q.id}: why(맞았을 때 이유)가 없다`);
    checkMisses(q, q.id, out);
    if (q.walkthrough != null && !isStrArr(q.walkthrough, 2, 5)) fail('Q11', `${q.id}: walkthrough는 2~5단계다`);
    if (q.walkthrough == null) warn('Q11', `${q.id}: walkthrough가 없어 두 번 막히면 hints와 evidence로 대신한다`);
  };

  const qs = Array.isArray(bank.questions) ? bank.questions : [];
  qs.forEach((q, i) => checkQuestion(q, `questions[${i}]`));
  for (const pid of pointChunk.keys()) if (!qs.some((q) => q.point === pid)) fail('Q4', `점 '${pid}'를 겨누는 문제가 없다`);

  if (bank.final != null && !Array.isArray(bank.final)) fail('Q17', 'final은 배열이다');
  (bank.final || []).forEach((q, i) => checkQuestion(q, `final[${i}]`, { inFinal: true }));
  if (bank.recap != null) {
    const r = bank.recap;
    if (r.core != null && !isStrArr(r.core, 1, 3)) fail('Q17', 'recap.core는 1~3줄이다');
    if (r.myths != null && !isStrArr(r.myths, 1, 2)) fail('Q17', 'recap.myths는 1~2개다');
  } else warn('Q17', 'recap(핵심, 흔한 오해)이 없다. 결과 화면 아래 정리가 빈다');

  if (bank.mode === 'deep') {
    const d = bank.deep;
    if (!d || typeof d !== 'object') fail('Q14', "mode가 'deep'이면 deep 칸이 있어야 한다");
    else {
      const e = d.explain;
      if (!e || !isStr(e.prompt) || !isStr(e.model) || !isStrArr(e.rubric, 2, 5)) fail('Q14', 'deep.explain은 {prompt, model, rubric(2~5)}이다');
      if (!Array.isArray(d.boundaries) || d.boundaries.length < 2 || d.boundaries.length > 4 || !d.boundaries.every((b) => isStr(b.case) && typeof b.use === 'boolean' && isStr(b.why))) fail('Q14', 'deep.boundaries는 {case, use, why} 2~4개다');
      else if (!d.boundaries.some((b) => b.use === false)) fail('Q14', 'deep.boundaries에 쓰면 안 되는 때(use: false)가 하나 이상 있어야 한다');
      const nb = d.neighbors || {};
      if (!Array.isArray(nb.before) || !Array.isArray(nb.after) || ![...nb.before, ...nb.after].every((n) => isStr(n.title))) fail('Q14', 'deep.neighbors는 {before: [{title, why}], after: [...]}다');
    }
  }

  const words = pageTitle(bank).split(/\s+/).filter(Boolean).length;
  if (words < 2 || words > 4) warn('Q15', `페이지 제목 "${pageTitle(bank)}"이 ${words}낱말이다(2~4). title을 줄인다`);

  for (const [i, t] of (bank.terms || []).entries()) if (!isStr(t.term) || !isStr(t.plain)) fail('Q16', `terms[${i}]는 {term, plain}이다`);
  for (const [i, s] of (bank.sources || []).entries()) if (!isStr(s.label) || !/^https:\/\//.test(String(s.url))) fail('Q16', `sources[${i}]는 {label, url(https)}이다`);
  if (!(bank.sources || []).length) warn('Q16', '출처가 없다');
  const v = visual || bank.visual;
  if (v && v.url != null && !/^https:\/\//.test(String(v.url))) fail('Q16', 'visual.url은 https 주소다');

  if (cardText != null) {
    const card = String(cardText).replace(/\s+/g, ' ');
    if (isStr(bank.definition) && !card.includes(bank.definition.trim())) warn('Q12', 'definition이 card.md의 정의와 다르다. 같은 문장을 쓴다');
  }

  if (steCheck) {
    const terms = (bank.terms || []).map((t) => t.term).filter(isStr);
    let failN = 0, warnN = 0;
    for (const u of proseUnits(bank)) {
      let rows;
      try { rows = steCheck(u.text, u.learning ? { format: 'text', terms } : { format: 'text', only: STE_RULES_NO_K2 }); } catch (e) { fail('Q13', `${u.loc}: ste-check 오류 ${e.message}`); continue; }
      for (const r of rows) {
        if (r.level === 'FAIL') { failN++; fail('Q13', `${u.loc}: ${r.rule} ${r.msg || ''} — ${r.sentence}`); }
        else if (r.level === 'WARN') { warnN++; warn('Q13', `${u.loc}: ${r.rule} ${r.msg || ''} — ${r.sentence}`); }
      }
    }
    if (!failN) out.push(['PASS', 'Q13', `ste-check FAIL 0 (WARN ${warnN})`]);
  } else warn('Q13', 'ste-check를 찾지 못해 글을 검사하지 않았다');

  for (const rule of Object.keys(RULES)) if (!out.some((r) => r[1] === rule && r[0] === 'FAIL')) {
    if (!out.some((r) => r[1] === rule && r[0] === 'PASS')) out.push(['PASS', rule, RULES[rule]]);
  }
  return out;
}

export async function loadSteCheck() {
  try {
    const mod = await import(new URL('./ste-check.mjs', import.meta.url).href);
    return typeof mod.checkText === 'function' ? mod.checkText : null;
  } catch { return null; }
}

export function formatLines(rows, { quiet = false } = {}) {
  const order = { FAIL: 0, WARN: 1, PASS: 2 };
  return rows
    .filter((r) => !quiet || r[0] !== 'PASS')
    .sort((a, b) => order[a[0]] - order[b[0]])
    .map(([lv, rule, msg]) => `${lv.padEnd(4)}  ${rule.padEnd(4)}  ${msg}`);
}

async function main(argv) {
  const { readFileSync, existsSync } = await import('node:fs');
  const { dirname, join, resolve } = await import('node:path');
  const args = argv.slice(2);
  if (!args.length || args.includes('-h') || args.includes('--help')) {
    console.log('쓰는 법: node quiz-check.mjs <quiz.json> [--card card.md] [--visual visual.json] [--quiet] [--json]\n종료 코드: 0 FAIL 없음 · 1 FAIL 있음 · 2 인자 오류');
    return args.length ? 0 : 2;
  }
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
  const file = resolve(args[0]);
  let bank;
  try { bank = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { console.error(`읽기 실패: ${e.message}`); return 2; }
  const dir = dirname(file);
  const cardPath = opt('--card') || (existsSync(join(dir, 'card.md')) ? join(dir, 'card.md') : null);
  const visualPath = opt('--visual') || (!bank.visual && existsSync(join(dir, 'visual.json')) ? join(dir, 'visual.json') : null);
  const cardText = cardPath ? readFileSync(cardPath, 'utf8') : null;
  const visual = visualPath ? JSON.parse(readFileSync(visualPath, 'utf8')) : null;
  const rows = checkBank(bank, { cardText, visual, steCheck: await loadSteCheck() });
  if (args.includes('--json')) console.log(JSON.stringify(rows.map(([level, rule, msg]) => ({ level, rule, msg })), null, 2));
  else {
    for (const line of formatLines(rows, { quiet: args.includes('--quiet') })) console.log(line);
    const f = rows.filter((r) => r[0] === 'FAIL').length, w = rows.filter((r) => r[0] === 'WARN').length;
    console.log(`quiz-check · FAIL ${f} · WARN ${w}`);
  }
  return rows.some((r) => r[0] === 'FAIL') ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('quiz-check.mjs')) {
  main(process.argv).then((code) => { process.exitCode = code; });
}
