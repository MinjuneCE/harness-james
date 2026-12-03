import { definedIds, extractIds, headings, idKey, maskLines } from "./md.mjs";
import { frCitations, parseSpec, parseTasks, storyTags } from "./model.mjs";

const row = (level, id, doc, summary, details = []) => ({ level, id, doc, summary, details });
const list = (ids) => ids.join(", ");

const SPEC_SECTIONS = ["## User Scenarios & Testing", "## Requirements", "### Functional Requirements", "## Success Criteria"];
const PLAN_SECTIONS = ["## Summary", "## Technical Context", "## Constitution Check", "## Project Structure"];
const SPEC_LEFTOVERS = ["[FEATURE NAME]", "[###-feature-name]", "[DATE]", "$ARGUMENTS", "[Brief Title]", "[Describe this user journey", "[Explain the value", "[initial state]", "[boundary condition]", "[specific capability", "[Entity 1]", "[Measurable metric", "[Assumption about", "[Add more user stories", "ACTION REQUIRED", "IMPORTANT: User stories should be PRIORITIZED"];
const PLAN_LEFTOVERS = ["[FEATURE]", "[###-feature-name]", "[###-feature]", "[DATE]", "[link]", "[Extract from feature spec", "[Gates determined based on constitution file]", "[REMOVE IF UNUSED]", "[Document the selected structure", "ACTION REQUIRED", "__SPECKIT_COMMAND_"];
const TASKS_LEFTOVERS = ["[FEATURE NAME]", "[###-feature-name]", "SAMPLE TASKS", "[Brief description of what this story delivers]", "[How to verify this story works on its own]", "[Entity1]", "[language]", "[endpoint]", "__SPECKIT_COMMAND_"];
const CHECKLIST_LEFTOVERS = ["[CHECKLIST TYPE]", "[FEATURE NAME]", "SAMPLE ITEMS", "First checklist item with clear action", "__SPECKIT_COMMAND_"];

function sections(doc, text, required) {
  const have = headings(maskLines(text)).map((h) => `${"#".repeat(h.level)} ${h.text}`);
  const missing = required.filter((r) => !have.some((h) => h === r || h.startsWith(`${r} `)));
  return missing.length ? row("FAIL", `${doc}-sections`, `${doc}.md`, `템플릿의 필수 절이 없다: ${missing.length}개`, missing) : row("PASS", `${doc}-sections`, `${doc}.md`, "템플릿의 필수 절이 모두 있다");
}

function leftovers(doc, file, text, needles) {
  const lines = text.split("\n");
  const hits = [];
  lines.forEach((line, i) => {
    const found = needles.filter((n) => line.includes(n));
    if (found.length) hits.push(`${i + 1}줄 ${found.join(" ")}`);
  });
  return hits.length ? row("FAIL", `${doc}-placeholder`, file, `템플릿 자리표시·안내 주석이 남아 있다: ${hits.length}줄`, hits.slice(0, 20)) : row("PASS", `${doc}-placeholder`, file, "템플릿 자리표시가 남아 있지 않다");
}

export function checkSpec(text, { later }) {
  const spec = parseSpec(text);
  const rows = [sections("spec", text, SPEC_SECTIONS), leftovers("spec", "spec.md", text, SPEC_LEFTOVERS)];

  const storyIssues = [];
  const seen = new Set();
  for (const s of spec.stories) {
    const lacks = [];
    if (seen.has(s.n)) lacks.push("번호가 겹친다");
    seen.add(s.n);
    if (!s.priority) lacks.push("제목에 (Priority: Pn)이 없다");
    if (!s.why) lacks.push("Why this priority가 없다");
    if (!s.independentTest) lacks.push("Independent Test가 없다");
    if (!s.scenarios) lacks.push("Acceptance Scenarios 번호 항목이 없다");
    if (lacks.length) storyIssues.push(`US${s.n} (${s.line}줄): ${lacks.join(", ")}`);
  }
  if (!spec.stories.length) rows.push(row("FAIL", "spec-stories", "spec.md", "사용자 이야기(### User Story N - …)가 없다"));
  else if (storyIssues.length) rows.push(row("FAIL", "spec-stories", "spec.md", `사용자 이야기 ${spec.stories.length}개 가운데 ${storyIssues.length}개에 빠진 것이 있다`, storyIssues));
  else rows.push(row("PASS", "spec-stories", "spec.md", `사용자 이야기 ${spec.stories.length}개 (${countBy(spec.stories.map((s) => s.priority))})`));
  const loose = spec.stories.filter((s) => s.looseScenarios);
  if (loose.length) rows.push(row("WARN", "spec-scenarios", "spec.md", "Given/When/Then 꼴이 아닌 받아들임 시나리오가 있다", loose.map((s) => `US${s.n}: ${s.looseScenarios}개`)));
  else if (spec.stories.length) rows.push(row("PASS", "spec-scenarios", "spec.md", "받아들임 시나리오가 모두 Given/When/Then 꼴이다"));

  rows.push(numbered("spec-fr", "FR", spec.frs));
  if (spec.frs.length) rows.push(frStories(spec));
  rows.push(numbered("spec-sc", "SC", spec.scs));

  const marks = spec.clarify.length;
  const where = spec.clarify.map((l) => `${l}줄`);
  if (marks > 3) rows.push(row("FAIL", "spec-clarify", "spec.md", `[NEEDS CLARIFICATION] ${marks}개: 셋까지만 둔다`, where));
  else if (marks && later) rows.push(row("WARN", "spec-clarify", "spec.md", `plan이 있는데 [NEEDS CLARIFICATION] ${marks}개가 남아 있다`, where));
  else if (marks) rows.push(row("INFO", "spec-clarify", "spec.md", `[NEEDS CLARIFICATION] ${marks}개 (plan 전에 사용자 답이 필요하다)`, where));
  else rows.push(row("PASS", "spec-clarify", "spec.md", "[NEEDS CLARIFICATION]이 남아 있지 않다"));
  return { rows, spec };
}

