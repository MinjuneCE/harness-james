// replay (③ 단계 재생형): Node side. Field reference: guide/replay.md.
// The browser side (templates/replay.html) expands branches the same way as expandBranches below.
export const engine = 'replay-engine.js';

const ID_RE = /^[a-z0-9][a-z0-9_-]*$/;
const TONES_REPLY = ['ok', 'fail', 'info'];
const TONES_OUT = ['ok', 'fail', 'giveup'];
const MARKS = ['ok', 'fail', 'giveup'];
const ICONS = ['server', 'api', 'browser', 'app', 'user', 'db', 'lock'];
const isText = (v) => typeof v === 'string' && v.trim().length > 0;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

export function branchesOf(stage) {
  if (Array.isArray(stage.branches) && stage.branches.length) return stage.branches;
  return [{ id: 'main', label: '기본', steps: stage.steps || [] }];
}

// → [{ id, label, index, items: [{ step, n }] }]; n is the global scene number (scene-n).
// The first branch owns scene-1…; every later branch adds only its own steps. A fork shares the first
// `after` items (and their scene ids) of an earlier branch.
export function expandBranches(stage) {
  const out = [];
  let n = 0;
  branchesOf(stage).forEach((b, index) => {
    let shared = [];
    if (b.fork) {
      const src = out.find((x) => x.id === b.fork.from);
      if (src) shared = src.items.slice(0, b.fork.after);
    }
    const own = (b.steps || []).map((step) => ({ step, n: ++n, own: index > 0 }));
    out.push({ id: b.id, label: b.label, index, items: [...shared, ...own] });
  });
  return out;
}

export function kindOf(step) {
  if (step.kind) return step.kind;
  if (step.from != null || step.to != null) return 'msg';
  if (step.calc || step.meter) return 'calc';
  return 'note';
}

function plain(text, terms = {}) {
  let s = String(text ?? '');
  s = s.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, id, label) => (label ? label.trim() : (terms[id.trim()] ? terms[id.trim()].name : id.trim())));
  s = s.replace(/\*\*/g, '').replace(/`/g, '').replace(/\\([\\*`[\]|])/g, '$1');
  return s.trim();
}

