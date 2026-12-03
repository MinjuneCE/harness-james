import { test } from "node:test";
import assert from "node:assert/strict";
import { definedIds, extractIds, maskLines } from "../lib/md.mjs";
import { parseSpec, parseTasks } from "../lib/model.mjs";
import { checkChecklist, checkPlan, checkSpec, checkTasks, traceSources, traceTable } from "../lib/checks.mjs";
import { goodTasks, plan, source, spec, story, tasks } from "./fixtures.mjs";

const level = (rows, id) => rows.find((r) => r.id === id)?.level;
const find = (rows, id) => rows.find((r) => r.id === id);

test("maskLines blanks code fences and comments but keeps line numbers", () => {
  const lines = maskLines("a <!-- x --> b\n```\nFR-001\n```\n<!--\nFR-002\n-->\nc");
  assert.deepEqual(lines, ["a  b", "", "", "", "", "", "", "c"]);
});

test("extractIds expands tilde ranges, ignores longer words, and keys by number", () => {
  const ids = extractIds("REQ-001, BR-05~BR-07, BR-9~11, XBR-99, REQ-1", ["REQ-", "BR-"]);
  assert.deepEqual([...ids.keys()].sort(), ["BR-10", "BR-11", "BR-5", "BR-6", "BR-7", "BR-9", "REQ-1"]);
  assert.equal(ids.get("BR-6"), "BR-06");
  assert.equal(extractIds("BR-05~BR-07", ["BR-"], { ranges: false }).size, 2);
});

test("definedIds takes table rows, headings and list leads over passing mentions", () => {
  const ids = definedIds(maskLines(source), ["REQ-", "BR-"]);
  assert.deepEqual([...ids.values()].sort(), ["BR-01", "BR-02", "REQ-001", "REQ-002"]);
  const loose = definedIds(["요구 Q-1과 Q-2를 본다"], ["Q-"]);
  assert.deepEqual([...loose.values()], ["Q-1", "Q-2"]);
});

test("parseSpec reads stories, FR items with continuation lines, and clarification marks", () => {
  const model = parseSpec(spec({ frs: ["- **FR-001**: 첫째 [NEEDS CLARIFICATION: 무엇?]", "  이어지는 줄 (BR-01)", "- **FR-002**: 둘째"] }));
  assert.deepEqual(model.stories.map((s) => [s.n, s.priority, s.scenarios]), [[1, "P1", 1], [2, "P2", 1]]);
  assert.match(model.frs[0].text, /BR-01/);
  assert.equal(model.frs.length, 2);
  assert.equal(model.clarify.length, 1);
});

test("a complete spec passes every spec check", () => {
  const { rows } = checkSpec(spec(), { later: false });
  assert.deepEqual(rows.filter((r) => r.level !== "PASS"), []);
});

test("spec fails on missing sections, template leftovers, and incomplete stories", () => {
  const broken = spec({ stories: story(1, null, { why: false }) + story(1, "P2", { scenarios: 0 }) }).replace("## Success Criteria *(mandatory)*", "## 성공 기준") + "\n<!-- ACTION REQUIRED: fill -->\n[FEATURE NAME]\n";
  const { rows } = checkSpec(broken, { later: false });
  assert.equal(level(rows, "spec-sections"), "FAIL");
  assert.equal(level(rows, "spec-placeholder"), "FAIL");
  const stories = find(rows, "spec-stories");
  assert.equal(stories.level, "FAIL");
  assert.match(stories.details.join("\n"), /Priority/);
  assert.match(stories.details.join("\n"), /Why this priority/);
  assert.match(stories.details.join("\n"), /번호가 겹친다/);
  assert.match(stories.details.join("\n"), /Acceptance Scenarios/);
});

test("spec fails on duplicate FR numbers and on missing SC items", () => {
  const { rows } = checkSpec(spec({ frs: ["- **FR-001**: 하나", "- **FR-001**: 또 하나"] }).replace("- **SC-001**", "- SC 하나"), { later: false });
  assert.equal(level(rows, "spec-fr"), "FAIL");
  assert.equal(level(rows, "spec-sc"), "FAIL");
});

test("clarification marks: up to three are INFO before plan, WARN after, more than three FAIL", () => {
  const marked = (n) => spec({ frs: Array.from({ length: n }, (_, i) => `- **FR-00${i + 1}**: [NEEDS CLARIFICATION: ${i}]`) });
  assert.equal(level(checkSpec(marked(3), { later: false }).rows, "spec-clarify"), "INFO");
  assert.equal(level(checkSpec(marked(3), { later: true }).rows, "spec-clarify"), "WARN");
  assert.equal(level(checkSpec(marked(4), { later: false }).rows, "spec-clarify"), "FAIL");
});