function frStories(spec) {
  const known = new Set(spec.stories.map((s) => s.n));
  const tagged = spec.frs.map((fr) => ({ fr, ...storyTags(fr.text) }));
  const strangers = tagged.flatMap((t) => t.stories.filter((n) => !known.has(n)).map((n) => `${t.fr.id}: spec에 없는 이야기 [US${n}]`));
  const untagged = tagged.filter((t) => !t.stories.length && !t.common).map((t) => t.fr.id);
  const bare = untagged.length ? [`이야기 표시가 없는 FR: ${list(untagged)}`] : [];
  if (strangers.length) return row("WARN", "spec-fr-story", "spec.md", `FR의 이야기 표시가 spec에 없는 이야기를 가리킨다: ${strangers.length}건`, [...strangers.slice(0, 20), ...bare]);
  if (untagged.length) return row("INFO", "spec-fr-story", "spec.md", `이야기 표시([US1], 여러 이야기에 걸치면 [공통])가 없는 FR ${untagged.length}개`, bare);
  return row("PASS", "spec-fr-story", "spec.md", `FR ${spec.frs.length}개에 모두 이야기 표시가 있다`);
}

function countBy(values) {
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) || 0) + 1);
  return [...counts].sort().map(([k, n]) => `${k} ${n}`).join(", ");
}

function numbered(id, tag, items) {
  if (!items.length) return row("FAIL", id, "spec.md", `**${tag}-NNN** 항목이 없다`);
  const seen = new Map();
  const dup = [];
  for (const it of items) {
    if (seen.has(it.n)) dup.push(`${it.id} (${seen.get(it.n)}줄, ${it.line}줄)`);
    else seen.set(it.n, it.line);
  }
  if (dup.length) return row("FAIL", id, "spec.md", `${tag} 번호가 겹친다`, dup);
  const sorted = [...items].sort((a, b) => a.n - b.n);
  return row("PASS", id, "spec.md", `${tag} ${items.length}개 (${sorted[0].id}~${sorted[sorted.length - 1].id})`);
}

export function checkChecklist(text) {
  if (text === null) return [row("WARN", "spec-checklist", "checklists/requirements.md", "spec 품질 점검표가 없다")];
  const rows = [];
  const left = leftovers("spec-checklist", "checklists/requirements.md", text, CHECKLIST_LEFTOVERS);
  if (left.level === "FAIL") rows.push(left);
  const lines = maskLines(text);
  const open = [];
  let total = 0;
  lines.forEach((line, i) => {
    const m = /^\s*- \[([ xX])\] (.*)$/.exec(line);
    if (!m) return;
    total++;
    if (m[1] === " ") open.push(`${i + 1}줄 ${m[2].slice(0, 100)}`);
  });
  if (!total) rows.push(row("WARN", "spec-checklist", "checklists/requirements.md", "점검 항목(- [ ])이 없다"));
  else if (open.length) rows.push(row("INFO", "spec-checklist", "checklists/requirements.md", `점검 ${total}개 가운데 ${total - open.length}개 통과, ${open.length}개 미통과`, open));
  else rows.push(row("PASS", "spec-checklist", "checklists/requirements.md", `점검 ${total}개 모두 통과`));
  return rows;
}

