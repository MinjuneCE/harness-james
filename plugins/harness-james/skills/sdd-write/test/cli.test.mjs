import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { goodTasks, ledger, plan, source, spec } from "./fixtures.mjs";

const BIN = join(dirname(fileURLToPath(import.meta.url)), "..", "bin", "sdd-check.mjs");
const run = (...args) => spawnSync(process.execPath, [BIN, ...args], { encoding: "utf8", env: { ...process.env, SDD_CHECK_EXTRA_ROOT: tmpdir() } });
function runIn(cwd, extraEnv, ...args) {
  const env = { ...process.env, SDD_CHECK_EXTRA_ROOT: "", ...extraEnv };
  if (!("CLAUDE_PROJECT_DIR" in extraEnv)) delete env.CLAUDE_PROJECT_DIR;
  return spawnSync(process.execPath, [BIN, ...args], { encoding: "utf8", cwd, env });
}
const runStrict = (...args) => runIn(dirname(BIN), {}, ...args);

function feature(files) {
  const dir = mkdtempSync(join(tmpdir(), "sdd-write-"));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
}

const CHECKLIST = "- [x] CHK001 구현 세부가 없어요\n";
const CONFIG = JSON.stringify({ sources: ["req.md"], ids: ["REQ-", "BR-"], skip: { "BR-02": "삭제됨" } });
const full = () => ({ "spec.md": spec(), "decisions.md": ledger, "checklists/requirements.md": CHECKLIST, "req.md": source, "sdd.json": CONFIG });

test("argument, folder and config errors exit 2", () => {
  assert.equal(run().status, 2);
  assert.equal(run("/nonexistent/folder").status, 2);
  assert.equal(run(feature({ "notes.md": "x" })).status, 2);
  assert.equal(run(feature(full()), "--stage", "review").status, 2);
  assert.equal(run(feature(full()), "--nope").status, 2);
  const badConfig = run(feature({ ...full(), "sdd.json": "{" }));
  assert.equal(badConfig.status, 2);
  assert.match(badConfig.stderr, /sdd\.json을 읽지 못했다/);
  const noSource = run(feature({ ...full(), "sdd.json": JSON.stringify({ sources: ["missing.md"], ids: ["REQ-"] }) }));
  assert.equal(noSource.status, 2);
  assert.match(noSource.stderr, /근거 문서가 없다/);
});

test("a feature folder outside the project folder is refused with exit 2", () => {
  const r = runStrict(feature(full()));
  assert.equal(r.status, 2);
  assert.match(r.stderr, /프로젝트 폴더\(.*\) 밖의 기능 폴더다/);
  assert.equal(r.stdout, "");
});

test("a feature folder inside the current folder or CLAUDE_PROJECT_DIR is checked", () => {
  const project = mkdtempSync(join(tmpdir(), "sdd-project-"));
  const dir = join(project, "specs", "001-sample");
  for (const [name, text] of Object.entries(full())) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  assert.equal(runIn(project, {}, dir).status, 0, "the current folder is the project when CLAUDE_PROJECT_DIR is unset");
  assert.equal(runIn(dirname(BIN), { CLAUDE_PROJECT_DIR: project }, dir).status, 0, "CLAUDE_PROJECT_DIR is the project when set");
  assert.equal(runIn(project, { CLAUDE_PROJECT_DIR: feature(full()) }, dir).status, 2, "CLAUDE_PROJECT_DIR wins over the current folder");
});

test("a complete spec folder exits 0 and reads sources, prefixes and skips from sdd.json", () => {
  const r = run(feature(full()));
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /단계 spec\(있는 문서로 정함\)/);
  assert.match(r.stdout, /PASS {2}trace-source {6}spec\.md {2}근거 번호 3개가 모두 spec에 이어져 있다 \(건너뜀 BR-02\)/);
  assert.match(r.stdout, /결과: FAIL 0 · WARN 0 · INFO 0/);
});

test("an unlinked source number exits 1, and command-line flags override sdd.json", () => {
  const dir = feature(full());
  const r = run(dir, "--skip", "BR-99");
  assert.equal(r.status, 1);
  assert.match(r.stdout, /FAIL {2}trace-source/);
  assert.match(r.stdout, /BR-02/);
  assert.equal(run(dir, "--ids", "REQ-").status, 0);
});