test("checklist: missing is WARN, open items are INFO, sample items FAIL", () => {
  assert.equal(checkChecklist(null)[0].level, "WARN");
  assert.equal(level(checkChecklist("- [x] CHK001 하나\n- [ ] CHK002 둘"), "spec-checklist"), "INFO");
  assert.equal(level(checkChecklist("- [x] CHK001 하나"), "spec-checklist"), "PASS");
  assert.equal(level(checkChecklist("- [ ] CHK001 First checklist item with clear action"), "spec-checklist-placeholder"), "FAIL");
});

test("trace-source fails on an unlinked source number until it is linked or skipped", () => {
  const model = parseSpec(spec());
  const sources = [{ name: "req.md", text: source }];
  const open = traceSources(model, sources, { prefixes: ["REQ-", "BR-"], skip: [] });
  assert.equal(level(open.rows, "trace-source"), "FAIL");
  assert.match(find(open.rows, "trace-source").details[0], /^BR-02$/);
  const skipped = traceSources(model, sources, { prefixes: ["REQ-", "BR-"], skip: [["BR-02", "삭제됨"]] });
  assert.equal(level(skipped.rows, "trace-source"), "PASS");
  assert.match(traceTable(skipped.table, model, [], null).join("\n"), /\| BR-02 \| 건너뜀: 삭제됨 \|/);
  assert.match(traceTable(skipped.table, model, [], null).join("\n"), /\| REQ-001 \| FR-001 \| US1 \|/);
});

test("trace-source is skipped without sources and warns on numbers the source does not define", () => {
  const model = parseSpec(spec({ frs: ["- **FR-001**: 하나 (REQ-001, REQ-002, BR-01, BR-02, BR-15)", "- **FR-002**: 근거 없음"] }));
  assert.equal(level(traceSources(model, [], { prefixes: ["REQ-"], skip: [] }).rows, "trace-source"), "INFO");
  const { rows } = traceSources(model, [{ name: "req.md", text: source }], { prefixes: ["REQ-", "BR-"], skip: [] });
  assert.equal(level(rows, "trace-source"), "PASS");
  assert.deepEqual(find(rows, "trace-unknown").details, ["BR-15"]);
  assert.deepEqual(find(rows, "trace-bare-fr").details, ["FR-002"]);
});

test("plan passes when sections are filled and every FR is cited somewhere in the bundle", () => {
  const model = parseSpec(spec());
  const text = plan({ body: "FR-001을 다뤄요." });
  const rows = checkPlan(text, { spec: model, bundle: [{ name: "plan.md", text }, { name: "data-model.md", text: "목록 (FR-002)" }], exists: (n) => n === "data-model.md" });
  assert.deepEqual(rows.filter((r) => !["PASS", "INFO"].includes(r.level)), []);
});

test("plan fails on open clarifications and leftovers, warns on uncited FRs and missing artifacts", () => {
  const model = parseSpec(spec());
  const text = plan({ body: "FR-001만 다루고 research.md를 봐요. FR-009도 있어요.", context: "**Storage**: NEEDS CLARIFICATION\n\n```text\n# [REMOVE IF UNUSED] Option 1\n```" });
  const rows = checkPlan(text, { spec: model, bundle: [{ name: "plan.md", text }], exists: () => false });
  assert.equal(level(rows, "plan-clarify"), "FAIL");
  assert.equal(level(rows, "plan-placeholder"), "FAIL");
  assert.equal(level(rows, "plan-artifacts"), "WARN");
  const trace = find(rows, "trace-fr-plan");
  assert.equal(trace.level, "WARN");
  assert.match(trace.details.join("\n"), /이어지지 않은 FR: FR-002/);
  assert.match(trace.details.join("\n"), /spec에 없는 FR 번호: FR-009/);
});

test("parseTasks reads id, parallel mark, story label, phase and path", () => {
  const { tasks: parsed, malformed } = parseTasks(goodTasks);
  assert.equal(malformed.length, 0);
  assert.deepEqual(parsed.map((t) => [t.id, t.parallel, t.story, t.phase.story, t.hasPath]), [["T001", false, null, null, false], ["T002", true, 1, 1, true], ["T003", false, 2, 2, true], ["T004", false, null, null, true]]);
});