export function validate(data) {
  const errs = [];
  const st = data.stage;
  const err = (path, msg) => errs.push(`stage.${path}: ${msg}`);
  if (!isObj(st)) return ['stage: 객체로 적어요.'];

  const actors = st.actors;
  const actorIds = new Set();
  if (!Array.isArray(actors) || actors.length < 2 || actors.length > 4) err('actors', '등장인물을 2~4명 적어요.');
  else actors.forEach((a, i) => {
    if (!isObj(a)) { err(`actors[${i}]`, '{id, name} 객체로 적어요.'); return; }
    if (typeof a.id !== 'string' || !ID_RE.test(a.id)) err(`actors[${i}].id`, '영어 소문자, 숫자, -, _로 적어요.');
    else if (actorIds.has(a.id)) err(`actors[${i}].id`, `겹쳐요: ${a.id}`);
    else actorIds.add(a.id);
    if (!isText(a.name)) err(`actors[${i}].name`, '이름을 적어요.');
    if (a.icon !== undefined && !ICONS.includes(a.icon)) err(`actors[${i}].icon`, `${ICONS.join(', ')} 가운데 하나예요.`);
    if (a.inside !== undefined) checkRows(a.inside, `actors[${i}].inside`);
  });

  function checkRows(rows, path) {
    if (!Array.isArray(rows) || !rows.every((r) => isObj(r) && isText(r.k) && typeof r.v === 'string')) err(path, '[{k, v}] 목록으로 적어요. v는 글이에요.');
  }

  const table = st.table;
  if (table !== undefined) {
    if (!isObj(table) || !Array.isArray(table.columns) || !table.columns.length || !table.columns.every(isText)) err('table.columns', '열 이름을 1개 이상 적어요.');
  }
  const calc = st.calc;
  if (calc !== undefined) {
    if (!isObj(calc)) err('calc', '객체로 적어요.');
    else if (calc.formula !== undefined && (!Array.isArray(calc.formula) || !calc.formula.every((t) => isObj(t) && typeof t.text === 'string'))) err('calc.formula', '[{text, part?}] 목록으로 적어요.');
  }

  if (st.branches !== undefined && st.steps !== undefined) err('steps', 'branches를 쓰면 steps는 branches 안에 적어요.');
  const branches = branchesOf(st);
  if (st.branches !== undefined && (!Array.isArray(st.branches) || !st.branches.length)) err('branches', '갈림길을 1개 이상 적어요.');
  if (branches.length > 6) err('branches', '갈림길은 6개까지예요.');
  const seen = [];
  branches.forEach((b, bi) => {
    const where = st.branches ? `branches[${bi}]` : 'steps';
    if (!isObj(b)) { err(where, '객체로 적어요.'); return; }
    if (st.branches) {
      if (typeof b.id !== 'string' || !ID_RE.test(b.id)) err(`${where}.id`, '영어 소문자, 숫자, -, _로 적어요.');
      else if (seen.some((x) => x.id === b.id)) err(`${where}.id`, `겹쳐요: ${b.id}`);
      if (!isText(b.label)) err(`${where}.label`, '갈림길 이름을 적어요.');
    }
    if (b.fork !== undefined) {
      const src = isObj(b.fork) ? seen.find((x) => x.id === b.fork.from) : null;
      if (bi === 0) err(`${where}.fork`, '첫 갈림길은 기본이라 fork를 쓰지 않아요.');
      else if (!src) err(`${where}.fork.from`, '앞에 적은 갈림길 id예요.');
      else if (!Number.isInteger(b.fork.after) || b.fork.after < 0 || b.fork.after > src.len) err(`${where}.fork.after`, `0~${src.len} 사이 정수예요.`);
    }
    if (b.calcOff !== undefined && (!Array.isArray(b.calcOff) || !b.calcOff.every(isText))) err(`${where}.calcOff`, 'calc.formula의 part 이름 목록이에요.');
    const steps = b.steps;
    if (!Array.isArray(steps) || !steps.length) { err(`${where}.steps`, '단계를 1개 이상 적어요.'); seen.push({ id: b.id, len: 0 }); return; }
    steps.forEach((s, si) => checkStep(s, `${where}.steps[${si}]`));
    const shared = b.fork && seen.find((x) => x.id === b.fork.from) ? Math.min(b.fork.after, seen.find((x) => x.id === b.fork.from).len) : 0;
    seen.push({ id: b.id, len: shared + steps.length });
  });

  function checkStep(s, p) {
    if (!isObj(s)) { err(p, '객체로 적어요.'); return; }
    if (!isText(s.title)) err(`${p}.title`, '장면 제목을 적어요.');
    if (s.text !== undefined && typeof s.text !== 'string') err(`${p}.text`, '글로 적어요.');
    const kind = kindOf(s);
    if (!['msg', 'calc', 'note'].includes(kind)) err(`${p}.kind`, 'msg, calc, note 가운데 하나예요.');
    if (kind === 'msg') {
      if (!actorIds.has(s.from)) err(`${p}.from`, `보내는 등장인물 id예요(${[...actorIds].join(', ')}).`);
      if (!actorIds.has(s.to)) err(`${p}.to`, `받는 등장인물 id예요(${[...actorIds].join(', ')}).`);
      if (s.from === s.to && actorIds.has(s.from)) err(`${p}.to`, '보내는 쪽과 받는 쪽이 달라야 해요.');
      if (!isText(s.label)) err(`${p}.label`, '메시지 이름(짧게)을 적어요.');
      if (s.tone !== undefined && !TONES_REPLY.includes(s.tone)) err(`${p}.tone`, `${TONES_REPLY.join(', ')} 가운데 하나예요.`);
      if (s.reply !== undefined && (!isObj(s.reply) || !isText(s.reply.label) || !TONES_REPLY.includes(s.reply.tone || 'info'))) err(`${p}.reply`, `{label, tone}이에요. tone은 ${TONES_REPLY.join(', ')}예요.`);
    }
    if (s.t !== undefined && (!isNum(s.t) || s.t < 0)) err(`${p}.t`, '0 이상 숫자예요.');
    if (s.advance !== undefined && (!isNum(s.advance) || s.advance < 0)) err(`${p}.advance`, '0 이상 숫자예요.');
    if (s.calc !== undefined) {
      if (!isObj(s.calc) || !Array.isArray(s.calc.lines) || !s.calc.lines.length || !s.calc.lines.every((l) => isObj(l) && isText(l.code))) err(`${p}.calc.lines`, '[{code, note?, part?}] 줄을 1개 이상 적어요.');
      if (!isObj(st.calc)) err(`${p}.calc`, 'stage.calc 상자를 먼저 정해요.');
    }
    if (s.meter !== undefined) {
      const m = s.meter;
      if (!isObj(m) || !isNum(m.value) || m.value < 0) err(`${p}.meter.value`, '0 이상 숫자예요.');
      else {
        if (m.band !== undefined && !(Array.isArray(m.band) && m.band.length === 2 && m.band.every(isNum) && m.band[0] <= m.band[1])) err(`${p}.meter.band`, '[아래, 위] 숫자 둘이에요.');
        if (m.pick !== undefined && !isNum(m.pick)) err(`${p}.meter.pick`, '숫자예요.');
        if (m.mark !== undefined && (!isObj(m.mark) || !isNum(m.mark.at))) err(`${p}.meter.mark`, '{at, label}이에요.');
        if (m.max !== undefined && (!isNum(m.max) || m.max <= 0)) err(`${p}.meter.max`, '0보다 큰 숫자예요.');
      }
    }
    if (s.states !== undefined) {
      if (!isObj(s.states)) err(`${p}.states`, '{등장인물 id: 글} 객체예요.');
      else for (const [k, v] of Object.entries(s.states)) {
        if (!actorIds.has(k)) err(`${p}.states.${k}`, '없는 등장인물 id예요.');
        if (typeof v !== 'string') err(`${p}.states.${k}`, '글로 적어요.');
      }
    }
    if (s.inside !== undefined) {
      if (!isObj(s.inside)) err(`${p}.inside`, '{등장인물 id: [{k, v}]} 객체예요.');
      else for (const [k, v] of Object.entries(s.inside)) {
        if (!actorIds.has(k)) err(`${p}.inside.${k}`, '없는 등장인물 id예요.');
        checkRows(v, `${p}.inside.${k}`);
      }
    }
    if (s.rows !== undefined) {
      const cols = isObj(table) && Array.isArray(table.columns) ? table.columns.length : 0;
      if (!cols) err(`${p}.rows`, 'stage.table을 먼저 정해요.');
      if (!Array.isArray(s.rows)) err(`${p}.rows`, '[{key, cells}] 목록이에요.');
      else s.rows.forEach((r, ri) => {
        if (!isObj(r) || !isText(String(r.key ?? '')) || !Array.isArray(r.cells)) { err(`${p}.rows[${ri}]`, '{key, cells} 객체예요.'); return; }
        if (cols && r.cells.length > cols) err(`${p}.rows[${ri}].cells`, `칸은 ${cols}개까지예요.`);
        r.cells.forEach((c, ci) => {
          const ok = c === null || typeof c === 'string' || (isObj(c) && typeof c.text === 'string' && (c.mark === undefined || MARKS.includes(c.mark)));
          if (!ok) err(`${p}.rows[${ri}].cells[${ci}]`, `글, null, {text, mark}예요. mark는 ${MARKS.join(', ')}예요.`);
        });
      });
    }
    if (s.outcome !== undefined && (!isObj(s.outcome) || !TONES_OUT.includes(s.outcome.tone) || !isText(s.outcome.text))) err(`${p}.outcome`, `{tone, text}예요. tone은 ${TONES_OUT.join(', ')}예요.`);
    if (s.covers !== undefined && !Array.isArray(s.covers)) err(`${p}.covers`, '배열이에요.');
  }
  return errs;
}

