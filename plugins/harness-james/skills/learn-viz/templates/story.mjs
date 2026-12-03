// Story format (① 스크롤 이야기형): text cards scroll past a sticky stage. Concept text lives in data.stage,
// drawing code lives in model.js (MODEL.mount / MODEL.render / MODEL.resize). See guide/story.md.

const KEY_RE = /^[a-z][a-z0-9_-]{0,31}$/;
const MARKS = ['idle', 'ok', 'fail', 'giveup', 's1', 's2', 's3', 's4', 's5', 's6', 'band', 'dash'];
const MAX_SCENES = 12;
const isText = (v) => typeof v === 'string' && v.trim().length > 0;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function validateControl(c, where, errs, kinds) {
  if (!isObj(c)) { errs.push(`${where}: {type, key, …} 객체예요.`); return; }
  if (!['toggle', 'chips'].includes(c.type)) { errs.push(`${where}.type: "toggle"이나 "chips"예요.`); return; }
  if (typeof c.key !== 'string' || !KEY_RE.test(c.key)) errs.push(`${where}.key: 영어 소문자로 시작하고 영어 소문자, 숫자, -, _만 써요(32자 이하).`);
  else if (kinds.has(c.key) && kinds.get(c.key) !== c.type) errs.push(`${where}.key: "${c.key}"를 다른 종류의 조작이 이미 써요.`);
  else kinds.set(c.key, c.type);
  if (c.type === 'toggle') {
    if (!isText(c.on)) errs.push(`${where}.on: 켜졌을 때 단추 글을 적어요.`);
    if (!isText(c.off)) errs.push(`${where}.off: 꺼졌을 때 단추 글을 적어요.`);
    if (c.value !== undefined && typeof c.value !== 'boolean') errs.push(`${where}.value: 처음 상태는 true나 false예요.`);
    for (const k of ['hintOn', 'hintOff']) if (c[k] !== undefined && !isText(c[k])) errs.push(`${where}.${k}: 글이에요.`);
    return;
  }
  if (!isText(c.label)) errs.push(`${where}.label: 조각 묶음의 이름(화면 읽기 프로그램이 읽는 글)을 적어요.`);
  if (c.style !== undefined && !['formula', 'plain'].includes(c.style)) errs.push(`${where}.style: "formula"나 "plain"이에요.`);
  if (c.hint !== undefined && !isText(c.hint)) errs.push(`${where}.hint: 글이에요.`);
  if (!Array.isArray(c.items) || !c.items.some((it) => isObj(it) && it.id !== undefined)) {
    errs.push(`${where}.items: 누를 조각 {id, label}을 1개 이상 적어요. 누르지 않는 글은 {text}예요.`);
    return;
  }
  const ids = new Set();
  c.items.forEach((it, j) => {
    const w = `${where}.items[${j}]`;
    if (!isObj(it)) { errs.push(`${w}: {id, label, note} 또는 {text} 객체예요.`); return; }
    if (it.id === undefined) {
      if (!isText(it.text)) errs.push(`${w}.text: 누르지 않는 조각은 글(text)을 적어요.`);
      return;
    }
    if (typeof it.id !== 'string' || !KEY_RE.test(it.id)) errs.push(`${w}.id: 영어 소문자로 시작하고 영어 소문자, 숫자, -, _만 써요.`);
    else if (ids.has(it.id)) errs.push(`${w}.id: 겹쳐요: ${it.id}`);
    ids.add(it.id);
    if (!isText(it.label)) errs.push(`${w}.label: 조각에 보일 글을 적어요.`);
    if (it.note !== undefined && !isText(it.note)) errs.push(`${w}.note: 눌렀을 때 보일 설명 글이에요.`);
  });
  if (c.value !== undefined && c.value !== '' && !ids.has(c.value)) errs.push(`${where}.value: 처음 고른 조각은 items의 id 가운데 하나거나 ""예요.`);
}