export function traceSources(spec, sources, { prefixes, skip, defer = [] }) {
  if (!sources.length) return { rows: [row("INFO", "trace-source", "spec.md", "근거 문서를 주지 않아 근거 번호 대조를 건너뛴다 (sdd.json 또는 --source)")], table: null };
  if (!prefixes.length) return { rows: [row("INFO", "trace-source", "spec.md", "근거 번호 접두어를 주지 않아 대조를 건너뛴다 (sdd.json ids 또는 --ids)")], table: null };
  const defined = new Map();
  for (const s of sources) for (const [k, shown] of definedIds(maskLines(s.text), prefixes)) if (!defined.has(k)) defined.set(k, shown);
  const skipped = new Map([...skip].map(([id, why]) => [idKey(id), { id, why }]));
  const deferred = new Map([...defer].map(([id, why]) => [idKey(id), { id, why }]));
  const cite = (text) => extractIds(text, prefixes);
  const byFr = spec.frs.map((fr) => ({ fr, ids: cite(fr.text), stories: storyTags(fr.text).stories }));
  const byStory = spec.stories.map((s) => ({ s, ids: cite(s.text) }));
  const anywhere = cite(spec.lines.join("\n"));

  const table = [];
  const missing = [];
  for (const [k, shown] of [...defined].sort(([, a], [, b]) => a.localeCompare(b, "en", { numeric: true }))) {
    const frs = byFr.filter((x) => x.ids.has(k)).map((x) => x.fr.id);
    const direct = byStory.filter((x) => x.ids.has(k)).map((x) => x.s.n);
    const viaFr = byFr.filter((x) => x.ids.has(k)).flatMap((x) => x.stories);
    const stories = [...new Set([...direct, ...viaFr])].sort((a, b) => a - b).map((n) => `US${n}`);
    const skippedAs = skipped.get(k);
    const deferredAs = deferred.get(k);
    table.push({ id: shown, frs, stories, elsewhere: anywhere.has(k) && !frs.length && !direct.length, skipped: skippedAs ? skippedAs.why || "건너뜀" : null, deferred: deferredAs ? deferredAs.why || "plan으로 넘김" : null });
    if (!anywhere.has(k) && !skippedAs && !deferredAs) missing.push(shown);
  }
  const strayDefer = [...deferred].filter(([k]) => !defined.has(k)).map(([, d]) => d.id);
  const rows = [];
  const counted = table.filter((t) => !t.skipped).length;
  const notes = [skipped.size ? `건너뜀 ${[...skipped.values()].map((s) => s.id).join(", ")}` : "", deferred.size ? `plan으로 넘김 ${deferred.size}개` : ""].filter(Boolean).join(" · ");
  if (!defined.size) rows.push(row("WARN", "trace-source", "spec.md", `근거 문서에서 ${list(prefixes)} 번호를 찾지 못했다`));
  else if (missing.length) rows.push(row("FAIL", "trace-source", "spec.md", `근거 번호 ${counted}개 가운데 ${missing.length}개가 spec 어디에도 이어져 있지 않다`, [list(missing), "spec에 잇거나, 다루지 않는 번호면 sdd.json의 skip에 까닭과 함께 적는다"]));
  else rows.push(row("PASS", "trace-source", "spec.md", `근거 번호 ${counted}개가 모두 spec에 이어져 있다${notes ? ` (${notes})` : ""}`));
  if (strayDefer.length) rows.push(row("WARN", "trace-defer", "sdd.json", `defer에 근거 문서에 없는 번호가 있다: ${list(strayDefer)}`));

  const unknown = [...anywhere].filter(([k]) => !defined.has(k)).map(([, shown]) => shown);
  if (defined.size && unknown.length) rows.push(row("WARN", "trace-unknown", "spec.md", `근거 문서에 없는 번호를 가리킨다: ${unknown.length}개`, [list(unknown)]));
  else if (defined.size) rows.push(row("PASS", "trace-unknown", "spec.md", "근거 문서에 없는 번호를 가리키지 않는다"));
  const decided = /(?<![A-Za-z0-9_-])D\d{1,4}(?![A-Za-z0-9_])/;
  const bare = byFr.filter((x) => !x.ids.size && !decided.test(x.fr.text)).map((x) => x.fr.id);
  if (defined.size && bare.length) rows.push(row("INFO", "trace-bare-fr", "spec.md", `근거 번호도 결정 번호도 없는 FR ${bare.length}개 (범위·전제에서 온 것이면 그 까닭이 본문에 있어야 한다)`, [list(bare)]));
  else if (defined.size) rows.push(row("PASS", "trace-bare-fr", "spec.md", "FR마다 근거 번호나 결정 번호가 있다"));
  return { rows, table, deferred: [...deferred].filter(([k]) => defined.has(k)).map(([k, d]) => [k, d.id]) };
}