export function scenesOf(data) {
  const terms = data.terms || {};
  const out = [];
  for (const b of expandBranches(data.stage)) {
    for (const it of b.items) {
      if (out[it.n - 1]) continue;
      const o = { id: `scene-${it.n}`, title: plain(it.step.title, terms) };
      if (it.step.covers) o.covers = it.step.covers;
      if (it.own) o.branch = plain(b.label, terms);
      out[it.n - 1] = o;
    }
  }
  return out;
}

const ICON_SVG = {
  server: '<rect class="body" x="5" y="4" width="22" height="10" rx="2"/><rect class="body" x="5" y="18" width="22" height="10" rx="2"/><circle class="led" cx="10" cy="9" r="1.6"/><circle class="led" cx="10" cy="23" r="1.6"/>',
  api: '<rect class="body" x="4" y="6" width="24" height="20" rx="3"/><path class="body" d="M4 12h24" fill="none"/><circle class="led" cx="8" cy="9" r="1.2"/>',
  browser: '<rect class="body" x="3" y="5" width="26" height="22" rx="3"/><path class="body" d="M3 11h26" fill="none"/><circle class="led" cx="7" cy="8" r="1.1"/><circle class="led" cx="10.5" cy="8" r="1.1"/>',
  app: '<rect class="body" x="9" y="3" width="14" height="26" rx="3"/><circle class="led" cx="16" cy="25" r="1.4"/>',
  user: '<circle class="body" cx="16" cy="11" r="6"/><path class="body" d="M5 29c0-6 5-10 11-10s11 4 11 10z"/>',
  db: '<ellipse class="body" cx="16" cy="7" rx="11" ry="4"/><path class="body" d="M5 7v18c0 2.2 4.9 4 11 4s11-1.8 11-4V7"/><path class="body" d="M5 16c0 2.2 4.9 4 11 4s11-1.8 11-4" fill="none"/>',
  lock: '<rect class="body" x="6" y="14" width="20" height="15" rx="3"/><path class="body" d="M10 14v-4a6 6 0 0 1 12 0v4" fill="none"/><circle class="led" cx="16" cy="21" r="2"/>',
};
export const ICON_NAMES = ICONS;

