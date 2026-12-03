// ---- learn-ste quiz logic (pure; no DOM) ----
// Used inline by the page and imported by bin/quiz-logic.test.mjs. Rules: guide/quiz.md 0.3 and 2.2.
(function (root) {
  // Review is on request only (D16): no review dates. A review point is a learned point that was restudied
  // (restudies >= 1) and has not been confirmed by a right answer in review yet (reviewedAt null).
  const PROGRESS_SCHEMA = 'learn-ste.progress/2';
  const OLD_FIELDS = ['reviewStep', 'nextReview']; // progress/1 review-date fields: read, ignored, never written
  const TYPES = ['ox', 'choice', 'order', 'find-wrong', 'number', 'short'];

  function iso(t) { return new Date(t).toISOString(); }

  function newPoint() {
    return { status: 'new', attempts: 0, wrong: 0, restudies: 0, stuck: false, lastAt: null, learnedAt: null, reviewedAt: null };
  }

  function allPoints(bank) {
    const out = [];
    for (const c of bank.chunks || []) for (const p of c.points || []) out.push({ ...p, chunk: c.id });
    return out;
  }

  function emptyProgress(bank, mode) {
    const points = {};
    for (const p of allPoints(bank)) points[p.id] = newPoint();
    return {
      schema: PROGRESS_SCHEMA, slug: bank.slug, title: bank.title, bank: (bank.build && bank.build.hash) || null,
      mode: mode || bank.mode || 'quiz', updatedAt: null, points, resume: { stage: 'c1', qid: null, finalDone: [] }, doneAt: null,
    };
  }

  // Keep saved state for point ids that still exist; new points start fresh (bank may have changed).
  function mergeProgress(saved, bank) {
    const base = emptyProgress(bank);
    if (!saved || typeof saved !== 'object' || !saved.points) return base;
    for (const id of Object.keys(base.points)) {
      const s = saved.points[id];
      if (s && typeof s === 'object') {
        const p = { ...newPoint(), ...s };
        for (const k of OLD_FIELDS) delete p[k];
        if (typeof p.reviewedAt !== 'string') p.reviewedAt = null;
        base.points[id] = p;
      }
    }
    const stages = ['c1', 'c2', 'c3', 'final', 'deep', 'done'];
    const r = saved.resume || {};
    base.resume = { stage: stages.includes(r.stage) ? r.stage : 'c1', qid: r.qid || null, finalDone: Array.isArray(r.finalDone) ? r.finalDone.slice(0, 200) : [] };
    base.doneAt = saved.doneAt || null;
    base.updatedAt = saved.updatedAt || null;
    if (saved.mode === 'deep' || saved.mode === 'quiz') base.mode = saved.mode;
    return base;
  }

  function sameMembers(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  function parseNum(v) {
    if (typeof v === 'number') return v;
    if (typeof v !== 'string') return NaN;
    const s = v.trim().replace(/,/g, '').replace(/\s+/g, '');
    if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
    return Number(s);
  }

  // Grades every type except `short` (needs Claude or self-check). Returns {correct, detail}.
  function grade(q, answer) {
    switch (q.type) {
      case 'ox': return { correct: answer === q.answer };
      case 'choice':
      case 'find-wrong': return { correct: Number(answer) === q.answer, picked: Number(answer) };
      case 'order': {
        const ok = sameMembers(answer, q.answer);
        let firstWrong = -1;
        if (!ok && Array.isArray(answer)) for (let i = 0; i < q.answer.length; i++) if (answer[i] !== q.answer[i]) { firstWrong = i; break; }
        return { correct: ok, firstWrong };
      }
      case 'number': {
        const n = parseNum(answer);
        if (Number.isNaN(n)) return { correct: false, invalid: true };
        return { correct: Math.abs(n - q.answer) <= (q.tolerance || 0) };
      }
      case 'short': return { correct: null };
      default: return { correct: false };
    }
  }

  // Seeded RNG so a test can pin shuffles.
  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  function permutation(n, rand) {
    const p = [...Array(n).keys()];
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
    return p;
  }

  // Same question with options in a new order; answer remapped. `perm[newIndex] = oldIndex`.
  function shuffleQuestion(q, rand) {
    if (!Array.isArray(q.options) || q.options.length < 2) return { ...q };
    let perm = permutation(q.options.length, rand);
    if (q.type !== 'order' && perm.every((v, i) => v === i)) perm = perm.slice(1).concat(perm[0]);
    const options = perm.map((i) => q.options[i]);
    const inv = []; perm.forEach((oldI, newI) => { inv[oldI] = newI; });
    const out = { ...q, options };
    if (q.type === 'order') out.answer = q.answer.map((oldI) => inv[oldI]);
    else if (typeof q.answer === 'number') out.answer = inv[q.answer];
    if (q.misses) { out.misses = {}; for (const [k, v] of Object.entries(q.misses)) if (inv[Number(k)] != null) out.misses[inv[Number(k)]] = v; }
    return out;
  }

  // Apply one graded answer to the point's state. stage: c1|c2|c3|final|review|deep.
  // opts.hints: hints opened for this question (3 = restudied, so a review answer then does not confirm).
  // Returns {becameStuck, learnedNow, confirmed}.
  function applyAnswer(prog, pointId, correct, stage, now, opts) {
    const p = prog.points[pointId] || (prog.points[pointId] = newPoint());
    for (const k of OLD_FIELDS) delete p[k];
    const t = iso(now);
    const out = { becameStuck: false, learnedNow: false, confirmed: false };
    p.attempts += 1;
    p.lastAt = t;
    prog.updatedAt = t;
    if (correct) {
      const wasLearned = p.status === 'learned';
      if (!wasLearned) { out.learnedNow = true; p.learnedAt = t; }
      p.status = 'learned';
      // Confirmed only by a right review answer on a point that was already learned when asked
      // (not the twin right after a wrong review answer, and not with the third hint open).
      if (stage === 'review' && wasLearned && p.restudies > 0 && !((opts && opts.hints) >= 3)) { p.reviewedAt = t; out.confirmed = true; }
      if (p.reviewedAt === undefined) p.reviewedAt = null;
      return out;
    }
    p.wrong += 1;
    p.restudies += 1;
    p.status = 'learning';
    p.reviewedAt = null;
    if (p.wrong >= 2 && !p.stuck) { p.stuck = true; out.becameStuck = true; }
    return out;
  }

  // Opening the third hint counts as one restudy (guide 0.3).
  function applyHint3(prog, pointId, now) {
    const p = prog.points[pointId] || (prog.points[pointId] = newPoint());
    p.restudies += 1;
    p.reviewedAt = null;
    prog.updatedAt = iso(now);
  }

  function counts(prog, bank) {
    const pts = allPoints(bank);
    const learned = pts.filter((p) => prog.points[p.id] && prog.points[p.id].status === 'learned').length;
    return { learned, total: pts.length };
  }

  function chunkDone(prog, bank, chunkId) {
    const c = (bank.chunks || []).find((x) => x.id === chunkId);
    return !!c && c.points.every((p) => prog.points[p.id] && prog.points[p.id].status === 'learned');
  }

  // Learned points that were restudied at least once (confirmed or not). '다시 풀기' asks these.
  function restudiedPoints(prog) {
    return Object.entries(prog.points || {}).filter(([, p]) => p.status === 'learned' && p.restudies > 0).map(([id]) => id);
  }

  // Review points (D16): restudied, learned, not yet confirmed in review. Dates are not looked at.
  function reviewPoints(prog) {
    return Object.entries(prog.points || {}).filter(([, p]) => p.status === 'learned' && p.restudies > 0 && !p.reviewedAt).map(([id]) => id);
  }

  // Review state of one point for the result table: 'none' (never restudied) | 'open' (not confirmed) | 'confirmed'.
  function reviewState(p) {
    if (!p || !(p.restudies > 0)) return 'none';
    return p.status === 'learned' && p.reviewedAt ? 'confirmed' : 'open';
  }

  function questionsFor(bank, pointId) {
    return (bank.questions || []).filter((q) => q.point === pointId);
  }

  // Next prepared question for a point: main questions first, then twins; null when all are used.
  function pickPrepared(bank, pointId, used) {
    for (const q of questionsFor(bank, pointId)) {
      if (!used.has(q.id)) return { q, origin: 'main', parent: q };
      for (const t of q.twins || []) if (!used.has(t.id)) return { q: inheritTwin(q, t), origin: 'twin', parent: q };
    }
    return null;
  }

  // A twin carries only its own surface; the rest comes from its parent.
  function inheritTwin(parent, twin) {
    return {
      type: parent.type, point: parent.point, evidence: parent.evidence, hints: parent.hints, reexplain: parent.reexplain,
      walkthrough: parent.walkthrough, rubric: parent.rubric, unit: parent.unit, tolerance: parent.tolerance, scenario: undefined,
      ...twin, parentId: parent.id,
    };
  }

  // Every prepared surface for a point (used to cycle when nothing new is left and Claude is unavailable).
  function allSurfaces(bank, pointId) {
    const out = [];
    for (const q of questionsFor(bank, pointId)) {
      out.push(q);
      for (const t of q.twins || []) out.push(inheritTwin(q, t));
    }
    return out;
  }

  function finalQueue(prog, bank) {
    const done = new Set(prog.resume.finalDone || []);
    const items = [];
    for (const p of allPoints(bank)) if (prog.points[p.id] && prog.points[p.id].stuck && !done.has('pt:' + p.id)) items.push({ kind: 'point', key: 'pt:' + p.id, point: p.id });
    for (const q of bank.final || []) if (!done.has('q:' + q.id)) items.push({ kind: 'question', key: 'q:' + q.id, q, point: q.point });
    return items;
  }

  // Validates a question Claude made (sample.json). Returns a clean question or null.
  function validateGenerated(raw, like) {
    if (!raw || typeof raw !== 'object' || typeof raw.prompt !== 'string' || !raw.prompt.trim()) return null;
    const q = { type: like.type, point: like.point, prompt: raw.prompt.slice(0, 600), why: typeof raw.why === 'string' ? raw.why.slice(0, 600) : '' };
    const strs = (a, lo, hi) => Array.isArray(a) && a.length >= lo && a.length <= hi && a.every((s) => typeof s === 'string' && s.trim());
    if (typeof raw.scenario === 'string') q.scenario = raw.scenario.slice(0, 600);
    switch (like.type) {
      case 'ox': if (typeof raw.answer !== 'boolean') return null; q.answer = raw.answer; break;
      case 'choice': case 'find-wrong':
        if (!strs(raw.options, 2, 5) || !Number.isInteger(raw.answer) || raw.answer < 0 || raw.answer >= raw.options.length) return null;
        q.options = raw.options.map((s) => s.slice(0, 300)); q.answer = raw.answer;
        if (raw.misses && typeof raw.misses === 'object') { q.misses = {}; for (const [k, v] of Object.entries(raw.misses)) if (typeof v === 'string') q.misses[k] = v.slice(0, 400); }
        break;
      case 'order': {
        if (!strs(raw.options, 3, 6) || !Array.isArray(raw.answer) || raw.answer.length !== raw.options.length) return null;
        const seen = new Set(raw.answer);
        if (seen.size !== raw.options.length || !raw.answer.every((i) => Number.isInteger(i) && i >= 0 && i < raw.options.length)) return null;
        q.options = raw.options.map((s) => s.slice(0, 300)); q.answer = raw.answer; break;
      }
      case 'number': {
        const n = typeof raw.answer === 'number' ? raw.answer : parseNum(String(raw.answer));
        if (!Number.isFinite(n)) return null;
        q.answer = n; q.unit = typeof raw.unit === 'string' ? raw.unit.slice(0, 20) : like.unit; q.tolerance = Number.isFinite(raw.tolerance) ? raw.tolerance : (like.tolerance || 0); break;
      }
      case 'short':
        if (typeof raw.answer !== 'string' || !raw.answer.trim()) return null;
        q.answer = raw.answer.slice(0, 800); q.rubric = strs(raw.rubric, 1, 5) ? raw.rubric.map((s) => s.slice(0, 200)) : like.rubric; break;
      default: return null;
    }
    return q;
  }

  const api = { PROGRESS_SCHEMA, OLD_FIELDS, TYPES, newPoint, allPoints, emptyProgress, mergeProgress, grade, parseNum, rng, permutation, shuffleQuestion,
    applyAnswer, applyHint3, counts, chunkDone, restudiedPoints, reviewPoints, reviewState, questionsFor, pickPrepared, inheritTwin,
    allSurfaces, finalQueue, validateGenerated };
  root.QuizLogic = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
// ---- end of quiz logic ----
