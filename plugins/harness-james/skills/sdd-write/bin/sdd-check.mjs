#!/usr/bin/env node
// sdd-check: spec-kit 기능 폴더의 spec·plan·tasks를 형식과 번호 잇기로 맞춰 본다. 읽기만 한다.
//   node bin/sdd-check.mjs <기능 폴더> [--stage spec|plan|tasks] [--source <파일>]… [--ids <접두어,…>] [--skip <번호,…>] [--table] [--verbose]
//   --source는 실행한 폴더 기준, sdd.json의 sources는 기능 폴더 기준이다.
//   종료 코드: 0 FAIL 없음(WARN은 있을 수 있음), 1 FAIL 있음, 2 인자 오류·설정 오류·폴더 없음·프로젝트 폴더 밖의 폴더
//   기능 폴더는 프로젝트 폴더(CLAUDE_PROJECT_DIR, 없으면 현재 폴더) 안이어야 한다(SDD_CHECK_EXTRA_ROOT는 시험용).
//   decision-check는 같은 플러그인의 이웃 스킬 decision-log에서 찾는다.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { checkChecklist, checkPlan, checkSpec, checkTasks, traceSources, traceTable } from "../lib/checks.mjs";

const USAGE = "사용: sdd-check.mjs <기능 폴더> [--stage spec|plan|tasks] [--source <파일>]… [--ids <접두어,…>] [--skip <번호,…>] [--table] [--verbose]";
const STAGES = ["spec", "plan", "tasks"];
const HERE = dirname(fileURLToPath(import.meta.url));
const DECISION_CHECK = resolve(HERE, "..", "..", "decision-log", "bin", "decision-check.mjs");
const PROJECT_ROOT = resolve(process.env.CLAUDE_PROJECT_DIR || process.cwd());

function inProject(path) {
  const real = realpathSync(path);
  const roots = [PROJECT_ROOT, process.env.SDD_CHECK_EXTRA_ROOT].filter((r) => r && existsSync(r)).map((r) => realpathSync(r));
  return roots.some((r) => real === r || real.startsWith(r + sep));
}

function fail(message) {
  console.error(`sdd-check: ${message}`);
  process.exit(2);
}

const args = process.argv.slice(2);
const cli = { sources: [], ids: null, skip: null, stage: null, table: false, verbose: false };
let dir = null;
const csv = (v) => (v || fail(USAGE)).split(",").map((s) => s.trim()).filter(Boolean);
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--stage") cli.stage = args[++i] || fail(USAGE);
  else if (a === "--source") cli.sources.push(resolve(args[++i] || fail(USAGE)));
  else if (a === "--ids") cli.ids = csv(args[++i]);
  else if (a === "--skip") cli.skip = csv(args[++i]);
  else if (a === "--table") cli.table = true;
  else if (a === "--verbose") cli.verbose = true;
  else if (a.startsWith("--")) fail(`모르는 인자 ${a}. ${USAGE}`);
  else if (dir === null) dir = a;
  else fail(USAGE);
}
if (!dir) fail(USAGE);
if (cli.stage && !STAGES.includes(cli.stage)) fail(`--stage는 ${STAGES.join("·")} 가운데 하나다`);
const root = resolve(dir);
if (!existsSync(root) || !statSync(root).isDirectory()) fail(`폴더가 아니다: ${root}`);
if (!inProject(root)) fail(`프로젝트 폴더(${PROJECT_ROOT}) 밖의 기능 폴더다: ${root}\n  프로젝트 루트에서 부르거나 CLAUDE_PROJECT_DIR을 그 프로젝트로 두고 다시 검사한다`);

const configPath = join(root, "sdd.json");
let config = {};
if (existsSync(configPath)) {
  try {
    config = JSON.parse(readFileSync(configPath, "utf8"));
  } catch (e) {
    fail(`sdd.json을 읽지 못했다: ${e.message}`);
  }
}
const sourcePaths = cli.sources.length ? cli.sources : (config.sources || []).map((s) => resolve(root, s));
const prefixes = cli.ids || config.ids || [];
const skipEntries = cli.skip ? cli.skip.map((id) => [id, ""]) : Array.isArray(config.skip) ? config.skip.map((id) => [id, ""]) : Object.entries(config.skip || {});
const deferEntries = Object.entries(config.defer || {});
for (const p of sourcePaths) if (!existsSync(p)) fail(`근거 문서가 없다: ${p}`);

