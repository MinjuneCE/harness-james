// Format ④ anatomy (exploded assembly drawing). Node side: validate the stage, list the scenes, prerender the stage HTML.
// The browser part lives in anatomy.html and reads the same DATA.stage. Scene numbering comes from plan() so both agree.

const BLOCK_TYPES = ['code', 'text', 'notes', 'choice', 'formula', 'readout', 'chart', 'demo'];
const LINE_STYLES = ['dim', 'warn'];
const TONES = ['ok', 'fail'];
const ID_RE = /^[a-z0-9][a-z0-9_-]*$/;
const VAR_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const VAR_RE = /\{\{([A-Za-z_][A-Za-z0-9_]*)\}\}/g;
const COND_RE = /^[A-Za-z_][A-Za-z0-9_]*(=[^=]*)?$/;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.trim().length > 0;
const isScalar = (v) => typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean';

export function validate(data) {
  const errs = [];
  const s = data && data.stage;
  const need = (ok, msg) => { if (!ok) errs.push(msg); };
  if (!isObj(s)) return ['stage: 분해도 내용을 객체로 적어요.'];

  need(isText(s.title), 'stage.title: 분해도 전체 이름을 적어요(예: "재시도 한 번 분해도").');
  if (s.explode !== undefined) need(typeof s.explode === 'number' && s.explode >= 0 && s.explode <= 1, 'stage.explode: 처음 벌린 정도예요. 0(조립)부터 1(분해) 사이 숫자예요.');
  if (s.labels !== undefined) {
    if (!isObj(s.labels)) errs.push('stage.labels: 조작 이름을 바꿀 때만 객체로 적어요.');
    else for (const [k, v] of Object.entries(s.labels)) need(['explode', 'assemble', 'disassemble', 'layers', 'off'].includes(k) && isText(v), `stage.labels.${k}: explode, assemble, disassemble, layers, off 가운데 하나에 글을 적어요.`);
  }
  const vars = s.vars === undefined ? {} : s.vars;
  if (!isObj(vars)) errs.push('stage.vars: 상태 값 이름 → 처음 값(숫자, 글, 참거짓) 객체예요.');
  else for (const [k, v] of Object.entries(vars)) {
    need(VAR_NAME_RE.test(k), `stage.vars.${k}: 이름은 영어 글자, 숫자, _만 써요.`);
    need(isScalar(v), `stage.vars.${k}: 숫자, 글, 참거짓 가운데 하나예요.`);
  }

  const pieces = s.pieces === undefined ? {} : s.pieces;
  if (!isObj(pieces)) errs.push('stage.pieces: 조각 id → {name, text} 객체예요.');
  else for (const [id, p] of Object.entries(pieces)) {
    need(ID_RE.test(id), `stage.pieces.${id}: id는 영어 소문자, 숫자, -, _만 써요.`);
    if (!isObj(p)) { errs.push(`stage.pieces.${id}: {name, text} 객체예요.`); continue; }
    need(isText(p.name), `stage.pieces.${id}.name: 조각 이름을 적어요.`);
    need(isText(p.text), `stage.pieces.${id}.text: 누르면 보일 설명을 적어요.`);
    if (p.chart !== undefined) need(isText(p.chart), `stage.pieces.${id}.chart: 그래프에서 무엇이 켜지는지 한 줄로 적어요.`);
    if (p.also !== undefined) need(Array.isArray(p.also) && p.also.every((x) => Object.hasOwn(pieces, x)), `stage.pieces.${id}.also: 같이 켤 조각 id 배열이에요. pieces에 있는 id만 써요.`);
    if (p.scene !== undefined) need(typeof p.scene === 'boolean', `stage.pieces.${id}.scene: 장면 id를 줄지 참거짓으로 적어요.`);
  }
  const usedPieces = new Set();
  const usePiece = (id, where) => {
    if (id === undefined) return;
    if (!isObj(pieces) || !Object.hasOwn(pieces, id)) errs.push(`${where}: 없는 조각 "${id}"예요. stage.pieces에 더해요.`);
    else usedPieces.add(id);
  };
  const cond = (v, where) => { if (v !== undefined) need(typeof v === 'string' && COND_RE.test(v), `${where}: "이름"이나 "이름=값"(값은 |로 여럿) 꼴이에요.`); };

  const a = s.assembled;
  if (!isObj(a)) errs.push('stage.assembled: 조립한 모습 {title, text, parts?}를 적어요.');
  else {
    need(isText(a.title), 'stage.assembled.title: 한 덩어리일 때 이름을 적어요.');
    need(isText(a.text), 'stage.assembled.text: 한 덩어리일 때 보일 설명을 적어요.');
    if (a.parts !== undefined) {
      if (!Array.isArray(a.parts) || !a.parts.length) errs.push('stage.assembled.parts: 조립한 모습을 이루는 글 조각 배열이에요.');
      else a.parts.forEach((p, i) => {
        const w = `stage.assembled.parts[${i}]`;
        need(isObj(p) && typeof p.text === 'string' && p.text.length > 0, `${w}.text: 보일 글을 적어요.`);
        if (isObj(p) && p.layer !== undefined) need(Number.isInteger(p.layer) && p.layer >= 1 && Array.isArray(s.layers) && p.layer <= s.layers.length, `${w}.layer: 1부터 센 층 번호예요.`);
        if (isObj(p)) usePiece(p.piece, `${w}.piece`);
      });
    }
  }

  if (!Array.isArray(s.layers) || s.layers.length < 2 || s.layers.length > 6) {
    errs.push('stage.layers: 층을 2~6개 적어요.');
    return errs;
  }
  const choiceVars = new Set();
  let demoCount = 0;
  s.layers.forEach((L, i) => {
    const w = `stage.layers[${i}]`;
    if (!isObj(L)) { errs.push(`${w}: 객체예요.`); return; }
    need(isText(L.name), `${w}.name: 층 이름을 적어요.`);
    if (L.short !== undefined) need(isText(L.short), `${w}.short: 켜고 끄기 칸에 쓸 짧은 이름이에요.`);
    if (L.sub !== undefined) need(isText(L.sub), `${w}.sub: 층 이름 아래 한 줄이에요.`);
    if (L.covers !== undefined) need(Array.isArray(L.covers), `${w}.covers: 다루는 learn 번호 배열이에요.`);
    if (L.flow !== undefined) {
      if (i === s.layers.length - 1) errs.push(`${w}.flow: 마지막 층에는 다음 층으로 가는 흐름이 없어요.`);
      else need(isObj(L.flow) && isText(L.flow.label), `${w}.flow: {label, text?}예요. label은 "응답 → 계산"처럼 짧게 적어요.`);
    }
    if (!Array.isArray(L.blocks) || !L.blocks.length) { errs.push(`${w}.blocks: 층 몸통 블록을 1개 이상 적어요.`); return; }
    let hasDemo = false;
    L.blocks.forEach((b, j) => {
      const bw = `${w}.blocks[${j}]`;
      if (!isObj(b) || !BLOCK_TYPES.includes(b.type)) { errs.push(`${bw}.type: ${BLOCK_TYPES.join(', ')} 가운데 하나예요.`); return; }
      if (b.side !== undefined) need(typeof b.side === 'boolean', `${bw}.side: 오른쪽 칸에 둘지 참거짓이에요.`);
      if (b.scene !== undefined) need(isText(b.scene), `${bw}.scene: 이 블록을 장면으로 둘 때 장면 제목이에요.`);
      if (b.type === 'code') {
        need(isText(b.label), `${bw}.label: 코드 상자 이름을 적어요(화면 읽기 프로그램이 읽어요).`);
        if (!Array.isArray(b.lines) || !b.lines.length) errs.push(`${bw}.lines: 줄을 1개 이상 적어요.`);
        else b.lines.forEach((ln, k) => {
          const lw = `${bw}.lines[${k}]`;
          if (!isObj(ln) || typeof ln.text !== 'string') { errs.push(`${lw}.text: 줄 글을 적어요(빈 줄은 "").`); return; }
          usePiece(ln.piece, `${lw}.piece`);
          if (ln.style !== undefined) need(LINE_STYLES.includes(ln.style), `${lw}.style: ${LINE_STYLES.join(', ')} 가운데 하나예요.`);
          for (const k2 of ['hint', 'tag']) if (ln[k2] !== undefined) need(isText(ln[k2]), `${lw}.${k2}: 짧은 글이에요.`);
          if (ln.action !== undefined) need(ln.action === 'demo', `${lw}.action: 지금은 "demo"만 있어요(같은 층의 움직임을 틀어요).`);
          if (ln.action === 'demo') need(L.blocks.some((x) => isObj(x) && x.type === 'demo'), `${lw}.action: 같은 층에 demo 블록이 있어야 해요.`);
          if ((ln.hint || ln.action) && !ln.piece && !ln.action) errs.push(`${lw}.hint: 누를 수 있는 줄(piece나 action)에만 적어요.`);
          cond(ln.when, `${lw}.when`);
          cond(ln.unless, `${lw}.unless`);
        });
      } else if (b.type === 'text') {
        need(isText(b.text), `${bw}.text: 글을 적어요.`);
        cond(b.when, `${bw}.when`);
        cond(b.unless, `${bw}.unless`);
      } else if (b.type === 'notes') {
        if (!Array.isArray(b.items) || !b.items.length) errs.push(`${bw}.items: {label, text}를 1개 이상 적어요.`);
        else b.items.forEach((it, k) => need(isObj(it) && isText(it.label) && isText(it.text), `${bw}.items[${k}]: label과 text를 둘 다 적어요.`));
      } else if (b.type === 'choice') {
        need(typeof b.var === 'string' && VAR_NAME_RE.test(b.var), `${bw}.var: 바꿀 상태 값 이름이에요.`);
        need(isText(b.label), `${bw}.label: 고르기 칸 이름을 적어요.`);
        if (typeof b.var === 'string') {
          need(isObj(vars) && Object.hasOwn(vars, b.var), `${bw}.var: stage.vars에 처음 값을 적어요(${b.var}).`);
          choiceVars.add(b.var);
        }
        if (!Array.isArray(b.options) || b.options.length < 2) errs.push(`${bw}.options: {value, label}를 2개 이상 적어요.`);
        else b.options.forEach((o, k) => need(isObj(o) && isScalar(o.value) && isText(String(o.label ?? '')), `${bw}.options[${k}]: value(숫자, 글, 참거짓)와 label을 적어요.`));
      } else if (b.type === 'formula') {
        if (b.lead !== undefined) need(typeof b.lead === 'string', `${bw}.lead: 식 앞에 붙는 글이에요(예: "wait =").`);
        if (b.intro !== undefined) need(isText(b.intro), `${bw}.intro: 조각을 누르기 전 말풍선 글이에요.`);
        if (!Array.isArray(b.tokens) || !b.tokens.length) errs.push(`${bw}.tokens: 식 조각을 1개 이상 적어요.`);
        else b.tokens.forEach((t, k) => {
          need(isObj(t) && typeof t.text === 'string' && t.text.length > 0, `${bw}.tokens[${k}].text: 조각 글을 적어요.`);
          if (isObj(t)) usePiece(t.piece, `${bw}.tokens[${k}].piece`);
        });
      } else if (b.type === 'readout') {
        need(isText(b.label), `${bw}.label: 계산 과정 목록 이름을 적어요.`);
      } else if (b.type === 'chart') {
        need(isText(b.title), `${bw}.title: 그래프 제목을 적어요.`);
        if (b.key !== undefined) need(typeof b.key === 'string' && ID_RE.test(b.key), `${bw}.key: MODEL.chart가 받을 그래프 이름이에요(영어 소문자).`);
        if (b.height !== undefined) need(Number.isFinite(b.height) && b.height >= 120 && b.height <= 600, `${bw}.height: 120~600 사이 px예요.`);
        if (b.foot !== undefined) need(isText(b.foot), `${bw}.foot: 그래프 아래 한 줄이에요.`);
        if (b.actions !== undefined) {
          if (!Array.isArray(b.actions)) errs.push(`${bw}.actions: {id, label} 배열이에요.`);
          else b.actions.forEach((x, k) => need(isObj(x) && typeof x.id === 'string' && ID_RE.test(x.id) && isText(x.label), `${bw}.actions[${k}]: id(영어 소문자)와 label을 적어요.`));
        }
      } else if (b.type === 'demo') {
        if (hasDemo) errs.push(`${bw}: demo는 한 층에 하나만 둬요.`);
        hasDemo = true;
        demoCount += 1;
        need(isText(b.title), `${bw}.title: 움직임 상자 제목을 적어요.`);
        if (b.lead !== undefined) need(isText(b.lead), `${bw}.lead: 상황 설명 글이에요.`);
        for (const side of ['left', 'right']) need(isObj(b[side]) && isText(b[side].name), `${bw}.${side}: {name, sub?}예요. 양쪽 당사자 이름을 적어요.`);
        need(isText(b.play), `${bw}.play: 재생 단추 글을 적어요.`);
        need(isText(b.idle), `${bw}.idle: 누르기 전 결과 칸 글을 적어요.`);
        if (b.counter !== undefined) need(isObj(b.counter) && isText(b.counter.label), `${bw}.counter: {label, unit?, warnAbove?}예요.`);
        if (b.switch !== undefined) {
          if (!isObj(b.switch) || typeof b.switch.var !== 'string' || !VAR_NAME_RE.test(b.switch.var) || !isText(b.switch.label)) errs.push(`${bw}.switch: {var, label, onText?, offText?}예요.`);
          else {
            need(isObj(vars) && typeof vars[b.switch.var] === 'boolean', `${bw}.switch.var: stage.vars에 참거짓 처음 값을 적어요(${b.switch.var}).`);
            need(Array.isArray(b.altSteps) && b.altSteps.length > 0, `${bw}.altSteps: switch를 켰을 때 돌릴 단계를 적어요.`);
          }
        }
        for (const key of ['steps', 'altSteps']) {
          if (b[key] === undefined && key === 'altSteps') continue;
          if (!Array.isArray(b[key]) || !b[key].length) { errs.push(`${bw}.${key}: 단계를 1개 이상 적어요.`); continue; }
          b[key].forEach((st, k) => {
            const sw = `${bw}.${key}[${k}]`;
            if (!isObj(st)) { errs.push(`${sw}: 객체예요.`); return; }
            const known = ['move', 'label', 'tone', 'lost', 'ledger', 'flash', 'count', 'say', 'sayTone', 'pause'];
            for (const k2 of Object.keys(st)) need(known.includes(k2), `${sw}.${k2}: 모르는 칸이에요. ${known.join(', ')}만 써요.`);
            if (st.move !== undefined) {
              need(st.move === 'right' || st.move === 'left', `${sw}.move: "right"(왼쪽→오른쪽)나 "left"예요.`);
              need(isText(st.label), `${sw}.label: 움직이는 봉투에 적을 글이에요.`);
            }
            if (st.tone !== undefined) need(TONES.includes(st.tone), `${sw}.tone: ok나 fail이에요.`);
            if (st.sayTone !== undefined) need(TONES.includes(st.sayTone), `${sw}.sayTone: ok나 fail이에요.`);
            if (st.count !== undefined) need(Number.isInteger(st.count) && b.counter, `${sw}.count: 정수예요. counter가 있어야 해요.`);
            if (st.pause !== undefined) need(Number.isFinite(st.pause) && st.pause >= 0 && st.pause <= 3000, `${sw}.pause: 0~3000 ms예요.`);
            for (const k2 of ['ledger', 'say']) if (st[k2] !== undefined) need(isText(st[k2]), `${sw}.${k2}: 글을 적어요.`);
          });
        }
      }
    });
  });
  if (isObj(pieces)) for (const id of Object.keys(pieces)) if (!usedPieces.has(id)) errs.push(`stage.pieces.${id}: 어디에서도 누를 수 없는 조각이에요. 줄, 식 조각, 조립 조각 가운데 한 곳에 piece로 달아요.`);
  void choiceVars;
  void demoCount;
  return errs;
}

