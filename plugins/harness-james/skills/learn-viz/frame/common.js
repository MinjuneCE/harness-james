/* viz:common-js:start */
// Frame for every learn-viz page. Pure string helpers (md, frameHtml) also run in Node: viz-build loads this file
// with node:vm to prerender the band, head, recap and foot. Browser part wires tooltips, copy button and __vizCheck.
const Viz = (() => {
  const FORMATS = {
    story: { no: '①', name: '스크롤 이야기형' },
    lab: { no: '②', name: '실험실형' },
    replay: { no: '③', name: '단계 재생형' },
    anatomy: { no: '④', name: '분해도형' },
    compare: { no: '⑤', name: '나란히 비교형' },
  };
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
  let TERMS = {};

  // Inline markup: [[id]] / [[id|label]] term, **bold**, `code`, \x escapes one of \ * ` [ ] |. Everything else is escaped.
  function parse(text, onTerm) {
    const src = String(text ?? '');
    let out = '';
    let bold = false;
    let i = 0;
    while (i < src.length) {
      const c = src[i];
      if (c === '\\' && i + 1 < src.length && '\\*`[]|'.includes(src[i + 1])) { out += esc(src[i + 1]); i += 2; continue; }
      if (c === '`') {
        const j = src.indexOf('`', i + 1);
        if (j > i) { out += `<code>${esc(src.slice(i + 1, j))}</code>`; i = j + 1; continue; }
      }
      if (c === '*' && src[i + 1] === '*') { out += bold ? '</strong>' : '<strong>'; bold = !bold; i += 2; continue; }
      if (c === '[' && src[i + 1] === '[') {
        const j = src.indexOf(']]', i + 2);
        if (j > i) {
          const inner = src.slice(i + 2, j);
          const bar = inner.indexOf('|');
          const id = (bar < 0 ? inner : inner.slice(0, bar)).trim();
          const label = bar < 0 ? null : inner.slice(bar + 1).trim();
          out += onTerm(id, label);
          i = j + 2;
          continue;
        }
      }
      out += esc(c);
      i += 1;
    }
    if (bold) out += '</strong>';
    return out;
  }
  function md(text, opts = {}) {
    const terms = opts.terms || TERMS;
    return parse(text, (id, label) => {
      const t = terms[id];
      const shown = esc(label || (t ? t.name : id));
      if (!t || opts.noTerms) return shown;
      return `<span class="term" data-term="${esc(id)}" tabindex="0">${shown}</span>`;
    });
  }
  function termRefs(text) {
    const ids = [];
    parse(text, (id) => { ids.push(id); return ''; });
    return ids;
  }

  function quizCommand(data) { return data.quizCommand || `/harness-james:learn-ste quiz ${data.title}`; }
  function frameHtml(data) {
    const opts = { terms: data.terms || {} };
    const m = (t) => md(t, opts);
    const f = FORMATS[data.format] || { no: '?', name: String(data.format) };
    const reason = data.reason && data.reason.text;
    const learn = (data.learn || []).map((t) => `<li>${m(t)}</li>`).join('');
    const recap = data.recap || {};
    const core = (recap.core || []).map((t) => `<li>${m(t)}</li>`).join('');
    const myths = (recap.myths || []).map((x) => `<p><span class="no">✕ ${m(x.claim)}</span><br><span class="fix">${m(x.fix)}</span></p>`).join('');
    const simplified = (recap.simplified || []).map((t) => `<li>${m(t)}</li>`).join('');
    const terms = Object.keys(opts.terms).map((id) => `<li><span class="term" data-term="${esc(id)}" tabindex="0">${esc(opts.terms[id].name)}</span></li>`).join('');
    const sources = (data.sources || []).map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a></li>`).join('');
    const cmd = quizCommand(data);
    const top = `<header class="band" id="viz-band">
<span class="badge" id="viz-badge" data-format="${esc(data.format)}"><b>형식 ${f.no}</b> ${f.name}</span>
<span class="reason" id="viz-reason" data-kind="${esc(data.reason && data.reason.kind)}">${m(reason)}</span>
</header>
<section class="head" id="viz-head" aria-labelledby="viz-title">
<h1 id="viz-title">${esc(data.title)}</h1>
<p class="lead" id="viz-definition">${m(data.definition)}</p>
<div class="learn">
<h2>이 페이지를 보면 알게 되는 것 3가지</h2>
<ol id="viz-learn">${learn}</ol>
</div>
</section>`;
    const bottom = `<section class="summary" id="viz-recap" aria-label="정리">
<div class="panel"><h2>핵심 3줄</h2><ol id="viz-core">${core}</ol></div>
<div class="panel myth" id="viz-myths"><h2>흔한 오해</h2>${myths}</div>
<div class="panel"><h2>이 모형이 단순화한 것</h2><ul id="viz-simplified">${simplified}</ul></div>
</section>
<footer class="foot" id="viz-foot">
<div><h2>용어</h2><ul class="terms" id="viz-terms">${terms}</ul></div>
<div><h2>출처</h2><ul id="viz-sources" data-ste="skip">${sources}</ul></div>
<div><h2>다음 단계</h2>
<div class="next" id="viz-next">
<button type="button" class="btn primary" id="next-step" data-copy="${esc(cmd)}">퀴즈 명령 복사</button>
<input type="text" class="copy-fallback" id="next-step-text" readonly hidden aria-label="복사할 명령">
<span class="copy-msg" id="next-step-msg" aria-live="polite" data-ste="skip"><code>${esc(cmd)}</code></span>
</div>
</div>
</footer>`;
    return { top, bottom };
  }

  function reduced() {
    return !!(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function fmt(x, d = 2) { return x == null || Number.isNaN(Number(x)) ? '—' : Number(x).toFixed(d); }
  function sceneFromHash(hash) {
    const h = hash ?? (typeof location !== 'undefined' ? location.hash : '');
    const r = /^#scene-(\d+)$/.exec(h || '');
    return r ? Number(r[1]) : null;
  }

  const checkFns = [];
  function addChecks(fn) { checkFns.push(fn); }
  function rowOk(row) {
    if (typeof row.ok === 'boolean') return row.ok;
    if (typeof row.want === 'number' && typeof row.got === 'number') return Math.abs(row.want - row.got) <= (row.tol ?? 1e-9);
    return JSON.stringify(row.want) === JSON.stringify(row.got);
  }
  function runChecks() {
    const rows = [];
    const fns = [];
    if (typeof MODEL !== 'undefined' && MODEL && typeof MODEL.checks === 'function') fns.push(['MODEL.checks', () => MODEL.checks()]);
    checkFns.forEach((fn, i) => fns.push([`Viz.addChecks #${i + 1}`, fn]));
    for (const [label, fn] of fns) {
      try {
        for (const row of fn() || []) rows.push({ name: String(row.name), want: row.want, got: row.got, ok: rowOk(row) });
      } catch (e) {
        rows.push({ name: label, want: '오류 없음', got: String((e && e.message) || e), ok: false });
      }
    }
    return rows;
  }

  const chartTip = (() => {
    let el = null;
    function show(html, x, y) {
      if (!el) { el = document.createElement('div'); el.className = 'ctip'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
      el.hidden = false;
      el.innerHTML = html;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      el.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, x + 12))}px`;
      el.style.top = `${y - h - 12 < 8 ? y + 16 : y - h - 12}px`;
    }
    function hide() { if (el) el.hidden = true; }
    if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('scroll', hide, { passive: true });
    return { show, hide };
  })();

  function setupTerms() {
    const tip = document.createElement('div');
    tip.className = 'tip';
    tip.id = 'viz-term-tip';
    tip.setAttribute('role', 'tooltip');
    document.body.appendChild(tip);
    let owner = null;
    function show(el) {
      const t = TERMS[el.dataset.term];
      if (!t) return;
      if (owner && owner !== el) owner.removeAttribute('aria-describedby');
      owner = el;
      tip.innerHTML = `<b>${esc(t.name)}</b><span>${md(t.def, { noTerms: true })}</span>`;
      el.setAttribute('aria-describedby', tip.id);
      tip.style.left = '0px';
      tip.style.top = '0px';
      tip.classList.add('is-on');
      const r = el.getBoundingClientRect();
      const w = tip.offsetWidth;
      const h = tip.offsetHeight;
      const x = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
      const y = r.top - h - 8 < 8 ? r.bottom + 8 : r.top - h - 8;
      tip.style.left = `${x}px`;
      tip.style.top = `${y}px`;
    }
    function hide() {
      if (owner) owner.removeAttribute('aria-describedby');
      owner = null;
      tip.classList.remove('is-on');
    }
    const termOf = (e) => (e.target && e.target.closest ? e.target.closest('.term[data-term]') : null);
    document.addEventListener('mouseover', (e) => { const el = termOf(e); if (el) show(el); });
    document.addEventListener('mouseout', (e) => { const el = termOf(e); if (el && el === owner && !el.contains(e.relatedTarget)) hide(); });
    document.addEventListener('focusin', (e) => { const el = termOf(e); if (el) show(el); });
    document.addEventListener('focusout', (e) => { if (termOf(e) === owner) hide(); });
    document.addEventListener('click', (e) => { const el = termOf(e); if (el) show(el); else hide(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
    window.addEventListener('scroll', hide, { passive: true });
    return { show, hide };
  }

  function setupCopy() {
    const btn = document.getElementById('next-step');
    const out = document.getElementById('next-step-text');
    const msg = document.getElementById('next-step-msg');
    if (!btn || !out || !msg) return;
    btn.addEventListener('click', () => {
      const text = btn.dataset.copy;
      const fallback = () => {
        out.hidden = false;
        out.value = text;
        out.focus();
        out.select();
        msg.textContent = '복사가 막혀 있어요. 위 칸의 글을 선택해 두었어요. 키보드로 복사해요.';
      };
      try {
        if (!navigator.clipboard || !navigator.clipboard.writeText) { fallback(); return; }
        navigator.clipboard.writeText(text).then(() => { out.hidden = true; msg.textContent = `복사했어요: ${text}`; }, fallback);
      } catch (_) {
        fallback();
      }
    });
  }

  const api = {
    FORMATS, esc, md, termRefs, frameHtml, quizCommand, reduced, fmt, sceneFromHash, addChecks, runChecks, chartTip,
    data: null, scenes: [], tip: null,
  };
  api.boot = function boot() {
    const readJson = (id) => { const el = document.getElementById(id); return el ? JSON.parse(el.textContent) : null; };
    const data = readJson('viz-data');
    if (!data) throw new Error('learn-viz: #viz-data가 없어요');
    TERMS = data.terms || {};
    api.data = data;
    api.scenes = readJson('viz-scenes') || [];
    api.tip = setupTerms();
    setupCopy();
    window.__vizCheck = runChecks;
    return data;
  };
  return api;
})();
const DATA = typeof document !== 'undefined' && document.getElementById('viz-data') ? Viz.boot() : null;
/* viz:common-js:end */
