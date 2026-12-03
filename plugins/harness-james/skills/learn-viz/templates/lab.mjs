// Lab format (② 실험실형): knob panel, presets, apparatus driven by MODEL.draw, live charts, metric cards with '방금 전', try-it tasks.
// Node side: validate(data) checks data.stage, scenesOf(data) lists the scenes, stageHtml(data, Viz) prerenders every static text.

const ID_RE = /^[a-z][a-z0-9_]*$/i;
const PH_RE = /\{(from\.)?([A-Za-z_][\w]*)(?::(\d))?\}/g;
const MARKS = ['ok', 'fail', 'giveup'];
const CHART_KINDS = ['time', 'bars'];

const isText = (v) => typeof v === 'string' && v.trim().length > 0;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const nearStep = (v, k) => {
  const n = (v - k.min) / k.step;
  return Math.abs(n - Math.round(n)) < 1e-6;
};

function knobErrors(k, i, seen, groups) {
  const at = `stage.knobs[${i}]`;
  const errs = [];
  if (!isObj(k)) return [`${at}: 객체로 적어요.`];
  if (typeof k.id !== 'string' || !ID_RE.test(k.id)) errs.push(`${at}.id: 영어 글자로 시작하는 id를 적어요(영어, 숫자, _).`);
  else if (seen.has(k.id)) errs.push(`${at}.id: 겹쳐요: ${k.id}`);
  else seen.add(k.id);
  if (!isText(k.label)) errs.push(`${at}.label: 손잡이 이름을 적어요.`);
  if (k.group !== undefined && !groups.has(k.group)) errs.push(`${at}.group: stage.groups에 없는 묶음이에요: ${k.group}`);
  const kind = k.kind ?? 'range';
  if (kind === 'range') {
    if (![k.min, k.max, k.step, k.value].every(isNum)) errs.push(`${at}: min, max, step, value를 숫자로 적어요.`);
    else {
      if (!(k.min < k.max)) errs.push(`${at}: min은 max보다 작아요.`);
      if (!(k.step > 0)) errs.push(`${at}.step: 0보다 커요.`);
      if (k.value < k.min || k.value > k.max) errs.push(`${at}.value: min과 max 사이예요.`);
    }
    if (k.decimals !== undefined && !(Number.isInteger(k.decimals) && k.decimals >= 0 && k.decimals <= 3)) errs.push(`${at}.decimals: 0~3 정수예요.`);
    for (const f of ['unit', 'prefix']) if (k[f] !== undefined && typeof k[f] !== 'string') errs.push(`${at}.${f}: 글이에요.`);
  } else if (kind === 'choice') {
    if (!Array.isArray(k.options) || k.options.length < 2) errs.push(`${at}.options: 고를 값을 2개 이상 적어요. 각각 {value, label}이에요.`);
    else {
      k.options.forEach((o, j) => {
        if (!isObj(o) || !(typeof o.value === 'string' || isNum(o.value)) || !isText(o.label)) errs.push(`${at}.options[${j}]: {value, label}로 적어요.`);
      });
      if (!k.options.some((o) => isObj(o) && o.value === k.value)) errs.push(`${at}.value: options의 value 가운데 하나예요.`);
    }
  } else errs.push(`${at}.kind: "range"나 "choice"예요.`);
  return errs;
}

function valueErrors(values, at, knobs) {
  const errs = [];
  if (!isObj(values)) return [`${at}: {손잡이 id: 값} 객체로 적어요.`];
  for (const [key, v] of Object.entries(values)) {
    const k = knobs.get(key);
    if (!k) {
      if (!(isNum(v) || typeof v === 'string')) errs.push(`${at}.${key}: 숨은 값은 숫자나 글이에요.`);
      continue;
    }
    if ((k.kind ?? 'range') === 'range') {
      if (!isNum(v) || v < k.min || v > k.max) errs.push(`${at}.${key}: ${k.min}~${k.max} 사이 숫자예요.`);
      else if (!nearStep(v, k)) errs.push(`${at}.${key}: step(${k.step})에 맞지 않아 손잡이로 맞출 수 없어요.`);
    } else if (!(k.options || []).some((o) => o && o.value === v)) errs.push(`${at}.${key}: options의 value 가운데 하나예요.`);
  }
  return errs;
}