export function checkPlan(text, { spec, bundle, exists, deferred = [], prefixes = [] }) {
  const rows = [sections("plan", text, PLAN_SECTIONS), leftovers("plan", "plan.md", text, PLAN_LEFTOVERS)];
  const lines = maskLines(text);
  const open = [];
  lines.forEach((line, i) => {
    if (/NEEDS CLARIFICATION/.test(line)) open.push(`${i + 1}줄`);
  });
  rows.push(open.length ? row("FAIL", "plan-clarify", "plan.md", `NEEDS CLARIFICATION ${open.length}곳: plan은 research로 모두 풀고 끝낸다`, open) : row("PASS", "plan-clarify", "plan.md", "NEEDS CLARIFICATION이 남아 있지 않다"));

  const artifacts = ["research.md", "data-model.md", "quickstart.md", "contracts/"];
  const have = artifacts.filter((a) => exists(a));
  const body = lines.join("\n");
  const dangling = artifacts.filter((a) => !exists(a) && body.includes(a));
  rows.push(dangling.length ? row("WARN", "plan-artifacts", "plan.md", `plan.md가 가리키는 산출물이 폴더에 없다: ${list(dangling)}`, ["만들거나, 이 기능에 필요 없으면 plan.md에서 그 줄을 지운다"]) : row("INFO", "plan-artifacts", "plan.md", `plan 산출물: ${have.length ? list(have) : "plan.md만"}`));

  rows.push(coverage("trace-fr-plan", "plan 묶음", spec, bundle));
  if (deferred.length) {
    const cited = extractIds(bundle.map((d) => maskLines(d.text).join("\n")).join("\n"), prefixes);
    const missing = deferred.filter(([k]) => !cited.has(k)).map(([, shown]) => shown);
    rows.push(missing.length ? row("WARN", "trace-defer-plan", "plan 묶음", `spec이 plan으로 넘긴 근거 번호 ${deferred.length}개 가운데 ${missing.length}개가 plan 묶음에 없다`, [list(missing)]) : row("PASS", "trace-defer-plan", "plan 묶음", `spec이 plan으로 넘긴 근거 번호 ${deferred.length}개가 모두 plan 묶음에 이어져 있다`));
  }
  return rows;
}

function coverage(id, label, spec, docs) {
  if (!spec || !spec.frs.length) return row("INFO", id, label, "spec에 FR이 없어 대조를 건너뛴다");
  const cited = new Map();
  for (const d of docs) for (const [k, shown] of frCitations(d.text)) if (!cited.has(k)) cited.set(k, shown);
  const missing = spec.frs.filter((fr) => !cited.has(idKey(fr.id))).map((fr) => fr.id);
  const known = new Set(spec.frs.map((fr) => idKey(fr.id)));
  const unknown = [...cited].filter(([k]) => !known.has(k)).map(([, shown]) => shown);
  const details = [];
  if (missing.length) details.push(`이어지지 않은 FR: ${list(missing)}`);
  if (unknown.length) details.push(`spec에 없는 FR 번호: ${list(unknown)}`);
  if (details.length) return row("WARN", id, label, `FR ${spec.frs.length}개 가운데 ${spec.frs.length - missing.length}개가 ${label}에 이어져 있다`, details);
  return row("PASS", id, label, `FR ${spec.frs.length}개가 모두 ${label}에 이어져 있다`);
}