test("--stage requires every document up to that stage", () => {
  const r = run(feature(full()), "--stage", "tasks");
  assert.equal(r.status, 1);
  assert.match(r.stdout, /FAIL {2}plan-file/);
  assert.match(r.stdout, /FAIL {2}tasks-file/);
});

test("a folder through tasks is checked across spec, plan and tasks, and --table prints both tables", () => {
  const r = run(feature({ ...full(), "plan.md": plan(), "tasks.md": goodTasks, "contracts/api.md": "FR-002" }), "--table", "--verbose");
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /단계 tasks/);
  assert.match(r.stdout, /PASS {2}trace-fr-plan/);
  assert.match(r.stdout, /PASS {2}trace-fr-tasks/);
  assert.match(r.stdout, /PASS {2}tasks-story {7}tasks\.md {2}이야기 2개에 모두 작업이 있다 \(US1 1 · US2 1 · 이야기 밖 2\)/);
  assert.match(r.stdout, /\| REQ-001 \| FR-001 \| US1 \|/);
  assert.match(r.stdout, /PASS {2}spec-scenarios/);
  assert.match(r.stdout, /PASS {2}trace-unknown/);
  assert.match(r.stdout, /\| FR-002 \| plan\.md, contracts\/api\.md \| T003 \|/);
});

test("decision-check results are folded in, and a missing ledger is a warning", () => {
  const stale = run(feature({ ...full(), "spec.md": spec().replace("**반영한 결정**: 없음", "**반영한 결정**: ~D7") }));
  assert.equal(stale.status, 1);
  assert.match(stale.stdout, /FAIL {2}decisions {9}decisions\.md {2}decision-check 결과: FAIL 1/);
  const { "decisions.md": _, ...withoutLedger } = full();
  const missing = run(feature(withoutLedger));
  assert.equal(missing.status, 0);
  assert.match(missing.stdout, /WARN {2}decisions {9}decisions\.md {2}결정 기록이 없다/);
});

test("the checker never writes into the feature folder", () => {
  const dir = feature({ ...full(), "plan.md": plan(), "tasks.md": goodTasks });
  const snapshot = () => readdirSync(dir, { recursive: true }).sort().map((f) => [f, statSync(join(dir, f)).isFile() ? readFileSync(join(dir, f), "utf8") : null]);
  const before = snapshot();
  run(dir, "--table");
  assert.deepEqual(snapshot(), before);
});

test("defer in sdd.json hands a source number to plan: not required in spec, required in the plan bundle", () => {
  const config = JSON.stringify({ sources: ["req.md"], ids: ["REQ-", "BR-", "UI-"], skip: { "BR-02": "삭제됨" }, defer: { "UI-01": "화면 설계로" } });
  const req = `${source}\n| 번호 | 동작 |\n|---|---|\n| UI-01 | 목록 표 |\n`;
  const atSpec = run(feature({ ...full(), "req.md": req, "sdd.json": config }), "--table");
  assert.equal(atSpec.status, 0, atSpec.stdout);
  assert.match(atSpec.stdout, /PASS {2}trace-source .*plan으로 넘김 1개/);
  assert.match(atSpec.stdout, /\| UI-01 \| plan으로: 화면 설계로 \|/);
  const noDefer = run(feature({ ...full(), "req.md": req, "sdd.json": JSON.stringify({ sources: ["req.md"], ids: ["REQ-", "BR-", "UI-"], skip: { "BR-02": "삭제됨" } }) }));
  assert.equal(noDefer.status, 1);
  const missing = run(feature({ ...full(), "req.md": req, "sdd.json": config, "plan.md": plan() }));
  assert.match(missing.stdout, /WARN {2}trace-defer-plan .*1개가 plan 묶음에 없다/);
  const covered = run(feature({ ...full(), "req.md": req, "sdd.json": config, "plan.md": plan({ body: "FR-001과 FR-002를 다루고 목록은 표로 그려요(UI-01)." }) }));
  assert.match(covered.stdout, /PASS {2}trace-defer-plan/);
});
