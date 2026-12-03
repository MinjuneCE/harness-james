// compare (⑤ 나란히 비교형): Node side. Field reference: guide/compare.md.
// Numbers come from model.js (MODEL.run); this file only checks the stage fields and lists scenes.
export const engine = 'replay-engine.js';

const KEY_RE = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const MARKS = ['ok', 'fail', 'giveup'];
const CONDS = /^!?(same|equal:[\w,]+|differ:[\w,]+|situation:[\w,-]+|gap:\w+>-?\d+(\.\d+)?|tag:[\w-]+|tagmore:[\w-]+:\w+)$/;
const isText = (v) => typeof v === 'string' && v.trim().length > 0;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function plain(text, terms = {}) {
  let s = String(text ?? '');
  s = s.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, id, label) => (label ? label.trim() : (terms[id.trim()] ? terms[id.trim()].name : id.trim())));
  return s.replace(/\*\*/g, '').replace(/`/g, '').replace(/\\([\\*`[\]|])/g, '$1').trim();
}

export function situationOrder(stage) {
  const list = Array.isArray(stage.situations) ? stage.situations : [];
  const first = list.find((s) => s.key === stage.situation) || list[0];
  return first ? [first, ...list.filter((s) => s !== first)] : [];
}

export function validate(data) {
  const errs = [];
  const st = data.stage;
  const err = (path, msg) => errs.push(`stage.${path}: ${msg}`);
  if (!isObj(st)) return ['stage: 객체로 적어요.'];

  const optKeys = new Set();
  const tags = new Set();
  if (!Array.isArray(st.options) || st.options.length < 2 || st.options.length > 6) err('options', '비교할 방식을 2~6개 적어요.');
  else st.options.forEach((o, i) => {
    if (!isObj(o) || typeof o.key !== 'string' || !KEY_RE.test(o.key)) err(`options[${i}].key`, '영어, 숫자, -, _로 적어요. MODEL.run에 넘기는 값이에요.');
    else if (optKeys.has(o.key)) err(`options[${i}].key`, `겹쳐요: ${o.key}`);
    else optKeys.add(o.key);
    if (!isObj(o) || !isText(o.label)) err(`options[${i}].label`, '이름을 적어요.');
    if (isObj(o) && o.tags !== undefined) {
      if (!Array.isArray(o.tags) || !o.tags.every(isText)) err(`options[${i}].tags`, '글 목록이에요.');
      else o.tags.forEach((t) => tags.add(t));
    }
  });
  if (!Array.isArray(st.lanes) || st.lanes.length !== 2) err('lanes', '[왼쪽 방식 key, 오른쪽 방식 key] 둘을 적어요.');
  else st.lanes.forEach((k, i) => { if (!optKeys.has(k)) err(`lanes[${i}]`, `options의 key예요(${[...optKeys].join(', ')}).`); });
  if (st.laneNames !== undefined && !(Array.isArray(st.laneNames) && st.laneNames.length === 2 && st.laneNames.every(isText))) err('laneNames', '두 줄 이름 둘이에요.');

  const sitKeys = new Set();
  if (!Array.isArray(st.situations) || !st.situations.length) err('situations', '상황을 1개 이상 적어요.');
  else st.situations.forEach((s, i) => {
    const p = `situations[${i}]`;
    if (!isObj(s) || typeof s.key !== 'string' || !KEY_RE.test(s.key)) { err(`${p}.key`, '영어, 숫자, -, _로 적어요. MODEL.run에 넘기는 값이에요.'); return; }
    if (sitKeys.has(s.key)) err(`${p}.key`, `겹쳐요: ${s.key}`);
    sitKeys.add(s.key);
    if (!isText(s.label)) err(`${p}.label`, '이름을 적어요.');
    if (!Array.isArray(s.scenes) || !s.scenes.length) { err(`${p}.scenes`, '장면을 1개 이상 적어요.'); return; }
    let prev = 0;
    s.scenes.forEach((sc, j) => {
      const q = `${p}.scenes[${j}]`;
      if (!isObj(sc) || !isText(sc.title)) err(`${q}.title`, '장면 제목을 적어요.');
      if (!isObj(sc)) return;
      const last = j === s.scenes.length - 1;
      if (sc.end === null || sc.end === undefined) { if (!last) err(`${q}.end`, '끝 시각이 비면 보기 범위 끝이에요. 마지막 장면에만 써요.'); }
      else if (!isNum(sc.end) || sc.end <= prev) err(`${q}.end`, `앞 장면(${prev})보다 큰 숫자예요.`);
      else prev = sc.end;
      if (sc.covers !== undefined && !Array.isArray(sc.covers)) err(`${q}.covers`, '배열이에요.');
    });
  });
  if (st.situation !== undefined && !sitKeys.has(st.situation)) err('situation', 'situations의 key예요.');

  if (!Array.isArray(st.ranges) || !st.ranges.length || !st.ranges.every((r) => isObj(r) && isNum(r.value) && r.value > 0 && Number.isInteger(r.value) && isText(r.label))) err('ranges', '[{value, label}] 보기 범위를 1개 이상 적어요. value는 1 이상 정수예요.');
  if (!isObj(st.series) || !isText(st.series.title)) err('series.title', '시간별 그래프 이름을 적어요.');
  if (st.counters !== undefined) {
    if (!Array.isArray(st.counters) || !st.counters.every((c) => isObj(c) && isText(c.key) && isText(c.text) && (c.mark === undefined || MARKS.includes(c.mark)))) err('counters', `[{key, text, mark?}] 목록이에요. mark는 ${MARKS.join(', ')}예요.`);
  }

  if (!Array.isArray(st.metrics) || !st.metrics.length) err('metrics', '지표를 1개 이상 적어요.');
  else st.metrics.forEach((m, i) => {
    const p = `metrics[${i}]`;
    if (!isObj(m) || typeof m.key !== 'string' || !/^\w+$/.test(m.key)) { err(`${p}.key`, '영어, 숫자, _로 적어요. MODEL.run().metrics의 이름이에요.'); return; }
    if (!isText(m.name)) err(`${p}.name`, '지표 이름을 적어요.');
    if (!['high', 'low'].includes(m.better)) err(`${p}.better`, '"high"(많을수록 좋음)나 "low"(적을수록 좋음)예요.');
    if (m.unit !== undefined && typeof m.unit !== 'string') err(`${p}.unit`, '글이에요.');
    if (m.digits !== undefined && !(Number.isInteger(m.digits) && m.digits >= 0 && m.digits <= 4)) err(`${p}.digits`, '0~4 정수예요.');
    if (m.names !== undefined && !(isObj(m.names) && Object.values(m.names).every(isText))) err(`${p}.names`, '{상황 key: 이름} 객체예요.');
  });

  const v = st.verdict;
  if (!isObj(v) || !Array.isArray(v.line) || !v.line.length) err('verdict.line', '결론 한 줄 규칙을 1개 이상 적어요. 마지막 규칙은 조건 없이 두어요.');
  for (const part of ['line', 'notes']) {
    const rules = isObj(v) ? v[part] : undefined;
    if (rules === undefined) continue;
    if (!Array.isArray(rules)) { err(`verdict.${part}`, '규칙 목록이에요.'); continue; }
    rules.forEach((r, i) => {
      const p = `verdict.${part}[${i}]`;
      if (!isObj(r) || !isText(r.text)) { err(`${p}.text`, '글을 적어요.'); return; }
      const conds = r.if === undefined ? [] : [].concat(r.if);
      conds.forEach((c) => {
        if (typeof c !== 'string' || !CONDS.test(c)) err(`${p}.if`, `모르는 조건이에요: ${JSON.stringify(c)}. guide/compare.md의 조건 표를 봐요.`);
      });
    });
  }
  if (isObj(v) && Array.isArray(v.line) && v.line.length && v.line[v.line.length - 1].if !== undefined) err('verdict.line', '마지막 규칙은 조건 없이 두어요(늘 한 줄이 나오게).');
  return errs;
}