function pickErrors(p, at, presets, scenarios, knobs) {
  const errs = [];
  if (!isObj(p)) return [`${at}: {scenario?, preset?, values?} 객체로 적어요.`];
  if (p.scenario !== undefined && !scenarios.has(p.scenario)) errs.push(`${at}.scenario: stage.scenarios에 없는 id예요: ${p.scenario}`);
  if (p.preset !== undefined && !presets.has(p.preset)) errs.push(`${at}.preset: stage.presets에 없는 id예요: ${p.preset}`);
  if (p.values !== undefined) errs.push(...valueErrors(p.values, `${at}.values`, knobs));
  if (p.scenario === undefined && p.preset === undefined && p.values === undefined) errs.push(`${at}: scenario, preset, values 가운데 하나 이상을 적어요.`);
  return errs;
}

function listErrors(list, name, knobs) {
  const errs = [];
  const ids = new Set();
  if (list === undefined) return { errs, ids };
  if (!isObj(list) || !Array.isArray(list.items) || list.items.length === 0) {
    errs.push(`stage.${name}: {label, items: [{id, label, values}]} 꼴로 적어요.`);
    return { errs, ids };
  }
  if (list.label !== undefined && !isText(list.label)) errs.push(`stage.${name}.label: 글이에요.`);
  list.items.forEach((it, i) => {
    const at = `stage.${name}.items[${i}]`;
    if (!isObj(it)) { errs.push(`${at}: 객체로 적어요.`); return; }
    if (typeof it.id !== 'string' || !ID_RE.test(it.id)) errs.push(`${at}.id: 영어 글자로 시작하는 id예요.`);
    else if (ids.has(it.id)) errs.push(`${at}.id: 겹쳐요: ${it.id}`);
    else ids.add(it.id);
    if (!isText(it.label)) errs.push(`${at}.label: 이름을 적어요.`);
    errs.push(...valueErrors(it.values, `${at}.values`, knobs));
    if (it.series !== undefined && !(Number.isInteger(it.series) && it.series >= 1 && it.series <= 6)) errs.push(`${at}.series: 1~6 정수예요(--s1~--s6).`);
    if (it.note !== undefined && !isText(it.note)) errs.push(`${at}.note: 글이에요.`);
  });
  return { errs, ids };
}

