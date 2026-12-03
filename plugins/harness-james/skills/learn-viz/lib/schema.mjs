export const SRC_SCHEMA = 'learn-viz-src/1';
export const VISUAL_SCHEMA = 'learn-visual/1';
export const FORMAT_IDS = ['story', 'lab', 'replay', 'anatomy', 'compare'];
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const TERM_ID_RE = /^[a-z0-9][a-z0-9_-]*$/;
export const SCENE_ID_RE = /^scene-([1-9]\d*)$/;
const KNOWN_KEYS = new Set(['schema', 'slug', 'title', 'docTitle', 'format', 'reason', 'definition', 'learn', 'terms', 'recap', 'sources', 'quizCommand', 'stage']);

export function titleWords(s) {
  return String(s ?? '').trim().split(/\s+/).filter(Boolean).length;
}

const isText = (v) => typeof v === 'string' && v.trim().length > 0;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function validateCommon(data, viz) {
  const errors = [];
  const warnings = [];
  const need = (ok, msg) => { if (!ok) errors.push(msg); };
  if (!isObj(data)) return { errors: ['viz.json 맨 위는 객체여야 해요.'], warnings };

  need(data.schema === SRC_SCHEMA, `schema: "${SRC_SCHEMA}"여야 해요. 지금 값: ${JSON.stringify(data.schema)}`);
  need(typeof data.slug === 'string' && SLUG_RE.test(data.slug), 'slug: 영어 소문자, 숫자, -만 써요. 40자 이하이고 -로 시작하지 않아요.');
  need(isText(data.title), 'title: 개념 이름을 적어요.');
  if (isText(data.title) && /\n/.test(data.title)) errors.push('title: 한 줄로 적어요.');
  const words = titleWords(data.docTitle);
  need(isText(data.docTitle) && words >= 2 && words <= 4, `docTitle: 페이지 제목은 2~4낱말이에요. 지금 ${words}낱말이에요.`);
  need(FORMAT_IDS.includes(data.format), `format: ${FORMAT_IDS.join(', ')} 가운데 하나예요. 지금 값: ${JSON.stringify(data.format)}`);

  if (!isObj(data.reason)) errors.push('reason: {kind, text} 객체가 있어야 해요.');
  else {
    need(['auto', 'requested'].includes(data.reason.kind), 'reason.kind: "auto"나 "requested"예요.');
    need(isText(data.reason.text), 'reason.text: 고른 이유 한 줄을 적어요.');
  }
  need(isText(data.definition) && !/\n/.test(data.definition), 'definition: 한 줄 정의를 적어요.');
  need(Array.isArray(data.learn) && data.learn.length === 3 && data.learn.every(isText), 'learn: 알게 되는 것을 꼭 3개 적어요.');

  if (!isObj(data.terms)) errors.push('terms: 용어 id → {name, def} 객체가 있어야 해요. 용어가 없으면 {}를 적어요.');
  else {
    for (const [id, t] of Object.entries(data.terms)) {
      need(TERM_ID_RE.test(id), `terms.${id}: id는 영어 소문자, 숫자, -, _만 써요.`);
      need(isObj(t) && isText(t.name) && isText(t.def), `terms.${id}: name과 def를 둘 다 적어요.`);
      if (isObj(t) && viz && viz.termRefs(t.def).length) errors.push(`terms.${id}.def: 용어 설명 안에는 [[…]]를 쓰지 않아요.`);
    }
  }

  const r = data.recap;
  if (!isObj(r)) errors.push('recap: {core, myths, simplified} 객체가 있어야 해요.');
  else {
    need(Array.isArray(r.core) && r.core.length === 3 && r.core.every(isText), 'recap.core: 핵심을 꼭 3줄 적어요.');
    need(Array.isArray(r.myths) && r.myths.length >= 1 && r.myths.length <= 2 && r.myths.every((m) => isObj(m) && isText(m.claim) && isText(m.fix)),
      'recap.myths: 흔한 오해를 1~2개 적어요. 각각 {claim, fix}예요.');
    need(Array.isArray(r.simplified) && r.simplified.length >= 1 && r.simplified.every(isText), 'recap.simplified: 모형이 단순화한 것을 1개 이상 적어요.');
  }

  if (!Array.isArray(data.sources) || data.sources.length === 0) errors.push('sources: 출처를 1개 이상 적어요.');
  else data.sources.forEach((s, i) => {
    need(isObj(s) && isText(s.label), `sources[${i}].label: 출처 이름을 적어요.`);
    need(isObj(s) && typeof s.url === 'string' && /^https?:\/\/[^\s"'<>]+$/.test(s.url), `sources[${i}].url: http:// 또는 https://로 시작하는 주소예요.`);
  });

  if (data.quizCommand !== undefined) need(isText(data.quizCommand) && data.quizCommand.startsWith('/') && !/\n/.test(data.quizCommand), 'quizCommand: /로 시작하는 한 줄 명령이에요.');
  need(isObj(data.stage), 'stage: 형식마다 다른 본무대 내용이에요. guide/<형식>.md를 보고 객체로 적어요.');

  for (const k of Object.keys(data)) if (!KNOWN_KEYS.has(k)) warnings.push(`모르는 칸이에요: ${k} (쓰지 않아요)`);

  if (viz && isObj(data.terms)) {
    const missing = new Set();
    walkStrings(data, (s, path) => {
      if (path.startsWith('terms.')) return;
      for (const id of viz.termRefs(s)) if (!Object.hasOwn(data.terms, id)) missing.add(`${path}: [[${id}]]`);
    });
    for (const m of missing) errors.push(`없는 용어를 가리켜요. terms에 더하거나 고쳐요. ${m}`);
  }
  return { errors, warnings };
}

export function walkStrings(value, fn, path = '') {
  if (typeof value === 'string') fn(value, path || '(맨 위)');
  else if (Array.isArray(value)) value.forEach((v, i) => walkStrings(v, fn, `${path}[${i}]`));
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) walkStrings(v, fn, path ? `${path}.${k}` : k);
}

export function validateScenes(scenes) {
  const errors = [];
  if (!Array.isArray(scenes) || scenes.length === 0) return ['scenesOf: 장면을 1개 이상 돌려줘야 해요.'];
  const seen = new Set();
  scenes.forEach((s, i) => {
    const where = `scenes[${i}]`;
    if (!s || typeof s !== 'object') { errors.push(`${where}: 객체여야 해요.`); return; }
    const m = SCENE_ID_RE.exec(s.id ?? '');
    if (!m) errors.push(`${where}.id: "scene-N" 꼴이에요(N은 1부터). 지금 값: ${JSON.stringify(s.id)}`);
    else if (Number(m[1]) !== i + 1) errors.push(`${where}.id: 차례대로 scene-${i + 1}이어야 해요. 지금 값: ${s.id}`);
    if (seen.has(s.id)) errors.push(`${where}.id: 겹쳐요: ${s.id}`);
    seen.add(s.id);
    if (!isText(s.title)) errors.push(`${where}.title: 장면 제목을 적어요.`);
    if (s.covers !== undefined && !Array.isArray(s.covers)) errors.push(`${where}.covers: 배열이에요.`);
    if (s.branch !== undefined && !isText(s.branch)) errors.push(`${where}.branch: 갈림길 이름(글)이에요.`);
  });
  return errors;
}

export function normalizeScenes(scenes) {
  return scenes.map((s) => {
    const o = { id: s.id, title: s.title };
    if (s.covers !== undefined) o.covers = s.covers;
    if (s.branch !== undefined) o.branch = s.branch;
    return o;
  });
}