export function checkTasks(text, { spec }) {
  const rows = [leftovers("tasks", "tasks.md", text, TASKS_LEFTOVERS)];
  const { tasks, malformed } = parseTasks(text);
  if (malformed.length) rows.push(row("FAIL", "tasks-format", "tasks.md", `작업 줄 ${malformed.length}개가 '- [ ] T001 [P] [US1] 설명' 꼴이 아니다`, malformed.slice(0, 20).map((m) => `${m.line}줄 ${m.text.slice(0, 100)}`)));
  else if (!tasks.length) rows.push(row("FAIL", "tasks-format", "tasks.md", "작업 줄(- [ ] T001 …)이 없다"));
  else rows.push(row("PASS", "tasks-format", "tasks.md", `작업 ${tasks.length}개 (함께 할 수 있는 것 ${tasks.filter((t) => t.parallel).length}개)`));
  if (!tasks.length) return rows;

  const seen = new Map();
  const dup = [];
  const disorder = [];
  let prev = 0;
  for (const t of tasks) {
    if (seen.has(t.n)) dup.push(`${t.id} (${seen.get(t.n)}줄, ${t.line}줄)`);
    seen.set(t.n, t.line);
    if (t.n < prev) disorder.push(`${t.id} (${t.line}줄)`);
    prev = Math.max(prev, t.n);
  }
  if (dup.length) rows.push(row("FAIL", "tasks-ids", "tasks.md", "작업 번호가 겹친다", dup));
  else if (disorder.length) rows.push(row("WARN", "tasks-ids", "tasks.md", "작업 번호가 실행 순서대로가 아니다", disorder));
  else rows.push(row("PASS", "tasks-ids", "tasks.md", "작업 번호가 겹치지 않고 순서대로다"));

  const storyNumbers = new Set((spec ? spec.stories : []).map((s) => s.n));
  const fails = [];
  const warns = [];
  for (const t of tasks) {
    if (t.story !== null && spec && !storyNumbers.has(t.story)) fails.push(`${t.id} (${t.line}줄): spec에 없는 이야기 [US${t.story}]`);
    if (t.phase && t.phase.story !== null && t.story === null) fails.push(`${t.id} (${t.line}줄): 이야기 단계의 작업인데 [US${t.phase.story}] 표시가 없다`);
    if (t.phase && t.phase.story !== null && t.story !== null && t.story !== t.phase.story) warns.push(`${t.id} (${t.line}줄): 단계는 US${t.phase.story}, 표시는 US${t.story}`);
    if (t.phase && t.phase.shared && t.story !== null) warns.push(`${t.id} (${t.line}줄): ${t.phase.title} 단계의 작업에 이야기 표시가 있다`);
  }
  const uncovered = [...storyNumbers].filter((n) => !tasks.some((t) => t.story === n)).map((n) => `US${n}`);
  if (uncovered.length) fails.push(`작업이 없는 이야기: ${list(uncovered)}`);
  if (fails.length) rows.push(row("FAIL", "tasks-story", "tasks.md", `이야기 표시가 맞지 않는다: ${fails.length}건`, fails.slice(0, 20)));
  else if (spec) rows.push(row("PASS", "tasks-story", "tasks.md", `이야기 ${storyNumbers.size}개에 모두 작업이 있다 (${[...storyNumbers].sort((a, b) => a - b).map((n) => `US${n} ${tasks.filter((t) => t.story === n).length}`).join(" · ")} · 이야기 밖 ${tasks.filter((t) => t.story === null).length})`));
  if (warns.length) rows.push(row("WARN", "tasks-phase", "tasks.md", `단계와 이야기 표시가 어긋난다: ${warns.length}건`, warns.slice(0, 20)));
  else rows.push(row("PASS", "tasks-phase", "tasks.md", "단계와 이야기 표시가 맞는다"));

  const pathless = tasks.filter((t) => t.story !== null && !t.hasPath);
  if (pathless.length) rows.push(row("WARN", "tasks-path", "tasks.md", `이야기 작업 ${pathless.length}개에 파일 경로가 보이지 않는다`, pathless.slice(0, 20).map((t) => `${t.id} (${t.line}줄) ${t.text.slice(0, 80)}`)));
  else rows.push(row("PASS", "tasks-path", "tasks.md", "이야기 작업마다 파일 경로가 보인다"));

  rows.push(coverage("trace-fr-tasks", "tasks.md", spec, [{ name: "tasks.md", text }]));
  return rows;
}

export function traceTable(table, spec, planDocs, tasksText) {
  const out = [];
  if (table) {
    out.push("| 근거 | FR | 사용자 이야기 |", "|---|---|---|");
    for (const t of table) out.push(`| ${t.id} | ${t.skipped ? `건너뜀: ${t.skipped}` : [t.frs.join(", "), t.deferred ? `plan으로: ${t.deferred}` : ""].filter(Boolean).join(" · ") || (t.elsewhere ? "(FR·이야기 밖 본문)" : "없음")} | ${t.stories.join(", ")} |`);
  }
  if (spec && (planDocs.length || tasksText !== null)) {
    const tasks = tasksText === null ? [] : parseTasks(tasksText).tasks;
    if (out.length) out.push("");
    out.push("| FR | plan 묶음 | 작업 |", "|---|---|---|");
    for (const fr of spec.frs) {
      const k = idKey(fr.id);
      const docs = planDocs.filter((d) => frCitations(d.text).has(k)).map((d) => d.name);
      const ts = tasks.filter((t) => extractIds(t.text, ["FR-"]).has(k)).map((t) => t.id);
      out.push(`| ${fr.id} | ${docs.join(", ")} | ${ts.join(", ")} |`);
    }
  }
  return out;
}