test("well-formed tasks pass", () => {
  const rows = checkTasks(goodTasks, { spec: parseSpec(spec()) });
  assert.deepEqual(rows.filter((r) => r.level !== "PASS"), []);
});

test("tasks fail on malformed lines, duplicate ids, and stories without tasks", () => {
  const text = tasks({ us1: ["- [ ] [US1] 번호 없는 작업", "- [ ] T001 [US1] 겹치는 번호 src/a.js (FR-001)"], us2: ["- [ ] T003 이야기 표시 없는 작업 src/b.js (FR-002)", "- [ ] T004 [US9] 없는 이야기 src/c.js"] });
  const rows = checkTasks(text, { spec: parseSpec(spec()) });
  assert.equal(level(rows, "tasks-format"), "FAIL");
  assert.equal(level(rows, "tasks-ids"), "FAIL");
  const storyRow = find(rows, "tasks-story");
  assert.equal(storyRow.level, "FAIL");
  assert.match(storyRow.details.join("\n"), /spec에 없는 이야기 \[US9\]/);
  assert.match(storyRow.details.join("\n"), /\[US2\] 표시가 없다/);
  assert.match(storyRow.details.join("\n"), /작업이 없는 이야기: US2/);
});

test("tasks warn on label and phase mismatch, missing paths, and uncited FRs", () => {
  const text = tasks({ us1: ["- [ ] T002 [US2] 다른 이야기 표시 (FR-001)"], us2: ["- [ ] T003 [US1] 경로 없는 작업"], polish: ["- [ ] T004 [US1] 마무리 src/x.js"] });
  const rows = checkTasks(text, { spec: parseSpec(spec()) });
  assert.equal(level(rows, "tasks-story"), "PASS");
  assert.equal(find(rows, "tasks-phase").details.length, 3);
  assert.equal(find(rows, "tasks-path").details.length, 2);
  assert.match(find(rows, "trace-fr-tasks").details[0], /FR-002/);
});

test("tasks fail when sample tasks from the template remain", () => {
  const rows = checkTasks(`${goodTasks}\n<!-- IMPORTANT: The tasks below are SAMPLE TASKS -->\n`, { spec: parseSpec(spec()) });
  assert.equal(level(rows, "tasks-placeholder"), "FAIL");
});

test("traceTable lists plan documents and tasks per FR", () => {
  const model = parseSpec(spec());
  const table = traceTable(null, model, [{ name: "plan.md", text: "FR-001~FR-002" }], goodTasks).join("\n");
  assert.match(table, /\| FR-001 \| plan\.md \| T002 \|/);
  assert.match(table, /\| FR-002 \| plan\.md \| T003 \|/);
});

test("FR story tags: missing tags are INFO, unknown stories WARN, and tags fill the story column for rule numbers", () => {
  const bare = checkSpec(spec({ frs: ["- **FR-001**: 하나 (REQ-001)", "- **FR-002**: 둘 (BR-01) [공통]"] }), { later: false }).rows;
  assert.equal(level(bare, "spec-fr-story"), "INFO");
  assert.match(find(bare, "spec-fr-story").details.join("\n"), /FR-001/);
  assert.doesNotMatch(find(bare, "spec-fr-story").details.join("\n"), /FR-002/);
  const stranger = checkSpec(spec({ frs: ["- **FR-001**: 하나 (REQ-001) [US1, US9]"] }), { later: false }).rows;
  assert.equal(level(stranger, "spec-fr-story"), "WARN");
  const model = parseSpec(spec({ frs: ["- **FR-001**: 하나 (REQ-001, BR-01) [US1·US2]", "- **FR-002**: 둘 (REQ-002) [US2]"] }));
  const { table } = traceSources(model, [{ name: "req.md", text: source }], { prefixes: ["REQ-", "BR-"], skip: [] });
  assert.deepEqual(table.find((t) => t.id === "BR-01").stories, ["US1", "US2"]);
});

test("an FR that cites only a decision number is not a bare FR", () => {
  const model = parseSpec(spec({ frs: ["- **FR-001**: 하나 (REQ-001, REQ-002, BR-01) [US1]", "- **FR-002**: 한국어만 (D5) [공통]", "- **FR-003**: 근거 없음 [공통]"] }));
  const { rows } = traceSources(model, [{ name: "req.md", text: source }], { prefixes: ["REQ-", "BR-"], skip: [["BR-02", ""]] });
  assert.deepEqual(find(rows, "trace-bare-fr").details, ["FR-003"]);
});