export function validate(data) {
  const errs = [];
  const st = data.stage;
  if (!isObj(st)) return ['stage: 객체예요. guide/story.md를 봐요.'];
  for (const k of ['hint', 'label']) if (st[k] !== undefined && !isText(st[k])) errs.push(`stage.${k}: 글이에요.`);
  if (st.smallBelow !== undefined && !(typeof st.smallBelow === 'number' && st.smallBelow >= 200 && st.smallBelow <= 1200)) {
    errs.push('stage.smallBelow: 무대 폭 기준(px)은 200~1200 사이 숫자예요.');
  }
  const scenes = st.scenes;
  if (!Array.isArray(scenes) || scenes.length < 2 || scenes.length > MAX_SCENES) {
    errs.push(`stage.scenes: 장면을 2~${MAX_SCENES}개 적어요.`);
    return errs;
  }
  if (st.legend !== undefined) {
    if (!Array.isArray(st.legend) || st.legend.length === 0) errs.push('stage.legend: [{mark, label}] 배열이에요.');
    else st.legend.forEach((it, i) => {
      if (!isObj(it) || !MARKS.includes(it.mark)) errs.push(`stage.legend[${i}].mark: ${MARKS.join(', ')} 가운데 하나예요.`);
      if (!isObj(it) || !isText(it.label)) errs.push(`stage.legend[${i}].label: 이름표 글을 적어요.`);
    });
  }
  if (st.legendScenes !== undefined) {
    const ok = Array.isArray(st.legendScenes) && st.legendScenes.every((n) => Number.isInteger(n) && n >= 1 && n <= scenes.length);
    if (!ok) errs.push(`stage.legendScenes: 이름표를 보일 장면 번호(1~${scenes.length}) 배열이에요.`);
  }
  const kinds = new Map();
  scenes.forEach((s, i) => {
    const where = `stage.scenes[${i}]`;
    if (!isObj(s)) { errs.push(`${where}: 객체예요.`); return; }
    if (!isText(s.title)) errs.push(`${where}.title: 장면 제목을 적어요.`);
    if (s.stageTitle !== undefined && !isText(s.stageTitle)) errs.push(`${where}.stageTitle: 무대 머리에 보일 짧은 제목이에요.`);
    if (!Array.isArray(s.text) || s.text.length === 0) errs.push(`${where}.text: 문단을 1개 이상 적어요.`);
    else s.text.forEach((t, j) => {
      if (isText(t)) return;
      if (isObj(t) && Array.isArray(t.list) && t.list.length > 0 && t.list.every(isText)) return;
      errs.push(`${where}.text[${j}]: 문단 글이나 {list: [글, …]}예요.`);
    });
    if (s.note !== undefined && !isText(s.note)) errs.push(`${where}.note: 글이에요.`);
    if (s.covers !== undefined && !(Array.isArray(s.covers) && s.covers.every((n) => Number.isInteger(n) && n >= 1 && n <= 3))) {
      errs.push(`${where}.covers: 다루는 learn 번호(1~3) 배열이에요.`);
    }
    if (s.controls !== undefined) {
      if (!Array.isArray(s.controls)) errs.push(`${where}.controls: 배열이에요.`);
      else s.controls.forEach((c, j) => validateControl(c, `${where}.controls[${j}]`, errs, kinds));
    }
  });
  return errs;
}

export function scenesOf(data) {
  return data.stage.scenes.map((s, i) => {
    const o = { id: `scene-${i + 1}`, title: s.title };
    if (s.covers) o.covers = s.covers;
    return o;
  });
}

function legendMark(mark) {
  if (mark === 'idle') return '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="2.5" class="lg-idle"/></svg>';
  if (mark === 'ok') return '<span class="mk mk-ok" aria-hidden="true"></span>';
  if (mark === 'fail') return '<span class="mk mk-fail" aria-hidden="true"></span>';
  if (mark === 'giveup') return '<span class="mk mk-giveup" aria-hidden="true"></span>';
  if (mark === 'band') return '<span class="sw lg-band" aria-hidden="true"></span>';
  if (mark === 'dash') return '<svg viewBox="0 0 16 12" aria-hidden="true"><line x1="0" y1="6" x2="16" y2="6" class="lg-dash"/></svg>';
  return `<span class="sw lg-${mark}" aria-hidden="true"></span>`;
}

