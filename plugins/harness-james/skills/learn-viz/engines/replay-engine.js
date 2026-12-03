/* viz:engine:start replay-engine */
// Replay engine shared by the replay (③) and compare (⑤) templates. It knows nothing about any concept.
// A script is { scenes: [{ id, label, html?, detail?, end }], rate, readout? }.
//   label  plain text (screen reader, dot title)   html  list label markup (defaults to escaped label)
//   detail markup under the list label              end   scene end on the script clock (strictly increasing)
// Scene i spans (end[i-1], end[i]]; its resting state is its end. The engine owns play/pause, step, scrub,
// speed, keyboard (Space, ←, →, Home, End), the scene list ids and #scene-N hashes. No autoplay.
const ReplayEngine = (() => {
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const easeOut = (x) => 1 - Math.pow(1 - clamp01(x), 3);
  // eased progress of a sub-motion that runs from a to b inside a scene's local 0..1
  const seg = (p, a, b) => easeOut((p - a) / (b - a));
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
  const ICON = {
    first: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 3h2v10H2zM14 3v10L5 8z"/></svg>',
    prev: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M12 3v10L4 8z"/></svg>',
    next: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 3v10l8-5z"/></svg>',
    play: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9.5-5.5z"/></svg>',
    pause: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z"/></svg>',
  };
  // control styles travel with the engine so both templates draw the same bar
  const CSS = `
.rp { display: grid; gap: 10px; }
.rp-buttons { display: flex; flex-wrap: wrap; gap: 6px; }
.rp-btn { display: inline-flex; align-items: center; gap: 6px; min-height: 38px; padding: 6px 12px; border-radius: 8px; border: 1px solid var(--border); background: var(--surface); cursor: pointer; font-size: 14px; }
.rp-btn:hover { border-color: var(--muted); }
.rp-btn svg { width: 14px; height: 14px; fill: currentColor; flex: none; }
.rp-play { background: var(--accent); border-color: var(--accent); color: var(--surface); font-weight: 600; min-width: 88px; justify-content: center; }
@media (max-width: 480px) { .rp-buttons { gap: 4px; } .rp-btn { padding: 6px 9px; gap: 4px; } .rp-play { min-width: 0; } }
.rp-track { position: relative; height: 30px; cursor: pointer; touch-action: none; margin-inline: 8px; }
.rp-rail { position: absolute; left: 0; right: 0; top: 13px; height: 4px; border-radius: 2px; background: var(--border); overflow: hidden; }
.rp-fill { height: 100%; width: 0; background: var(--accent); }
.rp-dots { position: absolute; inset: 0; pointer-events: none; }
.rp-dot { position: absolute; top: 10px; width: 10px; height: 10px; margin-left: -5px; border-radius: 50%; background: var(--surface); border: 2px solid var(--muted); }
.rp-dot.is-past { border-color: var(--accent); background: var(--accent); }
.rp-thumb { position: absolute; top: 6px; width: 18px; height: 18px; margin-left: -9px; border-radius: 50%; background: var(--surface); border: 3px solid var(--accent); box-shadow: 0 1px 3px rgba(0,0,0,.25); pointer-events: none; }
.rp-track:focus-visible { outline-offset: 4px; }
.rp-meta { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; }
.rp-readout { font-variant-numeric: tabular-nums; font-size: 14px; color: var(--muted); }
.rp-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rp-list li { border-radius: 8px; padding: 6px 8px; border: 1px solid transparent; scroll-margin-top: 16px; }
.rp-list li.is-current { background: var(--sunk); border-color: var(--border); }
.rp-list li p { margin: 2px 0 0 30px; font-size: 13px; color: var(--muted); }
.rp-scene { display: flex; gap: 8px; align-items: baseline; width: 100%; text-align: left; background: none; border: 0; padding: 0; cursor: pointer; }
.rp-num { flex: none; width: 22px; height: 22px; border-radius: 50%; display: inline-grid; place-items: center; font-size: 12px; font-weight: 700; border: 1px solid var(--border); color: var(--muted); font-variant-numeric: tabular-nums; }
.is-current .rp-num { background: var(--accent); border-color: var(--accent); color: var(--surface); }
.rp-label { font-weight: 600; font-size: 14px; }
.rp-list li:target { outline: 2px solid var(--accent); }`;
  function injectCss() {
    if (typeof document === 'undefined' || document.getElementById('rp-engine-css')) return;
    const el = document.createElement('style');
    el.id = 'rp-engine-css';
    el.textContent = CSS;
    document.head.appendChild(el);
  }
  let uid = 0;

  function listItem(s, i) {
    return `<li id="${esc(s.id)}" data-scene="${i}"><button type="button" class="rp-scene"><span class="rp-num">${i + 1}</span><span class="rp-label">${s.html ?? esc(s.label)}</span></button>${s.detail ? `<p>${s.detail}</p>` : ''}</li>`;
  }

  function mount({ controls, list, render, reducedQuery, keys = true, speeds = [0.5, 1, 2], onScene }) {
    injectCss();
    const name = `rp${++uid}`;
    const rq = reducedQuery !== undefined ? reducedQuery : (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null);
    let script = null, ends = [], total = 1, pos = 0, playing = false, speed = 1, stopAt = null;
    let raf = 0, timer = 0, lastTs = 0, lastIdx = -1;
    const reduced = () => !!(rq && rq.matches);

    controls.classList.add('rp');
    controls.innerHTML = `
      <div class="rp-buttons" role="group" aria-label="재생 조작">
        <button type="button" class="rp-btn" data-rp="first" aria-label="처음으로">${ICON.first}<span>처음</span></button>
        <button type="button" class="rp-btn" data-rp="prev" aria-label="한 칸 뒤로 (← 키)">${ICON.prev}<span>한 칸</span></button>
        <button type="button" class="rp-btn rp-play" data-rp="play" aria-label="재생 (Space 키)" aria-pressed="false">${ICON.play}<span>재생</span></button>
        <button type="button" class="rp-btn" data-rp="next" aria-label="한 칸 앞으로 (→ 키)"><span>한 칸</span>${ICON.next}</button>
      </div>
      <div class="rp-track" role="slider" tabindex="0" aria-label="재생 위치. 끌어서 옮겨요" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
        <div class="rp-rail"><div class="rp-fill"></div></div>
        <div class="rp-dots"></div>
        <div class="rp-thumb"></div>
      </div>
      <div class="rp-meta">
        <span class="rp-readout"></span>
        <fieldset class="rp-speed seg"><legend>빠르기</legend>
          ${speeds.map((v) => `<label><input type="radio" name="${name}-speed" value="${v}"${v === 1 ? ' checked' : ''}><span>${v}×</span></label>`).join('')}
        </fieldset>
      </div>
      <p class="rp-live sr-only" aria-live="polite"></p>`;
    const $ = (s) => controls.querySelector(s);
    const btnPlay = $('[data-rp="play"]'), track = $('.rp-track'), fill = $('.rp-fill'), thumb = $('.rp-thumb');
    const dots = $('.rp-dots'), readout = $('.rp-readout'), live = $('.rp-live');

    const idxAt = (p) => { for (let i = 0; i < ends.length; i++) if (p <= ends[i] + 1e-9) return i; return ends.length - 1; };
    const startOf = (i) => (i > 0 ? ends[i - 1] : 0);
    function state() {
      const idx = idxAt(pos), s = startOf(idx), e = ends[idx];
      return { pos, total, idx, scene: script.scenes[idx], local: e > s ? clamp01((pos - s) / (e - s)) : 1, playing, speed, reduced: reduced(), script };
    }
    function draw(announce) {
      const st = state();
      render(st);
      const f = total ? pos / total : 0;
      fill.style.width = `${f * 100}%`;
      thumb.style.left = `${f * 100}%`;
      track.setAttribute('aria-valuenow', String(Math.round(f * 100)));
      const text = `장면 ${st.idx + 1}/${script.scenes.length}: ${st.scene.label}`;
      track.setAttribute('aria-valuetext', text);
      readout.textContent = script.readout ? script.readout(st) : `장면 ${st.idx + 1}/${script.scenes.length}`;
      const playHtml = playing ? `${ICON.pause}<span>멈춤</span>` : `${ICON.play}<span>재생</span>`;
      if (btnPlay.innerHTML !== playHtml) btnPlay.innerHTML = playHtml;
      btnPlay.setAttribute('aria-label', playing ? '멈춤 (Space 키)' : '재생 (Space 키)');
      btnPlay.setAttribute('aria-pressed', playing ? 'true' : 'false');
      dots.querySelectorAll('.rp-dot').forEach((d, i) => d.classList.toggle('is-past', ends[i] <= pos + 1e-9));
      if (list) list.querySelectorAll('[data-scene]').forEach((li) => {
        const on = Number(li.dataset.scene) === st.idx;
        li.classList.toggle('is-current', on);
        if (on) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
      });
      if (st.idx !== lastIdx) {
        if (announce !== false && !playing) live.textContent = text;
        const prev = lastIdx; lastIdx = st.idx;
        if (onScene) onScene(st, prev);
      }
    }
    function stopLoops() { cancelAnimationFrame(raf); clearTimeout(timer); raf = 0; timer = 0; }
    function halt() { stopLoops(); playing = false; stopAt = null; }
    function pause() { halt(); draw(); }
    function setPos(p, announce) { pos = Math.min(total, Math.max(0, p)); draw(announce); }
    function frame(ts) {
      const dt = Math.min(0.1, (ts - lastTs) / 1000); lastTs = ts;
      let p = pos + dt * script.rate * speed;
      let done = false;
      if (stopAt != null && p >= stopAt) { p = stopAt; done = true; }
      if (p >= total) { p = total; done = true; }
      pos = p;
      if (done) { playing = false; stopAt = null; raf = 0; draw(); return; }
      draw(false);
      raf = requestAnimationFrame(frame);
    }
    // reduced motion: no in-between frames, hop from scene end to scene end
    function hop() {
      const i = idxAt(pos), atEnd = pos >= ends[i] - 1e-9;
      const target = atEnd ? ends[Math.min(i + 1, ends.length - 1)] : ends[i];
      setPos(target);
      if (stopAt != null && pos >= stopAt - 1e-9) return pause();
      if (pos >= total - 1e-9) return pause();
      timer = setTimeout(hop, 1400 / speed);
    }
    function run(to) {
      stopLoops(); playing = true; stopAt = to;
      if (reduced()) { draw(); timer = setTimeout(hop, 0); return; }
      lastTs = performance.now(); draw(); raf = requestAnimationFrame(frame);
    }
    function play() { if (pos >= total - 1e-9) setPos(0, false); run(null); }
    function toggle() { if (playing) pause(); else play(); }
    function next() {
      const i = idxAt(pos), atEnd = pos >= ends[i] - 1e-9;
      if (atEnd && i === ends.length - 1) return pause();
      const target = atEnd ? ends[i + 1] : ends[i];
      if (reduced()) { halt(); setPos(target); return; }
      run(target);
    }
    function prev() {
      halt();
      const i = idxAt(pos), atEnd = pos >= ends[i] - 1e-9;
      setPos(atEnd ? (i > 0 ? ends[i - 1] : 0) : startOf(i));
    }
    function first() { halt(); setPos(0); }
    function goToScene(i) { halt(); setPos(ends[Math.max(0, Math.min(i, ends.length - 1))]); }
    function findScene(id) { return script.scenes.findIndex((s) => s.id === id); }
    // scrub: fraction 0..1 of the whole script. Reduced motion snaps to the nearest scene end.
    function scrubTo(f) {
      halt();
      let p = clamp01(f) * total;
      if (reduced()) p = [0, ...ends].reduce((a, b) => (Math.abs(b - p) < Math.abs(a - p) ? b : a), 0);
      setPos(p, false);
    }

    function buildList() {
      if (list) list.innerHTML = script.scenes.map(listItem).join('');
    }
    function buildDots() {
      dots.innerHTML = ends.map((e, i) => `<span class="rp-dot" style="left:${(e / total) * 100}%" title="${i + 1}. ${esc(script.scenes[i].label)}"></span>`).join('');
    }
    // keep: 'start' (pos 0), 'end' (whole run), or a scene index to land on
    function load(nextScript, keep = 'start') {
      halt();
      script = nextScript; ends = script.scenes.map((s) => s.end); total = ends[ends.length - 1];
      buildList(); buildDots(); lastIdx = -1;
      if (keep === 'end') pos = total;
      else if (typeof keep === 'number') pos = ends[Math.max(0, Math.min(keep, ends.length - 1))];
      else pos = 0;
      draw(false);
    }

    controls.addEventListener('click', (e) => {
      const b = e.target.closest('[data-rp]');
      if (!b) return;
      ({ first, prev, play: toggle, next })[b.dataset.rp]();
    });
    controls.addEventListener('change', (e) => {
      if (e.target.name === `${name}-speed`) { speed = Number(e.target.value); if (playing && !reduced()) lastTs = performance.now(); }
    });
    if (list) list.addEventListener('click', (e) => {
      const li = e.target.closest('[data-scene]');
      if (li && e.target.closest('button')) goToScene(Number(li.dataset.scene));
    });
    const fromX = (x) => { const r = track.getBoundingClientRect(); return r.width ? (x - r.left) / r.width : 0; };
    let dragging = false;
    track.addEventListener('pointerdown', (e) => {
      dragging = true;
      try { track.setPointerCapture(e.pointerId); } catch (_) { /* capture is optional */ }
      scrubTo(fromX(e.clientX)); e.preventDefault(); track.focus();
    });
    track.addEventListener('pointermove', (e) => { if (dragging) scrubTo(fromX(e.clientX)); });
    const endDrag = () => { if (dragging) { dragging = false; draw(); } };
    track.addEventListener('pointerup', endDrag);
    track.addEventListener('pointercancel', endDrag);
    track.addEventListener('keydown', (e) => {
      if (e.key === 'Home') { first(); e.preventDefault(); }
      if (e.key === 'End') { goToScene(ends.length - 1); e.preventDefault(); }
    });
    if (keys) document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target, tag = t && t.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || (t && t.isContentEditable)) return;
      if (e.key === ' ' || e.code === 'Space') {
        if (tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY') return; // the focused control acts on Space itself
        toggle(); e.preventDefault();
      } else if (e.key === 'ArrowRight') { next(); e.preventDefault(); }
      else if (e.key === 'ArrowLeft') { prev(); e.preventDefault(); }
    });
    function fromHash() {
      const id = decodeURIComponent((location.hash || '').slice(1));
      if (!id) return false;
      const i = findScene(id);
      if (i >= 0) { goToScene(i); return true; }
      return false;
    }
    if (rq && rq.addEventListener) rq.addEventListener('change', () => { if (playing) { stopLoops(); run(stopAt); } });

    return {
      load, play, pause, toggle, next, prev, first, goToScene, findScene, fromHash, scrubTo,
      redraw: () => draw(false), state: () => state(), listItem,
    };
  }
  return { mount, seg, easeOut, clamp01, listItem };
})();
/* viz:engine:end replay-engine */