export function scenesOf(data) {
  const terms = data.terms || {};
  const out = [];
  situationOrder(data.stage).forEach((s, si) => {
    for (const sc of s.scenes) {
      const o = { id: `scene-${out.length + 1}`, title: plain(sc.title, terms) };
      if (sc.covers) o.covers = sc.covers;
      if (si > 0) o.branch = plain(s.label, terms);
      out.push(o);
    }
  });
  return out;
}

export function stageHtml(data, Viz) {
  const st = data.stage;
  const md = (t) => Viz.md(t, { terms: data.terms || {} });
  const esc = Viz.esc;
  const sits = situationOrder(st);
  const first = sits[0];
  const names = st.laneNames || ['왼쪽', '오른쪽'];
  const legend = st.legend || {};
  const seg = (name, label, items, checked) => `<div class="field"><span class="lbl" id="cp-${name}-lbl">${md(label)}</span>
<fieldset class="seg" aria-labelledby="cp-${name}-lbl"><legend>${md(label)}</legend>
${items.map((it) => `<label><input type="radio" name="cp-${name}" value="${esc(it.value)}"${String(it.value) === String(checked) ? ' checked' : ''}><span>${md(it.label)}</span></label>`).join('')}
</fieldset></div>`;
  const lane = (side, i) => `<section class="lane" id="cp-lane-${side}" aria-label="${esc(plain(names[i], data.terms))} 줄">
<div class="lane-head"><span class="side-lbl">${md(names[i])}</span><span class="sw" id="cp-sw-${side}"></span>
<select id="cp-opt-${side}" aria-label="${esc(plain(names[i], data.terms))} 줄 방식">${st.options.map((o) => `<option value="${esc(o.key)}"${o.key === st.lanes[i] ? ' selected' : ''}>${esc(plain(o.label, data.terms))}</option>`).join('')}</select></div>
<p class="count" id="cp-count-${side}"></p>
${st.strip ? `<div class="chart-cap"><span id="cp-strip-cap-${side}"></span></div>
<div class="chart strip" id="cp-strip-${side}"></div>` : ''}
<div class="chart-cap load-cap"><span>${md(st.series.title)}</span></div>
<div class="chart load" id="cp-load-${side}"></div>
<p class="beyond" id="cp-beyond-${side}"></p>
</section>`;
  const list = first.scenes.map((sc, i) => `<li id="scene-${i + 1}" data-scene="${i}"><button type="button" class="rp-scene"><span class="rp-num">${i + 1}</span><span class="rp-label">${md(sc.title)}</span></button>${sc.text ? `<p>${md(sc.text)}</p>` : ''}</li>`).join('');
  const legendItems = [
    `<span><i class="mk mk-ok" role="img" aria-label="성공"></i> ${md(legend.ok || '성공')}</span>`,
    `<span><i class="mk mk-fail" role="img" aria-label="실패"></i> ${md(legend.fail || '실패')}</span>`,
    `<span><i class="mk mk-giveup" role="img" aria-label="포기"></i> ${md(legend.giveup || '포기')}</span>`,
    `<span id="cp-legend-cap"></span>`,
    `<span id="cp-legend-band"></span>`,
    `<span><svg width="10" height="14" aria-hidden="true"><line x1="5" x2="5" y1="0" y2="14" stroke="var(--accent)" stroke-width="2"/></svg> ${md(legend.now || '지금 시각')}</span>`,
  ];
  return `<div class="race">
<h2 class="sr-only">${md(st.title || '두 방식 나란히 재생')}</h2>
<div class="setup">
${sits.length > 1 ? seg('sit', st.situationLabel || '상황', sits.map((s) => ({ value: s.key, label: s.label })), first.key) : ''}
${st.ranges.length > 1 ? seg('range', st.rangeLabel || '보기 범위', st.ranges.map((r) => ({ value: r.value, label: r.label })), st.ranges[0].value) : ''}
<button type="button" class="toggle" id="cp-diff" aria-pressed="false"><span class="knob" aria-hidden="true"></span>${md(st.diffLabel || '차이만 보기')}</button>
</div>
<p class="hint" id="cp-desc">${first.desc ? md(first.desc) : ''}</p>
<section class="verdict" aria-live="polite" aria-labelledby="cp-verdict-k">
<span class="k" id="cp-verdict-k">결론</span>
<p class="line" id="cp-verdict"></p>
<ul id="cp-notes"></ul>
</section>
<div class="panel lanes" id="cp-lanes">
${lane('L', 0)}
${lane('R', 1)}
</div>
<div class="legend" aria-label="표시 뜻">${legendItems.join('')}</div>
<section class="panel diff-panel" id="cp-diff-panel" hidden aria-labelledby="cp-diff-h">
<div class="panel-title"><h3 id="cp-diff-h">${md(st.diffTitle || '두 줄을 한 축에 겹쳐 보기')}</h3><span class="hint">음영: 두 줄의 차이</span></div>
<div class="legend" id="cp-diff-legend"></div>
<div class="chart" id="cp-diff-chart"></div>
</section>
<div class="race-foot">
<section class="panel" aria-labelledby="cp-ctl-h">
<div class="panel-title"><h3 id="cp-ctl-h">재생: 두 줄이 같은 시계로 움직여요</h3><span class="hint">보기 범위를 ${esc(String(st.playSeconds || 10))}초 동안 재생해요</span></div>
<div id="cp-controls"></div>
<p class="keys">키보드: <kbd>Space</kbd> 재생·멈춤 · <kbd>←</kbd> <kbd>→</kbd> 한 칸 · 시간 막대는 끌어서 옮겨요</p>
</section>
<section class="panel" aria-labelledby="cp-scn-h">
<div class="panel-title"><h3 id="cp-scn-h">장면</h3><span class="hint">누르면 그 시각으로 가요</span></div>
<ol class="scenes rp-list" id="cp-scenes">${list}</ol>
</section>
</div>
<section class="panel" aria-labelledby="cp-m-h">
<div class="panel-title"><h2 id="cp-m-h">${md(st.metricsTitle || '지표 비교')}</h2>${st.metricsHint ? `<span class="hint">${md(st.metricsHint)}</span>` : ''}</div>
<div class="metrics" id="cp-metrics"></div>
<details class="data">
<summary>숫자 표로 보기 (${md(st.series.title)})</summary>
<div class="tablewrap"><table id="cp-table"></table></div>
</details>
</section>
</div>`;
}