function controlHtml(c, sceneNo, m, esc, noteAfter) {
  if (c.type === 'toggle') {
    const on = c.value !== false;
    const hint = (c.hintOn || c.hintOff)
      ? `<div class="hint st-toggle-hint" data-key="${esc(c.key)}"><p data-v="on"${on ? '' : ' hidden'}>${m(c.hintOn || '')}</p><p data-v="off"${on ? ' hidden' : ''}>${m(c.hintOff || '')}</p></div>`
      : '';
    return `<button type="button" class="st-toggle" data-key="${esc(c.key)}" data-scene="${sceneNo}" aria-pressed="${on}">`
      + `<span class="st-knob" aria-hidden="true"></span><span data-v="on"${on ? '' : ' hidden'}>${m(c.on, true)}</span><span data-v="off"${on ? ' hidden' : ''}>${m(c.off, true)}</span></button>${hint}`;
  }
  const value = c.value || '';
  const items = c.items.map((it) => (it.id === undefined
    ? `<span class="st-plain">${m(it.text, true)}</span>`
    : `<button type="button" class="st-chip" data-key="${esc(c.key)}" data-id="${esc(it.id)}" data-scene="${sceneNo}" aria-pressed="${it.id === value}">${m(it.label, true)}</button>`)).join('');
  let html = `<div class="st-chips${c.style === 'formula' ? ' is-formula' : ''}" role="group" aria-label="${esc(c.label)}" data-key="${esc(c.key)}">${items}</div>`;
  if (noteAfter) {
    const notes = [`<p data-for=""${value ? ' hidden' : ''}>${m(noteAfter.hint || '')}</p>`]
      .concat(noteAfter.notes.map((it) => `<p data-for="${esc(it.id)}"${it.id === value ? '' : ' hidden'}>${m(it.note || '')}</p>`));
    html += `<div class="st-chip-note" aria-live="polite" data-key="${esc(c.key)}">${notes.join('')}</div>`;
  }
  return html;
}

export function stageHtml(data, viz) {
  const st = data.stage;
  const opts = { terms: data.terms || {} };
  const m = (t, noTerms = false) => viz.md(t, noTerms ? { ...opts, noTerms: true } : opts);
  const esc = viz.esc;
  const N = st.scenes.length;
  const label = st.label || `이야기 ${N}장면`;
  const hint = st.hint || '아래로 스크롤하면 장면이 한 장씩 넘어가요. 스크롤하는 만큼 무대 그림이 움직여요.';

  const titles = st.scenes.map((s, i) => `<p data-n="${i + 1}"${i ? ' hidden' : ''}>장면 ${i + 1} · ${m(s.stageTitle || s.title, true)}</p>`).join('');
  const nav = st.scenes.map((s, i) => `<button type="button" data-go="${i + 1}"${i ? '' : ' aria-current="step"'} aria-label="장면 ${i + 1}: ${esc(s.stageTitle || s.title)}">${i + 1}</button>`).join('');
  const ticks = st.scenes.slice(1).map((_, i) => `<i style="left:${(((i + 1) / N) * 100).toFixed(3)}%"></i>`).join('');
  const legend = st.legend
    ? `<div class="legend st-legend" data-scenes="${esc((st.legendScenes || []).join(' '))}">${st.legend.map((it) => `<span>${legendMark(it.mark)}${m(it.label, true)}</span>`).join('')}</div>`
    : '';

  const cards = st.scenes.map((s, i) => {
    const n = i + 1;
    const body = s.text.map((t) => (typeof t === 'string'
      ? `<p>${m(t)}</p>`
      : `<ul>${t.list.map((x) => `<li>${m(x)}</li>`).join('')}</ul>`)).join('');
    const note = s.note ? `<p class="st-note">${m(s.note)}</p>` : '';
    const ctrls = (s.controls || []).map((c, j, arr) => {
      let noteAfter = null;
      if (c.type === 'chips') {
        const next = arr[j + 1];
        if (!(next && next.type === 'chips' && next.key === c.key)) {
          let k = j;
          while (k > 0 && arr[k - 1].type === 'chips' && arr[k - 1].key === c.key) k -= 1;
          const group = arr.slice(k, j + 1);
          noteAfter = {
            hint: group.map((g) => g.hint).find(Boolean),
            notes: group.flatMap((g) => g.items.filter((it) => it.id !== undefined && it.note)),
          };
        }
      }
      return controlHtml(c, n, m, esc, noteAfter);
    }).join('');
    const ctrlBox = ctrls ? `<div class="st-controls">${ctrls}</div>` : '';
    return `<article class="st-step${i ? '' : ' is-active'}" id="scene-${n}" data-n="${n}">`
      + `<div class="st-card"><span class="st-num">장면 ${n} / ${N}</span><h2>${m(s.title)}</h2>${body}${note}${ctrlBox}</div></article>`;
  }).join('\n');

  return `<p class="hint st-hint">${m(hint)}</p>
<section class="st-story" id="st-story" aria-label="${esc(label)}">
<div class="st-stage-col">
<figure class="st-stage" id="st-stage" data-scene="1">
<div class="st-head"><div class="st-title" id="st-title">${titles}</div><nav class="st-nav" aria-label="장면 바로 가기">${nav}</nav></div>
<div class="st-progress" aria-hidden="true"><span id="st-fill"></span>${ticks}</div>
<div class="st-draw" id="st-draw"></div>
${legend}
</figure>
</div>
<div class="st-steps">
${cards}
</div>
</section>`;
}