// Scene plan shared by scenesOf() and stageHtml(): scene-1 = whole assembly, then each layer and its scene blocks
// in document order, then pieces with scene: true (on their first clickable element).
function plan(data) {
  const s = data.stage;
  const scenes = [{ id: 'scene-1', title: s.title, key: 'asm' }];
  const add = (title, key, covers) => {
    const o = { id: `scene-${scenes.length + 1}`, title, key };
    if (covers) o.covers = covers;
    scenes.push(o);
    return o.id;
  };
  const layerIds = [];
  const blockIds = {};
  s.layers.forEach((L, i) => {
    layerIds.push(add(`${i + 1}층 ${L.name}`, `L${i}`, L.covers));
    L.blocks.forEach((b, j) => { if (b.scene) blockIds[`${i}.${j}`] = add(b.scene, `B${i}.${j}`); });
  });
  const pieceIds = {};
  for (const [id, p] of Object.entries(s.pieces || {})) if (p.scene) pieceIds[id] = add(p.name, `P${id}`);
  return { scenes, layerIds, blockIds, pieceIds };
}

export function scenesOf(data) {
  return plan(data).scenes.map(({ id, title, covers }) => (covers ? { id, title, covers } : { id, title }));
}

export function stageHtml(data, Viz) {
  const s = data.stage;
  const terms = data.terms || {};
  const esc = Viz.esc;
  const vars = s.vars || {};
  const { scenes, layerIds, blockIds, pieceIds } = plan(data);
  const pieceDone = new Set();
  const lbl = { explode: '분해', assemble: '조립해 보기', disassemble: '분해해 보기', layers: '층', off: '꺼짐', ...(s.labels || {}) };
  const fillVars = (html) => html.replace(VAR_RE, (_, n) => `<span class="var" data-var="${n}">${esc(Object.hasOwn(vars, n) ? String(vars[n]) : '…')}</span>`);
  const md = (t, o = {}) => fillVars(Viz.md(t, { terms, ...o }));
  const condAttr = (o) => `${o.when ? ` data-when="${esc(o.when)}"` : ''}${o.unless ? ` data-unless="${esc(o.unless)}"` : ''}`;
  const pieceAttr = (id) => {
    if (!id) return '';
    let a = ` data-piece="${esc(id)}"`;
    if (pieceIds[id] && !pieceDone.has(id)) { a += ` id="${pieceIds[id]}"`; pieceDone.add(id); }
    return a;
  };
  const note = (host, intro) => `<div class="piece-note" data-note="${host}"${intro ? ` data-intro="1"` : ' hidden'} aria-live="polite">${intro ? `<b>${esc('조각을 눌러 봐요')}</b><span>${md(intro)}</span>` : ''}</div>`;

  const block = (b, i, j) => {
    const host = `n${i}-${j}`;
    const sid = blockIds[`${i}.${j}`];
    const idAttr = sid ? ` id="${sid}"` : '';
    if (b.type === 'code') {
      const lines = b.lines.map((ln) => {
        const cls = ['ln', ln.style || ''].filter(Boolean).join(' ');
        const inner = `${md(ln.text, { noTerms: true })}${ln.tag ? `<span class="tag">${esc(ln.tag)}</span>` : ''}${ln.hint ? `<span class="ln-hint">${esc(ln.hint)}</span>` : ''}`;
        if (ln.piece || ln.action) {
          return `<button type="button" class="${cls} ln-btn"${pieceAttr(ln.piece)}${ln.action ? ` data-action="${esc(ln.action)}"` : ''}${condAttr(ln)}${ln.piece ? ' aria-pressed="false"' : ''}>${inner}</button>`;
        }
        return `<span class="${cls}"${condAttr(ln)}>${inner || ' '}</span>`;
      }).join('');
      return `<div class="blk blk-code" data-note-host="${host}"${idAttr}><pre class="code" aria-label="${esc(b.label)}">${lines}</pre>${note(host)}</div>`;
    }
    if (b.type === 'text') return `<p class="blk blk-text"${idAttr}${condAttr(b)}>${md(b.text)}</p>`;
    if (b.type === 'notes') {
      const items = b.items.map((it) => `<li><code>${esc(it.label)}</code><span>${md(it.text)}</span></li>`).join('');
      return `<ul class="blk notes"${idAttr}>${items}</ul>`;
    }
    if (b.type === 'choice') {
      const lid = `ch-${i}-${j}`;
      const opts = b.options.map((o) => `<button type="button" data-choice="${esc(b.var)}" data-value="${esc(JSON.stringify(o.value))}" aria-pressed="${String(JSON.stringify(vars[b.var]) === JSON.stringify(o.value))}">${esc(String(o.label))}</button>`).join('');
      return `<div class="blk pick"${idAttr}><span id="${lid}">${md(b.label)}</span><div class="pseg" role="group" aria-labelledby="${lid}">${opts}</div></div>`;
    }
    if (b.type === 'formula') {
      const toks = b.tokens.map((t) => (t.piece
        ? `<button type="button" class="tok"${pieceAttr(t.piece)} aria-pressed="false">${esc(t.text)}</button>`
        : `<span class="tok plain">${esc(t.text)}</span>`)).join('');
      return `<div class="blk blk-formula" data-note-host="${host}"${idAttr}><div class="formula" role="group" aria-label="${esc('식 조각')}">${b.lead ? `<span class="lead-in">${esc(b.lead)}</span>` : ''}${toks}</div>${note(host, b.intro)}</div>`;
    }
    if (b.type === 'readout') return `<ol class="blk readout" data-readout="${i}-${j}" aria-label="${esc(b.label)}"${idAttr}></ol>`;
    if (b.type === 'chart') {
      const acts = (b.actions || []).map((x) => `<button type="button" class="btn btn-sm" data-act="${esc(x.id)}">${esc(x.label)}</button>`).join('');
      return `<div class="blk chart-box"${idAttr}><div class="chart-head"><h3>${md(b.title)}</h3>${acts}</div><div class="legend chart-legend" data-legend="${i}-${j}"></div><div class="chart" data-chart="${i}-${j}" data-key="${esc(b.key || 'main')}"${b.height ? ` data-height="${b.height}"` : ''}></div>${b.foot ? `<p class="chart-foot">${md(b.foot)}</p>` : ''}</div>`;
    }
    if (b.type === 'demo') {
      const party = (p, side) => `<div class="party party-${side}"><b>${md(p.name)}</b>${p.sub ? `<span>${md(p.sub)}</span>` : ''}${side === 'right' ? `<div class="ledger" data-ledger></div>${b.counter ? `<span class="count" data-count>${md(b.counter.label)} <span class="num">0</span>${esc(b.counter.unit || '')}</span>` : ''}` : ''}</div>`;
      const sw = b.switch ? `<label class="demo-switch"><input type="checkbox" data-switch="${esc(b.switch.var)}"${vars[b.switch.var] ? ' checked' : ''}>${md(b.switch.label)}</label>` : '';
      return `<div class="blk demo" data-demo="${i}-${j}"${idAttr}><h3>${md(b.title)}</h3>${b.lead ? `<p class="demo-lead">${md(b.lead)}</p>` : ''}<div class="demo-stage">${party(b.left, 'left')}<div class="track" data-track aria-hidden="true"></div>${party(b.right, 'right')}</div><p class="demo-out" data-out aria-live="polite">${md(b.idle)}</p><div class="demo-ctrl"><button type="button" class="btn primary" data-play>${md(b.play)}</button>${sw}</div></div>`;
    }
    return '';
  };

  const layerHtml = s.layers.map((L, i) => {
    const main = [];
    const side = [];
    L.blocks.forEach((b, j) => (b.side ? side : main).push(block(b, i, j)));
    const body = side.length
      ? `<div class="layer-grid"><div class="col">${main.join('')}</div><div class="col">${side.join('')}</div></div>`
      : `<div class="col">${main.join('')}</div>`;
    const flow = L.flow && i < s.layers.length - 1
      ? `<div class="flow" data-flow="${i}"><svg width="28" height="40" viewBox="0 0 28 40" aria-hidden="true"><path d="M14 2 V32" stroke="currentColor" stroke-width="2" fill="none"></path><path d="M7 26 L14 36 L21 26" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round"></path></svg><span><b>${md(L.flow.label)}</b>${L.flow.text ? ` · ${md(L.flow.text)}` : ''}</span></div>`
      : '';
    return `<article class="layer" id="${layerIds[i]}" data-layer="${i}" style="--lc: var(--s${i + 1})" aria-labelledby="ly-t${i}"><div class="layer-head"><span class="callout num">${i + 1}</span><div class="layer-name"><h2 id="ly-t${i}">${md(L.name)}</h2>${L.sub ? `<span class="sub">${md(L.sub)}</span>` : ''}</div><span class="state" data-state></span></div><div class="layer-body">${body}</div></article>${flow}`;
  }).join('');

  const a = s.assembled;
  const parts = a.parts
    ? `<div class="asm-parts" data-note-host="cover"><p class="parts">${a.parts.map((p) => {
      const style = p.layer ? ` style="--lc: var(--s${p.layer})"` : '';
      const cls = `part${p.layer ? ' part-layer' : ''}`;
      return p.piece
        ? `<span role="button" tabindex="0" class="${cls} part-btn"${style}${pieceAttr(p.piece)} aria-pressed="false">${esc(p.text)}</span>`
        : `<span class="${cls}"${style}>${esc(p.text)}</span>`;
    }).join('')}</p>${note('cover')}</div>`
    : '';
  const toggles = s.layers.map((L, i) => `<label><input type="checkbox" data-show="${i}" checked><span>${md(L.short || L.name)}</span></label>`).join('');
  const e0 = s.explode === undefined ? 1 : s.explode;
  void scenes;
  return `<section class="anat" id="scene-1" aria-labelledby="anat-title">
<h2 id="anat-title" class="sr-only">${esc(s.title)}</h2>
<div class="anat-controls panel">
<div class="explode"><label for="anat-explode">${esc(lbl.explode)}</label><input type="range" id="anat-explode" min="0" max="100" step="1" value="${Math.round(e0 * 100)}"><span class="ends" aria-hidden="true">0 조립 · 1 분해</span></div>
<button type="button" class="btn" id="anat-toggle" data-assemble="${esc(lbl.assemble)}" data-disassemble="${esc(lbl.disassemble)}">${esc(e0 > 0.5 ? lbl.assemble : lbl.disassemble)}</button>
<fieldset class="toggles"><legend>${esc(lbl.layers)}</legend>${toggles}</fieldset>
</div>
<div class="assembly" id="anat-assembly" data-off="${esc(lbl.off)}">
<div class="axis" aria-hidden="true"></div>
${layerHtml}
<div class="cover" id="anat-cover"><span class="callout num">↻</span><div class="cover-text"><h2>${md(a.title)}</h2><p>${md(a.text)}</p>${parts}</div></div>
</div>
</section>`;
}