const read = (name) => (existsSync(join(root, name)) ? readFileSync(join(root, name), "utf8") : null);
const texts = { spec: read("spec.md"), plan: read("plan.md"), tasks: read("tasks.md") };
const furthest = [...STAGES].reverse().find((s) => texts[s] !== null);
const target = cli.stage || furthest;
if (!target) fail(`spec.md가 없다: ${root}`);
const through = STAGES.slice(0, STAGES.indexOf(target) + 1);

function walk(folder) {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(folder, e.name)) : [join(folder, e.name)]));
}
const bundleFiles = ["plan.md", "research.md", "data-model.md", "quickstart.md"].map((f) => join(root, f)).filter(existsSync).concat(walk(join(root, "contracts")));
const bundle = bundleFiles.filter((f) => statSync(f).size < 1_000_000).map((f) => ({ name: relative(root, f), text: readFileSync(f, "utf8") }));

const started = Date.now();
const rows = [];
let spec = null;
let table = null;
let deferred = [];
for (const stage of through) {
  if (texts[stage] === null) {
    rows.push({ level: "FAIL", id: `${stage}-file`, doc: `${stage}.md`, summary: `${target} 단계인데 ${stage}.md가 없다`, details: [] });
    continue;
  }
  if (stage === "spec") {
    const result = checkSpec(texts.spec, { later: target !== "spec" });
    spec = result.spec;
    rows.push(...result.rows, ...checkChecklist(read("checklists/requirements.md")));
    const traced = traceSources(spec, sourcePaths.map((p) => ({ name: p, text: readFileSync(p, "utf8") })), { prefixes, skip: skipEntries, defer: deferEntries });
    table = traced.table;
    deferred = traced.deferred || [];
    rows.push(...traced.rows);
  }
  if (stage === "plan") rows.push(...checkPlan(texts.plan, { spec, bundle, exists: (name) => existsSync(join(root, name)), deferred, prefixes }));
  if (stage === "tasks") rows.push(...checkTasks(texts.tasks, { spec }));
}

if (!existsSync(join(root, "decisions.md"))) {
  rows.push({ level: "WARN", id: "decisions", doc: "decisions.md", summary: "결정 기록이 없다 (decision-log 스킬의 양식으로 만든다)", details: [] });
} else if (!existsSync(DECISION_CHECK)) {
  rows.push({ level: "INFO", id: "decisions", doc: "decisions.md", summary: "decision-check를 찾지 못해 결정 반영 확인을 건너뛴다", details: [] });
} else {
  const r = spawnSync(process.execPath, [DECISION_CHECK, root], { encoding: "utf8" });
  const out = (r.stdout || "").trimEnd().split("\n");
  const total = out.find((l) => l.startsWith("결과:")) || `종료 코드 ${r.status}`;
  const warns = Number((/WARN (\d+)/.exec(total) || [0, 0])[1]);
  const level = r.status === 0 ? (warns ? "WARN" : "PASS") : "FAIL";
  const detail = out.filter((l) => /^(FAIL|WARN)/.test(l));
  rows.push({ level, id: "decisions", doc: "decisions.md", summary: `decision-check ${total.replace(/ · [\d.]+s$/, "")}`, details: level === "PASS" ? [] : [...detail, (r.stderr || "").trim()].filter(Boolean) });
}

const shown = cli.verbose ? rows : rows.filter((r) => r.level !== "PASS" || /-(stories|fr)$|^trace-(source|fr-plan|fr-tasks|defer-plan)$|^tasks-(format|story)$/.test(r.id));
const shownRoot = relative(process.cwd(), root);
console.log(`기능 폴더 ${shownRoot.startsWith("..") ? root : shownRoot || "."} · 단계 ${target}${cli.stage ? "" : "(있는 문서로 정함)"}`);
for (const r of shown) {
  console.log(`${r.level.padEnd(4)}  ${r.id.padEnd(16)}  ${r.doc}  ${r.summary}`);
  if (r.level !== "PASS") for (const line of r.details) console.log(`        ${line}`);
}
if (cli.table) {
  const lines = traceTable(table, spec, target === "spec" ? [] : bundle, through.includes("tasks") ? texts.tasks : null);
  if (lines.length) console.log(`\n${lines.join("\n")}\n`);
}
const count = (level) => rows.filter((r) => r.level === level).length;
console.log(`결과: FAIL ${count("FAIL")} · WARN ${count("WARN")} · INFO ${count("INFO")} · ${((Date.now() - started) / 1000).toFixed(2)}s`);
process.exit(count("FAIL") ? 1 : 0);