export function stageHtml(data, Viz) {
  const st = data.stage;
  const md = (t) => Viz.md(t, { terms: data.terms || {} });
  const esc = Viz.esc;
  const branches = expandBranches(st);
  const first = branches[0];
  const hasBranches = branches.length > 1;
  const actorCols = st.actors.length;

  const branchSeg = hasBranches ? `<div class="branch-row"><span class="lbl" id="rp-branch-lbl">${esc(st.branchLabel || '갈림길')}</span>
<fieldset class="seg" id="rp-branch" aria-labelledby="rp-branch-lbl"><legend>${esc(st.branchLabel || '갈림길')}</legend>
${branches.map((b, i) => `<label><input type="radio" name="rp-branch" value="${esc(b.id)}"${i === 0 ? ' checked' : ''}><span>${md(b.label)}</span></label>`).join('')}
</fieldset></div>` : '';

  const actors = st.actors.map((a, i) => `<button type="button" class="actor" id="rp-actor-${i}" data-actor="${esc(a.id)}" aria-expanded="false" aria-controls="rp-inside">
<svg viewBox="0 0 32 32" aria-hidden="true">${ICON_SVG[a.icon] || ICON_SVG[i === 0 ? 'server' : 'api']}</svg>
<span class="actor-name">${md(a.name)}</span>${a.role ? `<span class="actor-role">${md(a.role)}</span>` : ''}
<span class="actor-state" data-state="${esc(a.id)}">${md(a.state || '—')}</span><span class="actor-more">속 보기</span></button>`).join('\n');

  const items = first.items.map((it, i) => ({ id: `scene-${it.n}`, label: plain(it.step.title, data.terms), html: md(it.step.title), detail: it.step.text ? md(it.step.text) : '' }));
  const list = items.map((s, i) => `<li id="${s.id}" data-scene="${i}"><button type="button" class="rp-scene"><span class="rp-num">${i + 1}</span><span class="rp-label">${s.html}</span></button>${s.detail ? `<p>${s.detail}</p>` : ''}</li>`).join('');
  const s0 = first.items[0].step;

  const calc = st.calc ? `<section class="panel" aria-labelledby="rp-calc-h">
<div class="panel-title"><h2 id="rp-calc-h">${md(st.calc.title || '계산')}</h2>${st.calc.hint ? `<span class="hint">${md(st.calc.hint)}</span>` : ''}</div>
${st.calc.formula ? `<div class="formula"><code id="rp-formula">${st.calc.formula.map((t) => `<span class="tk" data-part="${esc(t.part || '')}">${esc(t.text)}</span>`).join('')}</code></div>` : ''}
<ol class="calc-lines" id="rp-calc-lines"></ol>
<p class="calc-hint" id="rp-calc-hint">${md(st.calc.empty || '')}</p>
</section>` : '';

  const table = st.table ? `<section class="panel" aria-labelledby="rp-table-h">
<div class="panel-title"><h2 id="rp-table-h">${md(st.table.title || '상태표')}</h2><span class="hint">${md(st.table.hint || '바뀐 칸이 빛나요')}</span></div>
<div class="tablewrap"><table class="status" id="rp-table"><thead><tr>${st.table.columns.map((c) => `<th scope="col">${md(c)}</th>`).join('')}</tr></thead>
<tbody><tr class="empty"><td colspan="${st.table.columns.length}">${md(st.table.empty || '아직 바뀐 것이 없어요. 재생 단추나 → 키를 눌러요.')}</td></tr></tbody></table></div>
</section>` : '';

  return `<div class="rp-board">
<section class="panel rp-main" aria-labelledby="rp-stage-h">
<div class="panel-title"><h2 id="rp-stage-h">${md(st.title || '다시 보기')}</h2>${branchSeg}</div>
<div class="rp-cast" style="--cols:${actorCols}">
${actors}
</div>
<div class="inside" id="rp-inside" hidden></div>
<div class="rp-wire" id="rp-wire" aria-hidden="true"></div>
<div class="meter" id="rp-box" hidden></div>
<p class="caption" id="rp-caption" aria-live="polite"><strong>장면 1 · ${md(s0.title)}</strong>${s0.text ? md(s0.text) : ''}</p>
<div class="axis" id="rp-axis" hidden></div>
<div class="outcome" id="rp-outcome" hidden></div>
<div id="rp-controls"></div>
<p class="keys">키보드: <kbd>Space</kbd> 재생·멈춤 · <kbd>←</kbd> <kbd>→</kbd> 한 칸 · 시간 막대는 끌어서 옮겨요</p>
</section>
<div class="rp-side">
${calc}
${table}
<section class="panel script-panel" aria-labelledby="rp-script-h">
<div class="panel-title"><h2 id="rp-script-h">대본</h2><span class="hint">누르면 그 장면으로 가요</span></div>
<ol class="scenes rp-list" id="rp-scenes">${list}</ol>
</section>
</div>
</div>`;
}