export function validate(data) {
  const s = data && data.stage;
  const errs = [];
  if (!isObj(s)) return ['stage: 객체로 적어요. guide/lab.md를 봐요.'];
  if (s.panelCovers !== undefined && !Array.isArray(s.panelCovers)) errs.push('stage.panelCovers: 배열이에요.');
  if (!isText(s.question)) errs.push('stage.question: 맨 위 질문 한 줄을 적어요.');
  for (const f of ['hint', 'questionLabel', 'panelTitle', 'panelScene']) if (s[f] !== undefined && !isText(s[f])) errs.push(`stage.${f}: 글이에요.`);

  const groups = new Set();
  if (s.groups !== undefined) {
    if (!Array.isArray(s.groups)) errs.push('stage.groups: [{id, label}] 배열이에요.');
    else s.groups.forEach((g, i) => {
      if (!isObj(g) || typeof g.id !== 'string' || !ID_RE.test(g.id) || !isText(g.label)) errs.push(`stage.groups[${i}]: {id, label}로 적어요.`);
      else if (groups.has(g.id)) errs.push(`stage.groups[${i}].id: 겹쳐요: ${g.id}`);
      else groups.add(g.id);
    });
  }

  const knobs = new Map();
  if (!Array.isArray(s.knobs) || s.knobs.length === 0) errs.push('stage.knobs: 손잡이를 1개 이상 적어요.');
  else {
    const seen = new Set();
    s.knobs.forEach((k, i) => {
      errs.push(...knobErrors(k, i, seen, groups));
      if (isObj(k) && typeof k.id === 'string') knobs.set(k.id, k);
    });
  }

  const pre = listErrors(s.presets, 'presets', knobs);
  const scn = listErrors(s.scenarios, 'scenarios', knobs);
  errs.push(...pre.errs, ...scn.errs);
  if (s.start !== undefined) errs.push(...pickErrors(s.start, 'stage.start', pre.ids, scn.ids, knobs));

  const a = s.apparatus;
  if (a !== undefined) {
    if (!isObj(a)) errs.push('stage.apparatus: 객체로 적어요.');
    else {
      if (!isText(a.title)) errs.push('stage.apparatus.title: 장치 제목을 적어요.');
      if (!isText(a.label)) errs.push('stage.apparatus.label: 그림이 무엇을 보여 주는지 한 줄로 적어요(화면 읽기 프로그램용).');
      if (!isText(a.unit)) errs.push('stage.apparatus.unit: 시간 단위를 적어요(예: "초").');
      for (const f of ['step', 'keyStep']) if (a[f] !== undefined && !(isNum(a[f]) && a[f] > 0)) errs.push(`stage.apparatus.${f}: 0보다 큰 숫자예요.`);
      if (a.speeds !== undefined && !(Array.isArray(a.speeds) && a.speeds.length >= 1 && a.speeds.every((x) => isNum(x) && x > 0))) errs.push('stage.apparatus.speeds: 0보다 큰 숫자 배열이에요(예: [1, 4]).');
      if (a.speed !== undefined && !(a.speeds || [1]).includes(a.speed)) errs.push('stage.apparatus.speed: speeds 가운데 하나예요.');
      for (const f of ['sub', 'note']) if (a[f] !== undefined && !isText(a[f])) errs.push(`stage.apparatus.${f}: 글이에요.`);
    }
  }

  const metricKeys = new Set();
  if (!Array.isArray(s.metrics) || s.metrics.length === 0 || s.metrics.length > 6) errs.push('stage.metrics: 지표 카드를 1~6개 적어요.');
  else s.metrics.forEach((m, i) => {
    const at = `stage.metrics[${i}]`;
    if (!isObj(m) || typeof m.key !== 'string' || !ID_RE.test(m.key) || !isText(m.label)) { errs.push(`${at}: {key, label}을 적어요. key는 MODEL.analyze()가 돌려준 metrics의 칸 이름이에요.`); return; }
    if (metricKeys.has(m.key)) errs.push(`${at}.key: 겹쳐요: ${m.key}`);
    metricKeys.add(m.key);
    if (m.better !== undefined && !['up', 'down'].includes(m.better)) errs.push(`${at}.better: "up"(클수록 좋음)이나 "down"(작을수록 좋음)이에요.`);
    if (m.mark !== undefined && !MARKS.includes(m.mark)) errs.push(`${at}.mark: ${MARKS.join(', ')} 가운데 하나예요.`);
    if (m.decimals !== undefined && !(Number.isInteger(m.decimals) && m.decimals >= 0 && m.decimals <= 3)) errs.push(`${at}.decimals: 0~3 정수예요.`);
  });

  const chartIds = new Set();
  if (!Array.isArray(s.charts) || s.charts.length < 1 || s.charts.length > 2) errs.push('stage.charts: 그래프를 1~2개 적어요.');
  else s.charts.forEach((c, i) => {
    const at = `stage.charts[${i}]`;
    if (!isObj(c)) { errs.push(`${at}: 객체로 적어요.`); return; }
    if (typeof c.id !== 'string' || !ID_RE.test(c.id)) errs.push(`${at}.id: 영어 글자로 시작하는 id예요. MODEL.analyze()가 돌려준 charts의 칸 이름이에요.`);
    else if (chartIds.has(c.id)) errs.push(`${at}.id: 겹쳐요: ${c.id}`);
    else chartIds.add(c.id);
    if (!CHART_KINDS.includes(c.kind)) errs.push(`${at}.kind: ${CHART_KINDS.join(', ')} 가운데 하나예요.`);
    if (!isText(c.title)) errs.push(`${at}.title: 그래프 제목을 적어요.`);
    for (const f of ['sub', 'xLabel', 'unit']) if (c[f] !== undefined && typeof c[f] !== 'string') errs.push(`${at}.${f}: 글이에요.`);
    if (c.views !== undefined) {
      if (c.kind !== 'time') errs.push(`${at}.views: kind가 "time"일 때만 써요.`);
      else if (!Array.isArray(c.views) || c.views.length < 2 || !c.views.every((v) => isObj(v) && isText(v.label) && Number.isInteger(v.upTo) && v.upTo > 0)) errs.push(`${at}.views: [{label, upTo}]를 2개 이상 적어요. upTo는 보여 줄 칸 수예요.`);
    }
    if (c.table !== undefined) {
      if (c.kind !== 'time') errs.push(`${at}.table: kind가 "time"일 때만 써요.`);
      else if (!isObj(c.table) || !isText(c.table.label) || (c.table.rows !== undefined && !(Number.isInteger(c.table.rows) && c.table.rows > 0))) errs.push(`${at}.table: {label, rows?}로 적어요.`);
    }
  });

  const t = s.tasks;
  if (!isObj(t) || !Array.isArray(t.items) || t.items.length < 2 || t.items.length > 4) errs.push('stage.tasks: {title?, hint?, items}로 적어요. items는 과제 2~4개예요.');
  else {
    for (const f of ['title', 'hint']) if (t[f] !== undefined && !isText(t[f])) errs.push(`stage.tasks.${f}: 글이에요.`);
    t.items.forEach((it, i) => {
      const at = `stage.tasks.items[${i}]`;
      if (!isObj(it)) { errs.push(`${at}: 객체로 적어요.`); return; }
      if (!isText(it.title)) errs.push(`${at}.title: 과제 제목을 적어요.`);
      if (!isText(it.text)) errs.push(`${at}.text: 무엇을 바꾸는지 적어요.`);
      if (it.from !== undefined) errs.push(...pickErrors(it.from, `${at}.from`, pre.ids, scn.ids, knobs));
      if (it.set === undefined) errs.push(`${at}.set: 맞출 값을 적어요({scenario?, preset?, values?}).`);
      else errs.push(...pickErrors(it.set, `${at}.set`, pre.ids, scn.ids, knobs));
      if (!isText(it.answer)) errs.push(`${at}.answer: 한 줄 답을 적어요. {지표}, {from.지표}로 계산값을 넣어요.`);
      else if (it.from === undefined && /\{from\./.test(it.answer)) errs.push(`${at}.answer: from이 없는데 {from.…}을 써요.`);
    });
  }
  return errs;
}

export function scenesOf(data) {
  const s = data.stage;
  const scenes = [];
  const add = (title, covers) => {
    const o = { id: `scene-${scenes.length + 1}`, title };
    if (Array.isArray(covers)) o.covers = covers;
    scenes.push(o);
  };
  add(s.panelScene || `${s.panelTitle || '손잡이'}와 미리 맞춘 값`, s.panelCovers);
  if (s.apparatus) add(s.apparatus.title, s.apparatus.covers);
  s.charts.forEach((c, i) => add(i === 0 ? `지표 카드와 ${c.title}` : c.title, c.covers));
  add(s.tasks.title || '해 보기 과제', s.tasks.covers);
  return scenes;
}

const fmtNum = (v, d) => Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
export function knobText(k, v) {
  if ((k.kind ?? 'range') === 'choice') {
    const o = (k.options || []).find((x) => x.value === v);
    return o ? o.label : String(v);
  }
  return `${k.prefix || ''}${fmtNum(v, k.decimals ?? 0)}${k.unit || ''}`;
}

const SENT = '\u0001';
export function answerHtml(text, viz, terms) {
  const keys = [];
  const marked = String(text).replace(PH_RE, (m) => { keys.push(m); return `${SENT}${keys.length - 1}${SENT}`; });
  return viz.md(marked, { terms }).replace(new RegExp(`${SENT}(\\d+)${SENT}`, 'g'), (_, n) => `<span class="lab-v" data-ph="${viz.esc(keys[Number(n)])}">—</span>`);
}

export function stageHtml(data, viz) {
  const s = data.stage;
  const terms = data.terms || {};
  const md = (t) => viz.md(t, { terms });
  const esc = viz.esc;
  let n = 0;
  const sid = () => `scene-${(n += 1)}`;

  const knobHtml = (k) => {
    if ((k.kind ?? 'range') === 'choice') {
      const opts = k.options.map((o) => `<label><input type="radio" name="lab-k-${esc(k.id)}" value="${esc(String(o.value))}"${o.value === k.value ? ' checked' : ''}><span>${md(o.label)}</span></label>`).join('');
      return `<div class="lab-knob lab-choice" data-knob="${esc(k.id)}"><span class="lab-klabel" aria-hidden="true">${md(k.label)}</span><fieldset class="seg"><legend>${md(k.label)}</legend>${opts}</fieldset></div>`;
    }
    return `<div class="lab-knob" data-knob="${esc(k.id)}"><label for="lab-k-${esc(k.id)}">${md(k.label)}</label><output id="lab-o-${esc(k.id)}" for="lab-k-${esc(k.id)}">${esc(knobText(k, k.value))}</output>`
      + `<input type="range" id="lab-k-${esc(k.id)}" min="${k.min}" max="${k.max}" step="${k.step}" value="${k.value}">`
      + `<span class="lab-ends" aria-hidden="true"><span>${esc(knobText(k, k.min))}</span><span>${esc(knobText(k, k.max))}</span></span></div>`;
  };
  const groups = Array.isArray(s.groups) ? s.groups : [];
  const loose = s.knobs.filter((k) => !k.group || !groups.some((g) => g.id === k.group));
  const blocks = [];
  if (loose.length) blocks.push(`<div class="lab-knobs">${loose.map(knobHtml).join('')}</div>`);
  for (const g of groups) {
    const ks = s.knobs.filter((k) => k.group === g.id);
    if (ks.length) blocks.push(`<fieldset class="lab-group"><legend>${md(g.label)}</legend><div class="lab-knobs">${ks.map(knobHtml).join('')}</div></fieldset>`);
  }

  const scenario = s.scenarios ? `<div class="lab-field"><label for="lab-scenario">${md(s.scenarios.label || '상황')}</label><select id="lab-scenario">${s.scenarios.items.map((it) => `<option value="${esc(it.id)}">${esc(it.label)}</option>`).join('')}<option value="" disabled>직접 맞춘 값</option></select><span class="hint" id="lab-scn-note"></span></div>` : '';
  const presets = s.presets ? `<fieldset class="lab-group"><legend>${md(s.presets.label || '미리 맞춘 값')}</legend><div class="lab-presets" id="lab-presets">${s.presets.items.map((it) => `<button type="button" class="btn lab-preset" data-preset="${esc(it.id)}" aria-pressed="false"><span class="sw" style="background:var(--s${it.series || 1})"></span><span>${md(it.label)}</span></button>`).join('')}</div></fieldset>` : '';

  const panel = `<aside class="panel lab-panel" id="${sid()}" aria-labelledby="lab-panel-title">
<div class="panel-title"><h2 id="lab-panel-title">${md(s.panelTitle || '손잡이')}</h2><span class="hint">바꾸면 바로 다시 계산해요</span></div>
${scenario}${presets}${blocks.join('<div class="lab-sep"></div>')}
</aside>`;

  let apparatus = '';
  const a = s.apparatus;
  if (a) {
    const speeds = a.speeds || [1];
    const sp = a.speed ?? speeds[speeds.length - 1];
    const speedSeg = speeds.length > 1 ? `<fieldset class="seg lab-speed"><legend>빠르기</legend>${speeds.map((x) => `<label><input type="radio" name="lab-speed" value="${x}"${x === sp ? ' checked' : ''}><span>${x}×</span></label>`).join('')}</fieldset>` : '';
    const keyStep = a.keyStep ?? 1;
    apparatus = `<section class="panel lab-app" id="${sid()}" aria-labelledby="lab-app-title" tabindex="-1">
<div class="panel-title"><h2 id="lab-app-title">${md(a.title)}</h2><span class="hint" id="lab-app-sub"></span></div>
${a.sub ? `<p class="hint lab-app-intro">${md(a.sub)}</p>` : ''}
<canvas class="lab-canvas" id="lab-canvas" tabindex="0" role="img" aria-label="${esc(a.label)}"></canvas>
<div class="legend lab-app-legend" id="lab-app-legend" aria-live="polite"></div>
<div class="lab-transport">
<button type="button" class="btn primary" id="lab-play" aria-keyshortcuts="Space">▶ 실행</button>
<button type="button" class="btn" id="lab-restart">◀◀ 처음</button>
<div class="lab-scrub"><label class="sr-only" for="lab-time">재생 시각</label><input type="range" id="lab-time" min="0" max="1" step="${a.step ?? 0.1}" value="1"><output id="lab-time-out" for="lab-time">—</output></div>
${speedSeg}
</div>
<p class="keys">장치에 포커스를 두고 <kbd>Space</kbd>로 재생하거나 멈춰요. <kbd>←</kbd> <kbd>→</kbd>로 ${esc(fmtNum(keyStep, Number.isInteger(keyStep) ? 0 : 1))}${esc(a.unit)}씩 옮겨요.</p>
${a.note ? `<p class="hint">${md(a.note)}</p>` : ''}
</section>`;
  }

  const metricCards = s.metrics.map((m) => `<div class="lab-metric" data-metric="${esc(m.key)}"><div class="lab-mlabel">${m.mark ? `<span class="mk mk-${m.mark}" aria-hidden="true"></span>` : ''}${md(m.label)}</div><div class="lab-mval"><span class="lab-mnum">—</span><small>${esc(m.unit || '')}</small></div><div class="lab-mprev">손잡이를 바꾸면 방금 전과 비교해요.</div><div class="lab-mnote"></div></div>`).join('');

  const chartCard = (c) => {
    const views = c.views ? `<fieldset class="seg lab-views"><legend>보는 범위</legend>${c.views.map((v, i) => `<label><input type="radio" name="lab-view-${esc(c.id)}" value="${v.upTo}"${i === c.views.length - 1 ? ' checked' : ''}><span>${md(v.label)}</span></label>`).join('')}</fieldset>` : '';
    const table = c.table ? `<details class="lab-table"><summary>${md(c.table.label)}</summary><div class="lab-tscroll" id="lab-table-${esc(c.id)}"></div></details>` : '';
    return `<div class="panel-title"><h2>${md(c.title)}</h2>${c.sub ? `<span class="hint">${md(c.sub)}</span>` : ''}</div>
<div class="lab-ctools"><div class="legend" id="lab-legend-${esc(c.id)}"></div>${views}</div>
<div class="lab-chart" id="lab-chart-${esc(c.id)}" data-chart="${esc(c.id)}"></div>${table}`;
  };
  const [c1, c2] = s.charts;
  const charts1 = `<section class="lab-results" id="${sid()}" aria-labelledby="lab-chart-title-1">
<h2 class="sr-only" id="lab-chart-title-1">지표와 ${md(c1.title)}</h2>
<div class="lab-metrics" id="lab-metrics">${metricCards}</div>
<div class="panel lab-ccard">${chartCard(c1)}</div>
</section>`;
  const charts2 = c2 ? `<section class="panel lab-ccard" id="${sid()}" aria-label="${esc(c2.title)}">${chartCard(c2)}</section>` : '';

  const tasks = s.tasks.items.map((t, i) => `<article class="panel lab-task" data-task="${i}">
<span class="lab-tno">과제 ${i + 1}</span>
<div class="lab-tbody"><h3>${md(t.title)}</h3><p>${md(t.text)}</p></div>
<button type="button" class="btn" data-task-set="${i}">손잡이 맞추기</button>
<span class="hint lab-tmsg" aria-live="polite"></span>
<details class="lab-ans"><summary>무엇이 보이나요?</summary><p>${answerHtml(t.answer, viz, terms)}</p></details>
</article>`).join('');
  const taskSec = `<section class="lab-tasks-wrap" id="${sid()}" aria-labelledby="lab-tasks-title">
<div class="panel-title"><h2 id="lab-tasks-title">${md(s.tasks.title || '해 보기 과제')}</h2><span class="hint">${md(s.tasks.hint || '누르면 손잡이가 그 값으로 바뀌어요.')}</span></div>
<div class="lab-tasks">${tasks}</div>
</section>`;

  const question = `<section class="panel lab-question" aria-labelledby="lab-q">
<span class="lab-qlabel">${md(s.questionLabel || '오늘의 실험')}</span>
<p class="lab-q" id="lab-q">${md(s.question)}</p>
${s.hint ? `<p class="hint">${md(s.hint)}</p>` : ''}
</section>`;

  return `${question}
<div class="lab-bench">
${panel}
<div class="lab-main">
${apparatus}
${charts1}
${charts2}
</div>
</div>
${taskSec}`;
}
