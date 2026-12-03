// ---- learn-ste quiz page ----
(function () {
  const L = window.QuizLogic;
  const bank = JSON.parse(document.getElementById('bank').textContent);
  const MODE = bank.mode === 'deep' ? 'deep' : 'quiz';
  const STAGES = ['c1', 'c2', 'c3', 'final'].concat(MODE === 'deep' ? ['deep'] : []).concat(['done']);
  const STAGE_LABEL = { c1: '토막 1', c2: '토막 2', c3: '토막 3', final: '마무리 점검', deep: '깊이 학습', done: '결과' };
  const TYPE_LABEL = { ox: 'O/X', choice: '고르기', order: '순서 맞추기', 'find-wrong': '틀린 문장 찾기', number: '숫자 계산', short: '짧은 서술' };
  const LOAD_LIMIT_MS = 10000;
  const LOG_MAX = 300;
  const ANSWER_MAX = 500;
  const DEEP_MAX = 20;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const now = () => Date.now();
  const rand = L.rng((Date.now() ^ 0x5bd1e995) >>> 0);
  const reduced = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const pointMap = new Map(L.allPoints(bank).map((p) => [p.id, p]));
  const chunkOf = (pid) => (pointMap.get(pid) || {}).chunk;

  const S = {
    prog: L.emptyProgress(bank, MODE),
    log: [],
    deepLog: [],
    view: 'learn',
    cur: null,
    used: new Map(),
    reexplained: new Map(),
    walked: new Set(),
    review: null,
  };
  const usedFor = (pid) => { if (!S.used.has(pid)) S.used.set(pid, new Set()); return S.used.get(pid); };

  // ---------- store: db (per-viewer subtree) with local fallback ----------
  const Store = {
    kind: 'none', db: null, uid: null, chain: Promise.resolve(), localKey: 'learn-ste:' + bank.slug,
    // loading: the db record has not been read yet. Nothing is written to db and no answer is taken until it has,
    // so an early answer can never overwrite the saved record.
    loading: true,
    note(text) { $('store-note').textContent = text; },
    busy() { if (!this.loading) return false; this.note('기록을 불러오는 중이에요. 불러온 뒤 다시 눌러요.'); return true; },
    readLocal() { try { const raw = localStorage.getItem(this.localKey); return raw ? JSON.parse(raw) : null; } catch (_) { return null; } },
    writeLocal() { try { localStorage.setItem(this.localKey, JSON.stringify({ prog: S.prog, log: S.log.slice(-50), deep: S.deepLog })); } catch (_) {} },
    async init() {
      try { return await this.load(); } finally { this.loading = false; }
    },
    async load() {
      const local = this.readLocal();
      if (local && local.prog) { S.prog = L.mergeProgress(local.prog, bank); S.log = Array.isArray(local.log) ? local.log : []; S.deepLog = Array.isArray(local.deep) ? local.deep : []; }
      const api = window.claude && typeof window.claude.use === 'function' ? window.claude : null;
      if (!api) { this.kind = 'local'; this.note('이 화면에서는 기록이 이 브라우저에만 남아요.'); return false; }
      let timer;
      const limit = new Promise((res) => { timer = setTimeout(() => res('timeout'), LOAD_LIMIT_MS); });
      try {
        const got = await Promise.race([(async () => {
          const [db, user] = await Promise.all([api.use('db'), api.use('user')]);
          const uid = user ? await user.id() : null;
          if (!db || !uid) return null;
          const col = db.collection('data/users/' + uid);
          const [p, a, d] = await Promise.all([col.doc('progress').get(), col.doc('answers').get(), col.doc('deep').get()]);
          return { db, uid, col, p, a, d };
        })(), limit]);
        clearTimeout(timer);
        if (got === 'timeout') { this.kind = 'local'; this.note('기록 저장소가 답하지 않아요. 이 브라우저에만 남겨요.'); return false; }
        if (!got) { this.kind = 'local'; this.note('로그인하지 않았거나 기록을 쓸 수 없어요. 이 브라우저에만 남겨요.'); return false; }
        this.kind = 'db'; this.col = got.col; this.uid = got.uid;
        if (got.p.exists) S.prog = L.mergeProgress(got.p.data(), bank);
        if (got.a.exists && Array.isArray(got.a.data().items)) S.log = got.a.data().items.slice(-LOG_MAX);
        if (got.d.exists && Array.isArray(got.d.data().explains)) S.deepLog = got.d.data().explains.slice(-DEEP_MAX);
        this.note(got.p.exists ? '기록을 불러왔어요. 이어서 풀어요.' : '기록이 내 계정에 남아요.');
        return true;
      } catch (e) {
        clearTimeout(timer);
        this.kind = 'local'; this.note('기록 저장소를 쓸 수 없어요. 이 브라우저에만 남겨요.');
        return false;
      }
    },
    save(withDeep) {
      S.prog.updatedAt = new Date().toISOString();
      S.prog.bank = (bank.build && bank.build.hash) || null;
      if (this.loading) return Promise.resolve();
      this.writeLocal();
      if (this.kind !== 'db') return Promise.resolve();
      const prog = JSON.parse(JSON.stringify(S.prog));
      const answers = { schema: 'learn-ste.answers/1', items: S.log.slice(-LOG_MAX) };
      const deep = withDeep ? { schema: 'learn-ste.deep/1', explains: S.deepLog.slice(-DEEP_MAX) } : null;
      this.chain = this.chain
        .then(() => this.col.doc('progress').set(prog))
        .then(() => this.col.doc('answers').set(answers))
        .then(() => (deep ? this.col.doc('deep').set(deep) : null))
        .then(() => this.note('기록을 남겼어요.'))
        .catch((e) => {
          const code = e && e.code;
          if (code === 'quota_exceeded') this.note('기록 저장소가 가득 찼어요. 이 브라우저에만 남겨요.');
          else this.note('기록을 남기지 못했어요. 이 브라우저에만 남겨요.');
          if (code === 'invalid_argument' || code === 'revoked' || code === 'not_granted') this.kind = 'local';
        });
      return this.chain;
    },
  };

  function logAnswer(entry) {
    const e = { at: new Date().toISOString(), ...entry };
    if (typeof e.answer === 'string' && e.answer.length > ANSWER_MAX) e.answer = e.answer.slice(0, ANSWER_MAX);
    S.log.push(e);
    if (S.log.length > LOG_MAX) S.log = S.log.slice(-LOG_MAX);
  }

  // ---------- Claude (sample) ----------
  const Claude = {
    off: false,
    async get() {
      if (this.off) return null;
      const api = window.claude && typeof window.claude.use === 'function' ? window.claude : null;
      if (!api) { this.off = true; return null; }
      const s = await api.use('sample');
      if (!s) this.off = true;
      return s;
    },
    async json(prompt) {
      const s = await this.get();
      if (!s) return { ok: false, code: 'none' };
      try { return { ok: true, value: await s.json(prompt, { modelTier: 'default' }) }; } catch (e) {
        const code = (e && e.code) || 'upstream_error';
        if (['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'].includes(code)) this.off = true;
        return { ok: false, code };
      }
    },
  };
  const STYLE = '한국어로 답한다. 문장은 짧게 쓰고, 한 문장에 한 생각만 담는다. 능동으로 쓰고, "-고 있다" 대신 단순 현재를 쓴다. 어려운 말 대신 쉬운 말을 쓴다.';
  function chunkText(upTo) {
    const out = [];
    for (const c of bank.chunks) { out.push(`[${c.title}]\n` + c.body.join('\n')); if (c.id === upTo) break; }
    return out.join('\n\n');
  }
  function claudeFailText(code) {
    if (code === 'rate_limited') return 'Claude가 잠시 쉬어요. 조금 뒤에 단추를 다시 눌러요.';
    if (code === 'none') return 'Claude를 쓸 수 없어요.';
    return 'Claude 답을 받지 못했어요.';
  }

  // ---------- text with glossary terms ----------
  let shownTerms = new Set();
  const terms = (bank.terms || []).slice().sort((a, b) => b.term.length - a.term.length);
  function richText(node, text) {
    let rest = text;
    while (rest) {
      let best = null;
      for (const t of terms) {
        if (shownTerms.has(t.term)) continue;
        const i = rest.indexOf(t.term);
        if (i >= 0 && (!best || i < best.i)) best = { i, t };
      }
      if (!best) { node.append(rest); break; }
      node.append(rest.slice(0, best.i));
      const span = el('span', 'term', best.t.term);
      span.dataset.plain = best.t.plain; span.tabIndex = 0;
      node.append(span);
      shownTerms.add(best.t.term);
      rest = rest.slice(best.i + best.t.term.length);
    }
    return node;
  }
  function setupTips() {
    const tip = el('div', 'tip'); tip.id = 'term-tip'; tip.setAttribute('role', 'tooltip'); document.body.append(tip);
    let owner = null;
    const show = (t) => {
      owner = t; tip.replaceChildren(el('b', null, t.textContent), el('span', null, t.dataset.plain || ''));
      t.setAttribute('aria-describedby', 'term-tip');
      const r = t.getBoundingClientRect();
      tip.style.left = '0px'; tip.style.top = '0px'; tip.classList.add('is-on');
      const w = tip.offsetWidth, h = tip.offsetHeight;
      tip.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
      tip.style.top = (r.top - h - 8 < 8 ? r.bottom + 8 : r.top - h - 8) + 'px';
    };
    const hide = () => { if (owner) owner.removeAttribute('aria-describedby'); owner = null; tip.classList.remove('is-on'); };
    document.addEventListener('mouseover', (e) => { const t = e.target.closest && e.target.closest('.term'); if (t) show(t); });
    document.addEventListener('mouseout', (e) => { if (e.target.closest && e.target.closest('.term')) hide(); });
    document.addEventListener('focusin', (e) => { if (e.target.classList && e.target.classList.contains('term')) show(e.target); });
    document.addEventListener('focusout', hide);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
    window.addEventListener('scroll', hide, { passive: true });
  }

  function copyButton(label, text) {
    const wrap = el('div', 'copy');
    const btn = el('button', 'btn', label); btn.type = 'button';
    const out = el('input', 'copy-fallback'); out.type = 'text'; out.readOnly = true; out.hidden = true; out.setAttribute('aria-label', '복사할 명령');
    const msg = el('span', 'copy-msg', text); msg.setAttribute('aria-live', 'polite');
    btn.addEventListener('click', () => {
      const fallback = () => { out.hidden = false; out.value = text; out.focus(); out.select(); msg.textContent = '복사가 막혀 있어요. 글을 선택해 두었어요. ⌘C(Ctrl+C)로 복사해요.'; };
      try {
        if (!navigator.clipboard || !navigator.clipboard.writeText) return fallback();
        navigator.clipboard.writeText(text).then(() => { out.hidden = true; msg.textContent = '복사했어요: ' + text; }, fallback);
      } catch (_) { fallback(); }
    });
    wrap.append(btn, out, msg);
    return wrap;
  }

  function sceneLink(scene) {
    const v = bank.visual;
    if (!v || !v.url || !scene || !/^https:\/\//.test(v.url) || !/^scene-\d+$/.test(scene)) return null;
    const s = (v.scenes || []).find((x) => x.id === scene);
    const a = el('a', null, '그림으로 다시 보기' + (s && s.title ? ': ' + s.title : ''));
    a.href = v.url + '#' + scene; a.target = '_blank'; a.rel = 'noopener';
    return a;
  }

  // ---------- static parts ----------
  function renderStatic() {
    $('concept-title').textContent = bank.title;
    richText($('concept-def'), bank.definition || '');
    const ol = $('concept-learn'); ol.replaceChildren(...(bank.learn || []).map((t) => el('li', null, t)));
    const tbox = $('terms');
    tbox.replaceChildren(...(bank.terms || []).map((t) => { const li = el('li'); const s = el('span', 'term', t.term); s.dataset.plain = t.plain; s.tabIndex = 0; li.append(s); return li; }));
    $('sources').replaceChildren(...(bank.sources || []).filter((s) => /^https:\/\//.test(s.url)).map((s) => {
      const li = el('li'); const a = el('a', null, s.label); a.href = s.url; a.target = '_blank'; a.rel = 'noopener'; li.append(a); return li;
    }));
    const next = $('next-steps'); next.replaceChildren();
    if (MODE === 'quiz') next.append(copyButton('깊이 학습 명령 복사', '/harness-james:learn-ste deep ' + bank.title));
    next.append(copyButton('복습 명령 복사', '/harness-james:learn-ste review'));
    if (!bank.visual || !bank.visual.url) next.append(copyButton('그림 페이지 명령 복사', '/harness-james:learn-viz ' + bank.title));
    else { const a = el('a', null, '이 개념의 그림 페이지 열기'); a.href = bank.visual.url; a.target = '_blank'; a.rel = 'noopener'; next.append(a); }
  }

  function renderProgress() {
    const c = L.counts(S.prog, bank);
    $('learned-n').textContent = c.learned; $('learned-total').textContent = c.total;
    const m = $('meter'); m.setAttribute('aria-valuemax', c.total); m.setAttribute('aria-valuenow', c.learned);
    $('meter-fill').style.width = (c.total ? (100 * c.learned) / c.total : 0) + '%';
    const stage = S.prog.resume.stage;
    const idx = STAGES.indexOf(stage);
    $('stages').replaceChildren(...STAGES.map((s, i) => {
      const li = el('li', null, STAGE_LABEL[s]);
      if (S.view === 'learn' && s === stage) { li.classList.add('is-current'); li.setAttribute('aria-current', 'step'); }
      else if (i < idx) li.classList.add('is-done');
      return li;
    }));
    $('stage-note').textContent = S.view === 'review' ? '복습 모드예요. 다시 공부했던 점 가운데 아직 확인하지 않은 점을 물어요.' : '점수는 없어요. 모든 점을 익힐 때까지 이어 가요.';
    $('badge').firstChild.textContent = S.view === 'review' ? '복습' : (MODE === 'deep' ? '깊이 학습' : '퀴즈');
    const t = $('mode-toggle'); t.setAttribute('aria-pressed', String(S.view === 'review')); t.textContent = S.view === 'review' ? '학습으로 돌아가기' : '복습 모드';
  }

  function chunkCard(c, open) {
    const d = el('details', 'panel chunk'); d.id = 'chunk-' + c.id; d.open = open;
    const sm = el('summary');
    sm.append(el('span', 'num', STAGE_LABEL[c.id] || c.id), el('h2', null, c.title));
    d.append(sm);
    const body = el('div', 'chunk-body');
    for (const s of c.body) body.append(richText(el('p'), s));
    const pts = el('ul', 'points'); pts.setAttribute('aria-label', '이 토막의 점');
    for (const p of c.points) {
      const st = (S.prog.points[p.id] || {}).status || 'new';
      const li = el('li', 'pt is-' + st, p.label);
      li.title = st === 'learned' ? '익힘' : st === 'learning' ? '익히는 중' : '아직';
      li.append(el('span', 'sr-only', st === 'learned' ? ' (익힘)' : st === 'learning' ? ' (익히는 중)' : ' (아직)'));
      pts.append(li);
    }
    body.append(pts);
    d.append(body);
    return d;
  }

  // ---------- main render ----------
  function render() {
    shownTerms = new Set();
    renderProgress();
    const main = $('stage'); main.replaceChildren();
    $('summary').replaceChildren();
    if (S.view === 'review') return renderReview(main);
    const stage = S.prog.resume.stage;
    const ci = ['c1', 'c2', 'c3'].indexOf(stage);
    const openUpTo = ci === -1 ? 3 : ci + 1;
    bank.chunks.forEach((c, i) => { if (i < openUpTo) main.append(chunkCard(c, i === ci)); });
    if (ci >= 0) return renderChunkStage(main, bank.chunks[ci]);
    if (stage === 'final') return renderFinal(main);
    if (stage === 'deep') return renderDeep(main);
    return renderDone(main);
  }

  function goStage(stage) {
    S.prog.resume.stage = stage; S.prog.resume.qid = null; S.cur = null;
    if (stage === 'done' && !S.prog.doneAt) S.prog.doneAt = new Date().toISOString();
    Store.save();
    render();
    const target = stage.startsWith('c') ? $('chunk-' + stage) : $('stage');
    if (target) { target.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }); (target.querySelector('summary') || target).focus({ preventScroll: true }); }
  }
  function nextStage() { const i = STAGES.indexOf(S.prog.resume.stage); goStage(STAGES[Math.min(i + 1, STAGES.length - 1)]); }

  function renderChunkStage(main, chunk) {
    const pending = chunk.points.filter((p) => (S.prog.points[p.id] || {}).status !== 'learned');
    if (!pending.length && !(S.cur && S.cur.locked)) {
      const box = el('section', 'panel qcard fade-in');
      box.append(el('h2', null, `${STAGE_LABEL[chunk.id]}의 점을 모두 익혔어요.`));
      const row = el('div', 'btn-row');
      const b = el('button', 'btn primary', '다음으로'); b.type = 'button'; b.addEventListener('click', nextStage);
      row.append(b); box.append(row); main.append(box);
      return;
    }
    if (!S.cur || S.cur.stage !== chunk.id) startPoint(pending[0].id, chunk.id);
    main.append(questionCard());
  }

  // ---------- question selection ----------
  function startPoint(pid, stage) {
    const prepared = L.pickPrepared(bank, pid, usedFor(pid));
    if (prepared) { setCur(prepared.q, pid, stage, prepared.origin); return; }
    const like = L.questionsFor(bank, pid)[0];
    if (like && !Claude.off) {
      S.cur = { stage, pid, loading: true, locked: true };
      makeTwin(like).then((made) => {
        if (!S.cur || !S.cur.loading || S.cur.pid !== pid) return;
        if (made) setCur(made, pid, stage, 'claude'); else cyclePoint(pid, stage);
        renderAndFocus();
      });
      return;
    }
    cyclePoint(pid, stage);
  }
  function cyclePoint(pid, stage) {
    const all = L.allSurfaces(bank, pid);
    const pick = all[Math.floor(rand() * all.length)];
    setCur(L.shuffleQuestion(pick, rand), pid, stage, 'cycle');
  }
  function setCur(q, pid, stage, origin) {
    if (q.id) usedFor(pid).add(q.id);
    S.cur = { q, pid, stage, origin, hints: 0, phase: 'ask', locked: true, orderNow: q.type === 'order' ? q.options.map((_, i) => i) : null };
    S.prog.resume.qid = q.id || null;
  }

  async function makeTwin(like) {
    const ex = { prompt: like.prompt, options: like.options, answer: like.answer, why: like.why, scenario: like.scenario };
    const shape = {
      ox: '{"prompt": "...", "answer": true, "why": "..."}',
      choice: '{"scenario": "(없으면 빼기)", "prompt": "...", "options": ["...", "..."], "answer": 0, "why": "...", "misses": {"1": "이 보기가 어긋난 곳"}}',
      'find-wrong': '{"prompt": "...", "options": ["문장", "문장", "문장"], "answer": 2, "why": "...", "misses": {}}',
      order: '{"prompt": "...", "options": ["단계", "단계", "단계"], "answer": [2, 0, 1], "why": "..."}  (answer = options 번호를 맞는 순서로 늘어놓은 배열)',
      number: '{"prompt": "...", "answer": 4, "unit": "초", "tolerance": 0, "why": "..."}',
      short: '{"prompt": "...", "answer": "모범 답", "rubric": ["꼭 들어갈 생각", "..."], "why": "..."}',
    }[like.type];
    const prompt = [
      '너는 학습 퀴즈의 쌍둥이 문제를 만든다. 아래 본 문제와 같은 점을 같은 종류로 묻되, 겉모양(상황, 숫자, 낱말, 보기 순서)만 바꾼다.',
      '정답은 아래 학습 글만으로 알 수 있어야 한다. 학습 글에 없는 사실을 쓰지 않는다.', STYLE,
      '학습 글:\n' + chunkText(chunkOf(like.point)),
      '겨누는 점: ' + ((pointMap.get(like.point) || {}).label || ''),
      '문제 종류: ' + like.type,
      '본 문제(JSON): ' + JSON.stringify(ex),
      'JSON 하나만 답한다. 꼴: ' + shape,
    ].join('\n\n');
    const r = await Claude.json(prompt);
    if (!r.ok) return null;
    const q = L.validateGenerated(r.value, like);
    if (!q) return null;
    return { ...q, id: null, evidence: like.evidence, hints: like.hints, reexplain: like.reexplain, walkthrough: like.walkthrough, parentId: like.id };
  }

  // ---------- question card ----------
  function questionCard() {
    const cur = S.cur;
    const card = el('section', 'panel qcard fade-in'); card.id = 'qcard';
    if (cur.loading) { card.append(el('p', 'busy', 'Claude가 새 쌍둥이 문제를 만들어요.')); return card; }
    const q = cur.q;
    const head = el('div', 'qhead');
    const h = el('h2', null, (pointMap.get(cur.pid) || {}).label || '문제'); h.tabIndex = -1; h.id = 'qtitle';
    const kind = el('span', 'qkind', TYPE_LABEL[q.type] + (cur.origin === 'main' ? '' : ' · 쌍둥이 문제'));
    head.append(h, kind); card.append(head);
    if (q.scenario) card.append(el('p', 'scenario', q.scenario));
    const form = el('form'); form.noValidate = true;
    form.append(el('p', 'qprompt', q.prompt));
    const input = answerInput(q, cur);
    form.append(input.node);
    const row = el('div', 'btn-row');
    const submit = el('button', 'btn primary', '답 내기'); submit.type = 'submit';
    const hintBtn = el('button', 'btn', `힌트 (${cur.hints}/3)`); hintBtn.type = 'button';
    hintBtn.disabled = cur.hints >= 3 || cur.phase !== 'ask' || !(q.hints && q.hints.length);
    row.append(submit, hintBtn);
    if (cur.phase !== 'ask') { submit.disabled = true; input.lock(); }
    form.append(row);
    const hints = el('div', 'hints'); hints.setAttribute('aria-live', 'polite');
    if (cur.hints) { const ol = el('ol'); (q.hints || []).slice(0, cur.hints).forEach((t) => ol.append(el('li', null, t))); hints.append(ol); }
    form.append(hints);
    hintBtn.addEventListener('click', () => {
      if (Store.busy()) return;
      cur.hints = Math.min(3, cur.hints + 1);
      if (cur.hints === 3 && !cur.hint3) { cur.hint3 = true; L.applyHint3(S.prog, cur.pid, now()); Store.save(); }
      render(); const nb = document.querySelector('#qcard .hints li:last-child'); if (nb) { nb.tabIndex = -1; nb.focus(); }
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (cur.phase !== 'ask' || Store.busy()) return;
      const val = input.value();
      if (val == null) { input.complain(); return; }
      onAnswer(val);
    });
    card.append(form);
    if (cur.feedback) card.append(cur.feedback());
    return card;
  }

  function answerInput(q, cur) {
    const name = 'q-' + Math.floor(rand() * 1e9);
    const msg = el('p', 'small muted'); msg.setAttribute('aria-live', 'polite');
    const radios = (items, cls) => {
      const fs = el('fieldset', cls || 'opts'); fs.append(el('legend', null, '보기'));
      items.forEach((txt, i) => {
        const lab = el('label', 'opt'); const r = el('input'); r.type = 'radio'; r.name = name; r.value = String(i);
        if (cur.picked != null && String(cur.picked) === String(i)) r.checked = true;
        if (cur.phase !== 'ask' && cur.mark) { if (cur.mark.right === i) lab.classList.add('is-right'); if (cur.mark.wrong === i) lab.classList.add('is-wrong'); }
        lab.append(r, el('span', null, txt)); fs.append(lab);
      });
      fs.addEventListener('change', (e) => { if (e.target.name === name) cur.picked = e.target.value; });
      fs.append(msg);
      return fs;
    };
    if (q.type === 'ox') {
      const node = radios(['O 맞다', 'X 아니다'], 'opts ox');
      return { node, value: () => { const c = node.querySelector('input:checked'); if (!c) return null; cur.picked = c.value; return c.value === '0'; },
        lock: () => node.querySelectorAll('input').forEach((i) => { i.disabled = true; }), complain: () => { msg.textContent = 'O나 X를 골라요.'; } };
    }
    if (q.type === 'choice' || q.type === 'find-wrong') {
      const node = radios(q.options);
      return { node, value: () => { const c = node.querySelector('input:checked'); if (!c) return null; cur.picked = c.value; return Number(c.value); },
        lock: () => node.querySelectorAll('input').forEach((i) => { i.disabled = true; }), complain: () => { msg.textContent = '보기 하나를 골라요.'; } };
    }
    if (q.type === 'order') {
      const box = el('div');
      const ol = el('ol', 'order'); ol.setAttribute('aria-label', '단계 순서. 위아래 단추로 옮겨요.');
      const draw = (focusIdx, dir) => {
        ol.replaceChildren();
        cur.orderNow.forEach((opt, pos) => {
          const li = el('li'); if (pos === focusIdx) li.classList.add('is-moved');
          li.append(el('span', 'pos', String(pos + 1)), el('span', 'txt', q.options[opt]));
          const up = el('button', 'btn mv', '▲'); up.type = 'button'; up.setAttribute('aria-label', `${pos + 1}번째를 위로`); up.disabled = pos === 0 || cur.phase !== 'ask';
          const dn = el('button', 'btn mv', '▼'); dn.type = 'button'; dn.setAttribute('aria-label', `${pos + 1}번째를 아래로`); dn.disabled = pos === cur.orderNow.length - 1 || cur.phase !== 'ask';
          up.addEventListener('click', () => move(pos, -1)); dn.addEventListener('click', () => move(pos, 1));
          li.append(up, dn); ol.append(li);
        });
        if (focusIdx != null) { const b = ol.children[focusIdx].querySelectorAll('button')[dir < 0 ? 0 : 1]; (b && !b.disabled ? b : ol.children[focusIdx].querySelector('button:not([disabled])') || ol).focus(); }
      };
      const move = (pos, d) => { const a = cur.orderNow; const j = pos + d; if (j < 0 || j >= a.length) return; [a[pos], a[j]] = [a[j], a[pos]]; msg.textContent = `${j + 1}번째로 옮겼어요.`; draw(j, d); };
      draw();
      box.append(ol, msg);
      return { node: box, value: () => cur.orderNow.slice(), lock: () => {}, complain: () => {} };
    }
    if (q.type === 'number') {
      const wrap = el('div', 'numin');
      const inp = el('input'); inp.type = 'text'; inp.inputMode = 'decimal'; inp.autocomplete = 'off'; inp.setAttribute('aria-label', '답(숫자)');
      if (cur.picked != null) inp.value = cur.picked;
      inp.addEventListener('input', () => { cur.picked = inp.value; });
      wrap.append(inp); if (q.unit) wrap.append(el('span', null, q.unit));
      const box = el('div'); box.append(wrap, msg);
      return { node: box, value: () => { const v = inp.value.trim(); if (!v || Number.isNaN(L.parseNum(v))) return null; cur.picked = v; return v; },
        lock: () => { inp.disabled = true; }, complain: () => { msg.textContent = '숫자로 적어요. 예: 4 또는 2.5'; inp.focus(); } };
    }
    const ta = el('textarea'); ta.setAttribute('aria-label', '내 답'); ta.rows = 4; ta.maxLength = 1200;
    if (cur.picked != null) ta.value = cur.picked;
    ta.addEventListener('input', () => { cur.picked = ta.value; });
    const box = el('div'); box.append(ta, msg);
    return { node: box, value: () => { const v = ta.value.trim(); if (v.length < 5) return null; cur.picked = v; return v; },
      lock: () => { ta.readOnly = true; }, complain: () => { msg.textContent = '한두 문장으로 적어요.'; ta.focus(); } };
  }

  // ---------- answering ----------
  async function onAnswer(val) {
    const cur = S.cur; const q = cur.q;
    if (q.type === 'short') return gradeShort(val);
    const g = L.grade(q, val);
    cur.mark = (q.type === 'choice' || q.type === 'find-wrong' || q.type === 'ox')
      ? { right: q.type === 'ox' ? (q.answer ? 0 : 1) : q.answer, wrong: g.correct ? null : Number(cur.picked) } : null;
    finish(g.correct, { grader: 'page', answer: Array.isArray(val) ? val.join(',') : String(val), miss: missText(q, g) });
  }

  function missText(q, g) {
    if (g.correct) return '';
    if (q.type === 'choice' || q.type === 'find-wrong') return (q.misses && q.misses[g.picked]) || '';
    if (q.type === 'order' && g.firstWrong >= 0) return `${g.firstWrong + 1}번째 단계부터 순서가 어긋났어요.`;
    if (q.type === 'number') return g.invalid ? '숫자로 읽을 수 없어요.' : '계산한 값이 달라요.';
    return '';
  }

  async function gradeShort(text) {
    const cur = S.cur; const q = cur.q;
    cur.phase = 'grading';
    cur.feedback = () => el('p', 'busy', 'Claude가 답을 읽어요.');
    render();
    const prompt = [
      '너는 학습 퀴즈의 짧은 서술 답을 채점한다. 아래 채점 기준의 생각이 모두 들어 있고 틀린 말이 없으면 correct는 true다.',
      '맞춤법과 말투는 보지 않는다. 뜻만 본다.', STYLE,
      '학습 글:\n' + chunkText(chunkOf(q.point)),
      '문제: ' + q.prompt,
      '모범 답: ' + q.answer,
      '채점 기준(꼭 들어갈 생각): ' + JSON.stringify(q.rubric || []),
      '학습자 답: ' + text.slice(0, 1200),
      'JSON 하나만 답한다. 꼴: {"correct": true, "missing": ["빠진 생각"], "wrong": ["틀린 말"], "feedback": "한두 문장"}',
    ].join('\n\n');
    const r = await Claude.json(prompt);
    if (r.ok && r.value && typeof r.value.correct === 'boolean') {
      const v = r.value;
      const list = [].concat(Array.isArray(v.missing) ? v.missing.map((m) => '빠진 생각: ' + m) : [], Array.isArray(v.wrong) ? v.wrong.map((m) => '틀린 말: ' + m) : []);
      finish(v.correct, { grader: 'claude', answer: text, miss: [typeof v.feedback === 'string' ? v.feedback : ''].concat(list).filter(Boolean).join('\n') });
      return;
    }
    cur.phase = 'self';
    cur.feedback = () => selfCheck(q, r.ok ? '' : claudeFailText(r.code), text);
    render();
  }

  function selfCheck(q, note, text) {
    const box = el('div', 'fb fade-in');
    box.append(el('p', 'fb-title', '모범 답과 비교해 스스로 점검해요.'));
    if (note) box.append(el('p', 'small muted', note));
    const ev = el('p', 'ev'); ev.append(el('b', null, '모범 답'), document.createTextNode(String(q.answer))); box.append(ev);
    if (q.rubric && q.rubric.length) { box.append(el('p', 'small', '내 답에 이 생각이 다 들어 있나요?')); const ul = el('ul', 'check'); q.rubric.forEach((r) => ul.append(el('li', null, r))); box.append(ul); }
    const row = el('div', 'btn-row');
    const yes = el('button', 'btn primary', '다 들어 있어요'); yes.type = 'button';
    const no = el('button', 'btn', '빠진 게 있어요'); no.type = 'button';
    yes.addEventListener('click', () => finish(true, { grader: 'self', answer: text, miss: '' }));
    no.addEventListener('click', () => finish(false, { grader: 'self', answer: text, miss: '' }));
    row.append(yes, no); box.append(row);
    setTimeout(() => yes.focus(), 0);
    return box;
  }

  function finish(correct, info) {
    const cur = S.cur; const q = cur.q;
    const stage = S.view === 'review' ? 'review' : cur.stage;
    const res = L.applyAnswer(S.prog, cur.pid, correct, stage, now(), { hints: cur.hints });
    logAnswer({ qid: q.id || (q.parentId ? q.parentId + '~gen' : null), point: cur.pid, stage, correct, answer: info.answer, hints: cur.hints, grader: info.grader });
    cur.phase = correct ? 'right' : 'wrong';
    cur.miss = info.miss;
    cur.feedback = () => feedback(correct, res);
    Store.save();
    render();
    const fb = document.querySelector('#qcard .fb'); if (fb) { fb.tabIndex = -1; fb.focus({ preventScroll: false }); }
  }

  function feedback(correct, res) {
    const cur = S.cur; const q = cur.q;
    const box = el('div', 'fb fade-in ' + (correct ? 'ok' : 'no'));
    const title = el('p', 'fb-title'); title.append(el('span', 'mk ' + (correct ? 'mk-ok' : 'mk-fail')), document.createTextNode(correct ? '맞았어요.' : '아직이에요.'));
    box.append(title);
    if (correct) {
      if (q.why) box.append(el('p', null, q.why));
      if (res && res.confirmed) box.append(el('p', 'small muted', '이 점은 복습에서 확인했어요.'));
      else if (S.view === 'review' && cur.hints >= 3) box.append(el('p', 'small muted', '힌트 3칸째를 열어서 이 점은 복습할 점으로 남아요.'));
    } else {
      if (cur.miss) cur.miss.split('\n').forEach((t) => box.append(el('p', null, t)));
      if (q.evidence) { const ev = el('p', 'ev'); ev.append(el('b', null, '학습 글의 이 문장을 다시 봐요'), document.createTextNode(q.evidence)); box.append(ev); }
    }
    const row = el('div', 'btn-row');
    if (correct) {
      const b = el('button', 'btn primary', '다음'); b.type = 'button'; b.addEventListener('click', afterRight); row.append(b);
      box.append(row);
      return box;
    }
    const pstate = S.prog.points[cur.pid] || {};
    const needWalk = (res.becameStuck || pstate.wrong >= 2) && !S.walked.has(cur.pid) && S.view !== 'review';
    if (needWalk) box.append(walkthrough(q));
    else box.append(reexplain(q));
    if (needWalk) S.walked.add(cur.pid);
    const b = el('button', 'btn primary', '쌍둥이 문제로 다시 풀기'); b.type = 'button';
    b.addEventListener('click', () => { const pid = cur.pid; const st = cur.stage; S.cur = null; retryPoint(pid, st); });
    row.append(b); box.append(row);
    return box;
  }

  function walkthrough(q) {
    const box = el('div', 'reex');
    box.append(el('b', null, '같은 점에서 두 번 막혔어요. 풀이를 한 단계씩 같이 봐요. 이 점은 마무리 점검에서 한 번 더 물어요.'));
    const steps = (q.walkthrough && q.walkthrough.length ? q.walkthrough : [].concat(q.hints || [], q.evidence ? [q.evidence] : []));
    const ol = el('ol', 'walk'); box.append(ol);
    let shown = 0;
    const more = el('button', 'btn', '다음 단계 보기'); more.type = 'button';
    const step = () => { if (shown < steps.length) { const li = el('li', null, steps[shown++]); li.tabIndex = -1; ol.append(li); li.focus(); } if (shown >= steps.length) more.hidden = true; };
    more.addEventListener('click', step);
    step();
    box.append(more);
    return box;
  }

  function reexplain(q) {
    const box = el('div', 'reex');
    const times = S.reexplained.get(S.cur.pid) || 0;
    S.reexplained.set(S.cur.pid, times + 1);
    const r = q.reexplain || {};
    const via = { analogy: '비유로 다시', example: '예로 다시', scene: '그림으로 다시' }[r.via] || '다른 길로 다시';
    box.append(el('b', null, via + ' 설명해요'));
    if (r.text) box.append(el('p', null, r.text));
    const link = sceneLink(r.scene); if (link) { const p = el('p'); p.append(link); box.append(p); }
    if (times >= 1 && !Claude.off) {
      const more = el('button', 'btn', 'Claude에게 다른 설명 받기'); more.type = 'button';
      const out = el('div'); out.setAttribute('aria-live', 'polite');
      more.addEventListener('click', async () => {
        more.disabled = true; out.replaceChildren(el('p', 'busy', 'Claude가 설명을 써요.'));
        const prompt = [
          '학습자가 같은 점을 또 틀렸다. 이 점 하나만, 앞의 설명과 다른 길(새 비유나 새 예)로 3~4문장으로 다시 설명한다. 정답을 그대로 말하지 않는다.', STYLE,
          '학습 글:\n' + chunkText(chunkOf(q.point)),
          '점: ' + ((pointMap.get(q.point) || {}).label || ''),
          '앞의 설명: ' + (r.text || ''),
          '학습자가 고른 답: ' + String(S.cur && S.cur.picked),
          'JSON 하나만 답한다. 꼴: {"text": "설명"}',
        ].join('\n\n');
        const res = await Claude.json(prompt);
        if (res.ok && res.value && typeof res.value.text === 'string') out.replaceChildren(el('p', null, res.value.text.slice(0, 1200)));
        else { out.replaceChildren(el('p', 'small muted', claudeFailText(res.code))); more.disabled = res.code !== 'rate_limited'; }
      });
      box.append(more, out);
    }
    return box;
  }

  function retryPoint(pid, stage) {
    if (S.view === 'review') { reviewAsk(pid, true); return; }
    startPoint(pid, stage);
    render();
    focusQuestion();
  }
  function focusQuestion() { const h = $('qtitle'); if (h) { h.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }); h.focus({ preventScroll: true }); } }

  function afterRight() {
    const cur = S.cur;
    if (S.view === 'review') { S.review.queue.shift(); S.cur = null; renderAndFocus(); return; }
    if (cur.stage === 'final' && S.finalKey) { S.prog.resume.finalDone.push(S.finalKey); S.finalKey = null; Store.save(); }
    S.cur = null;
    renderAndFocus();
  }
  function renderAndFocus() { render(); focusQuestion(); }

  // ---------- final check ----------
  function renderFinal(main) {
    const queue = L.finalQueue(S.prog, bank);
    const intro = el('section', 'panel');
    intro.append(el('h2', null, '마무리 점검'));
    intro.append(el('p', 'muted', queue.length ? `두 번 막혔던 점과 토막을 넘나드는 문제를 ${queue.length}개 더 물어요.` : '더 물을 것이 없어요.'));
    main.append(intro);
    if (!queue.length && !(S.cur && S.cur.stage === 'final')) {
      const row = el('div', 'btn-row'); const b = el('button', 'btn primary', MODE === 'deep' ? '깊이 학습으로' : '결과 보기'); b.type = 'button'; b.addEventListener('click', nextStage); row.append(b); intro.append(row);
      return;
    }
    if (!S.cur || S.cur.stage !== 'final') {
      const item = queue[0];
      S.finalKey = item.key;
      if (item.kind === 'question') setCur(item.q, item.point, 'final', 'main');
      else startPoint(item.point, 'final');
    }
    main.append(questionCard());
  }

  // ---------- review (#review) ----------
  // On request only (D16): asks restudied points not yet confirmed. 'again' re-asks every restudied point.
  function renderReview(main) {
    if (!S.review) {
      const open = L.reviewPoints(S.prog);
      S.review = { queue: open.slice(), again: false, total: open.length };
    }
    const r = S.review;
    const box = el('section', 'panel');
    box.append(el('h2', null, '복습'));
    const restudied = L.restudiedPoints(S.prog);
    if (!S.prog.updatedAt && !restudied.length) {
      box.append(el('p', null, '이 계정이나 이 브라우저에 푼 기록이 없어요. 처음부터 풀어요.'));
      const b = el('button', 'btn primary', '학습으로 가기'); b.type = 'button'; b.addEventListener('click', () => setView('learn')); box.append(b);
      main.append(box); return;
    }
    if (!r.queue.length && !S.cur) {
      const left = L.reviewPoints(S.prog).length;
      if (r.total) box.append(el('p', null, `${r.again ? '다시 풀기' : '복습'}에서 점 ${r.total}개를 다 풀었어요.`));
      if (left) box.append(el('p', null, `아직 확인하지 않은 점이 ${left}개 남았어요. 복습에서 틀린 점은 다시 공부한 뒤 복습할 점으로 남아요.`));
      else if (restudied.length) box.append(el('p', null, '복습할 점이 없어요. 다시 공부했던 점은 모두 복습에서 확인했어요.'));
      else box.append(el('p', null, '복습할 점이 없어요. 다시 공부한 점이 없어요.'));
      const row = el('div', 'btn-row');
      if (left) {
        const b = el('button', 'btn', `복습할 점 ${left}개 풀기`); b.type = 'button';
        b.addEventListener('click', () => { S.review = null; renderAndFocus(); });
        row.append(b);
      }
      if (restudied.length) {
        const b = el('button', 'btn', `다시 공부했던 점 ${restudied.length}개 전체 다시 풀기`); b.type = 'button';
        b.addEventListener('click', () => { S.review = { queue: restudied.slice(), again: true, total: restudied.length }; renderAndFocus(); });
        row.append(b);
      }
      const back = el('button', 'btn primary', '학습으로 돌아가기'); back.type = 'button'; back.addEventListener('click', () => setView('learn')); row.append(back);
      box.append(row);
      main.append(box); main.append(resultTable()); return;
    }
    box.append(el('p', 'muted', r.again ? `다시 풀기: 남은 점 ${r.queue.length}개 / ${r.total}개` : `복습할 점: 남은 ${r.queue.length}개 / ${r.total}개`));
    main.append(box);
    if (!S.cur) reviewAsk(r.queue[0], false);
    if (S.cur) {
      const c = bank.chunks.find((x) => x.id === chunkOf(S.cur.pid));
      if (c && S.cur.phase === 'wrong') main.append(chunkCard(c, true));
      main.append(questionCard());
    }
  }
  function reviewAsk(pid, rerender) {
    const surfaces = L.allSurfaces(bank, pid);
    const twins = surfaces.filter((s) => s.parentId);
    const pool = twins.length ? twins : surfaces;
    const pick = pool[Math.floor(rand() * pool.length)];
    S.cur = { q: L.shuffleQuestion(pick, rand), pid, stage: 'review', origin: 'twin', hints: 0, phase: 'ask', locked: true };
    if (S.cur.q.type === 'order') S.cur.orderNow = S.cur.q.options.map((_, i) => i);
    if (rerender) renderAndFocus();
  }
  function setView(v) {
    S.view = v; S.cur = null; S.review = null;
    const want = v === 'review' ? '#review' : '';
    if ((location.hash || '') !== want) { try { history.replaceState(null, '', want || location.pathname + location.search); } catch (_) { location.hash = want; } }
    renderAndFocus();
  }

  // ---------- done ----------
  function resultTable() {
    const wrap = el('section', 'panel'); wrap.append(el('h2', null, '점마다 익힌 기록'));
    const sc = el('div', 'table-scroll'); const t = el('table', 'rtable');
    const hd = el('tr'); ['점', '상태', '시도', '다시 공부', '복습'].forEach((h) => hd.append(el('th', null, h)));
    const thead = el('thead'); thead.append(hd); t.append(thead);
    const tb = el('tbody');
    for (const p of L.allPoints(bank)) {
      const s = S.prog.points[p.id] || L.newPoint();
      const tr = el('tr');
      const st = s.status === 'learned' ? '익힘' : s.status === 'learning' ? '익히는 중' : '아직';
      const nr = { none: '없음', open: '확인 전', confirmed: '확인함' }[L.reviewState(s)];
      [p.label, st, String(s.attempts), String(s.restudies), nr].forEach((v) => tr.append(el('td', null, v)));
      tb.append(tr);
    }
    t.append(tb); sc.append(t); wrap.append(sc);
    return wrap;
  }
  function renderDone(main) {
    const c = L.counts(S.prog, bank);
    const box = el('section', 'panel result fade-in');
    const h = el('h2', null, `모든 점을 익혔어요 (${c.learned}/${c.total}).`); box.append(h);
    const due = L.reviewPoints(S.prog).length;
    const restudied = L.restudiedPoints(S.prog).length;
    box.append(el('p', null, due ? `복습할 점이 ${due}개예요. 다시 공부했던 점이에요.` : restudied ? '복습할 점이 없어요. 다시 공부했던 점은 모두 복습에서 확인했어요.' : '다시 공부한 점이 없어요. 복습할 점도 없어요.'));
    if (due) box.append(el('p', 'muted', "복습하고 싶을 때 '복습 모드'를 누르거나 대화에서 /harness-james:learn-ste review를 부르면 돼요."));
    const row = el('div', 'btn-row');
    const again = el('button', 'btn', '처음부터 다시 보기'); again.type = 'button';
    again.addEventListener('click', () => { S.used.clear(); goStage('c1'); });
    row.append(again);
    if (due || restudied) { const rv = el('button', 'btn', '복습 모드 열기'); rv.type = 'button'; rv.addEventListener('click', () => setView('review')); row.append(rv); }
    box.append(row);
    main.append(box, resultTable());
    renderRecap();
  }
  function renderRecap() {
    const r = bank.recap; if (!r) return;
    const sum = $('summary');
    if (r.core && r.core.length) { const p = el('div', 'panel'); p.append(el('h2', null, '핵심')); const ul = el('ul'); r.core.forEach((t) => ul.append(el('li', null, t))); p.append(ul); sum.append(p); }
    if (r.myths && r.myths.length) { const p = el('div', 'panel'); p.append(el('h2', null, '흔한 오해')); const ul = el('ul'); r.myths.forEach((t) => ul.append(el('li', null, t))); p.append(ul); sum.append(p); }
    if (r.limits && r.limits.length) { const p = el('div', 'panel'); p.append(el('h2', null, '이 퀴즈가 다루지 않은 것')); const ul = el('ul'); r.limits.forEach((t) => ul.append(el('li', null, t))); p.append(ul); sum.append(p); }
  }

  // ---------- deep ----------
  function renderDeep(main) {
    const d = bank.deep || {};
    const intro = el('section', 'panel'); intro.append(el('h2', null, '깊이 학습'), el('p', 'muted', '내 말로 설명하고, 이 개념을 쓰면 안 되는 때와 이웃 개념을 봐요.'));
    main.append(intro);
    if (d.explain) main.append(deepExplain(d.explain));
    if (d.boundaries && d.boundaries.length) main.append(deepBoundaries(d.boundaries));
    if (d.neighbors) main.append(deepNeighbors(d.neighbors));
    const row = el('div', 'btn-row'); const b = el('button', 'btn primary', '결과 보기'); b.type = 'button'; b.addEventListener('click', nextStage); row.append(b);
    const end = el('section', 'panel'); end.append(row); main.append(end);
  }
  function steList(text) {
    const fn = window.LearnSte && typeof window.LearnSte.checkText === 'function' ? window.LearnSte.checkText : null;
    if (!fn) return { node: null, fail: null };
    let rows = [];
    try { rows = fn(text) || []; } catch (_) { return { node: null, fail: null }; }
    const bad = rows.filter((r) => r.level === 'FAIL' || r.level === 'WARN');
    const ul = el('ul', 'ste-list');
    if (!bad.length) { const li = el('li'); li.append(el('span', 'lv PASS', 'PASS'), el('span', null, '한국어 STE 규칙을 모두 지켰어요.')); ul.append(li); }
    bad.slice(0, 12).forEach((r) => { const li = el('li'); li.append(el('span', 'lv ' + r.level, r.level), el('span', null, `${r.rule || ''} ${r.msg || ''} — ${r.sentence || ''}`.trim())); ul.append(li); });
    return { node: ul, fail: rows.filter((r) => r.level === 'FAIL').length };
  }
  function deepExplain(x) {
    const box = el('section', 'panel qcard');
    const h = el('h2', null, '내 말로 설명하기'); box.append(h);
    box.append(el('p', null, x.prompt || '이 개념을 3~5문장으로 설명해요. 한 문장에 한 생각만 담아요.'));
    const ta = el('textarea'); ta.setAttribute('aria-label', '내 설명'); ta.rows = 6; ta.maxLength = 2000; box.append(ta);
    const row = el('div', 'btn-row'); const b = el('button', 'btn primary', '점검받기'); b.type = 'button'; row.append(b); box.append(row);
    const out = el('div'); out.setAttribute('aria-live', 'polite'); box.append(out);
    b.addEventListener('click', async () => {
      const text = ta.value.trim();
      if (Store.busy()) return;
      if (text.length < 10) { out.replaceChildren(el('p', 'small muted', '3~5문장으로 적어요.')); ta.focus(); return; }
      b.disabled = true;
      const res = el('div', 'fb fade-in');
      const ste = steList(text);
      res.append(el('p', 'fb-title', '규칙 점검'));
      res.append(ste.node || el('p', 'small muted', '이 페이지에는 규칙 검사기가 없어요. Claude 점검만 봐요.'));
      out.replaceChildren(res, el('p', 'busy', 'Claude가 뜻을 읽어요.'));
      const prompt = [
        '학습자가 개념을 자기 말로 설명했다. 뜻이 맞는지 보고, 한국어 STE 규칙(짧은 문장, 한 문장 한 생각, 능동, 단순 현재, 쉬운 말)으로 고쳐 쓴 본보기를 준다.', STYLE,
        '학습 글:\n' + chunkText('c3'),
        '꼭 들어갈 생각: ' + JSON.stringify(x.rubric || []),
        '학습자 설명: ' + text.slice(0, 2000),
        'JSON 하나만 답한다. 꼴: {"accuracy": "ok|partial|wrong", "missing": ["빠진 생각"], "wrong": ["틀린 말"], "rewrite": "고쳐 쓴 본보기 3~5문장"}',
      ].join('\n\n');
      const r = await Claude.json(prompt);
      const entry = { at: new Date().toISOString(), text: text.slice(0, ANSWER_MAX), steFail: ste.fail, accuracy: null, grader: 'self' };
      const tail = [];
      if (r.ok && r.value && ['ok', 'partial', 'wrong'].includes(r.value.accuracy)) {
        const v = r.value; entry.accuracy = v.accuracy; entry.grader = 'claude';
        tail.push(el('p', 'fb-title', { ok: '뜻이 맞아요.', partial: '뜻이 반쯤 맞아요.', wrong: '뜻이 어긋났어요.' }[v.accuracy]));
        (Array.isArray(v.missing) ? v.missing : []).forEach((m) => tail.push(el('p', null, '빠진 생각: ' + m)));
        (Array.isArray(v.wrong) ? v.wrong : []).forEach((m) => tail.push(el('p', null, '틀린 말: ' + m)));
        if (typeof v.rewrite === 'string') { const ev = el('p', 'ev'); ev.append(el('b', null, '고쳐 쓴 본보기'), document.createTextNode(v.rewrite.slice(0, 1500))); tail.push(ev); }
      } else {
        tail.push(el('p', 'small muted', claudeFailText(r.code) + ' 본보기와 비교해 스스로 점검해요.'));
        if (x.model) { const ev = el('p', 'ev'); ev.append(el('b', null, '본보기 설명'), document.createTextNode(x.model)); tail.push(ev); }
        if (x.rubric && x.rubric.length) { const ul = el('ul', 'check'); x.rubric.forEach((m) => ul.append(el('li', null, m))); tail.push(ul); }
      }
      res.append(...tail);
      out.replaceChildren(res);
      S.deepLog.push(entry); if (S.deepLog.length > DEEP_MAX) S.deepLog = S.deepLog.slice(-DEEP_MAX);
      logAnswer({ qid: 'deep-explain', point: null, stage: 'deep', correct: entry.accuracy == null ? null : entry.accuracy === 'ok', answer: text, hints: 0, grader: entry.grader });
      Store.save(true);
      b.disabled = false; b.textContent = '고쳐서 다시 점검받기';
      res.tabIndex = -1; res.focus();
    });
    return box;
  }
  function deepBoundaries(list) {
    const box = el('section', 'panel'); box.append(el('h2', null, '이 개념을 쓸까, 말까'));
    box.append(el('p', 'muted small', '상황마다 골라요. 쓰면 안 되는 때를 아는 것도 개념의 일부예요.'));
    const grid = el('div', 'cards');
    list.forEach((b) => {
      const card = el('div', 'panel'); card.append(el('p', null, b.case));
      const row = el('div', 'btn-row');
      const out = el('div'); out.setAttribute('aria-live', 'polite');
      const pick = (use) => {
        if (Store.busy()) return;
        const ok = use === !!b.use;
        const fb = el('div', 'fb ' + (ok ? 'ok' : 'no'));
        const t = el('p', 'fb-title'); t.append(el('span', 'mk ' + (ok ? 'mk-ok' : 'mk-fail')), document.createTextNode((ok ? '맞았어요. ' : '아니에요. ') + (b.use ? '이때는 쓴다.' : '이때는 쓰지 않는다.')));
        fb.append(t, el('p', null, b.why || '')); out.replaceChildren(fb);
        logAnswer({ qid: b.id || null, point: null, stage: 'deep', correct: ok, answer: use ? 'use' : 'skip', hints: 0, grader: 'page' });
        Store.save();
      };
      const y = el('button', 'btn', '쓴다'); y.type = 'button'; y.addEventListener('click', () => pick(true));
      const n = el('button', 'btn', '쓰지 않는다'); n.type = 'button'; n.addEventListener('click', () => pick(false));
      row.append(y, n); card.append(row, out); grid.append(card);
    });
    box.append(grid);
    return box;
  }
  function deepNeighbors(nb) {
    const box = el('section', 'panel'); box.append(el('h2', null, '이웃 개념'));
    const grid = el('div', 'cards');
    [['before', '먼저 알 것'], ['after', '다음에 볼 것']].forEach(([k, label]) => {
      const items = nb[k] || []; if (!items.length) return;
      const col = el('div'); col.append(el('h3', null, label));
      items.forEach((it) => {
        const card = el('div', 'panel'); card.append(el('p', null, it.title)); if (it.why) card.append(el('p', 'small muted', it.why));
        card.append(copyButton('설명 명령 복사', '/harness-james:learn-ste ' + it.title), copyButton('그림 명령 복사', '/harness-james:learn-viz ' + it.title));
        col.append(card);
      });
      grid.append(col);
    });
    box.append(grid);
    return box;
  }

  // ---------- boot ----------
  function hashView() { return /^#review$/i.test(location.hash || '') ? 'review' : 'learn'; }
  function boot() {
    renderStatic();
    shownTerms = new Set();
    setupTips();
    S.view = hashView();
    $('mode-toggle').addEventListener('click', () => setView(S.view === 'review' ? 'learn' : 'review'));
    window.addEventListener('hashchange', () => { const v = hashView(); if (v !== S.view) { S.view = v; S.cur = null; S.review = null; render(); } });
    const local = Store.readLocal();
    if (local && local.prog) { S.prog = L.mergeProgress(local.prog, bank); }
    render();
    Store.init().then(() => { S.cur = null; S.review = null; S.used.clear(); render(); });
  }
  window.__quiz = { state: S, bank, logic: L, store: Store, claude: Claude, render };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
// ---- end of quiz page ----
