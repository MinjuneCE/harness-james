import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { finding, makeWorkspace, run, writeJudgment, writeRefutation } from "./fixture.mjs";

let fx;
let stubDir;
before(() => {
  fx = makeWorkspace();
  stubDir = join(fx.ws, "stub-bin");
  mkdirSync(stubDir, { recursive: true });
  writeFileSync(join(stubDir, "caffeinate"), "#!/bin/sh\nsleep 30\n");
  chmodSync(join(stubDir, "caffeinate"), 0o755);
});
after(() => fx.cleanup());

const PREPARE_ARGS = ["demo", "feat/x", "--no-fetch", "--season", "off"];
const runDirOf = (out) => join(fx.ws, out.match(/^RUN_DIR=(.+)$/m)[1]);
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const commandOf = (pid) => spawnSync("ps", ["-p", String(pid), "-o", "command="], { encoding: "utf8" }).stdout.trim();
function waitGone(pid) {
  for (let i = 0; i < 40 && alive(pid) && commandOf(pid); i++) spawnSync("sleep", ["0.05"]);
  return !commandOf(pid);
}

test("macOS에서 prepare가 caffeinate -s -i를 띄우고 report가 끈다", { skip: process.platform !== "darwin" }, () => {
  const env = { VERIFY_NO_KEEP_AWAKE: "0", PATH: `${stubDir}:${process.env.PATH}` };
  const p = run(fx.ws, "prepare.mjs", PREPARE_ARGS, { env });
  assert.equal(p.code, 0, p.err);
  assert.match(p.out, /^깨어 있기: caffeinate -s -i/m, "prepare 출력에 깨어 있기 줄이 있어야 함");
  const runDir = runDirOf(p.out);
  const pid = Number(readFileSync(join(runDir, "caffeinate.pid"), "utf8"));
  assert.match(commandOf(pid), /caffeinate -s -i -t 14400$/, "전원 연결 잠자기·유휴 잠자기를 막고 4시간 상한으로 떠야 함");

  const ctx = JSON.parse(readFileSync(join(runDir, "context.json"), "utf8"));
  writeJudgment(runDir, ctx, "SEC", []);
  writeJudgment(runDir, ctx, "REL", [finding("F-REL-1", "REL-01")]);
  writeRefutation(runDir, ctx, "r1", [{ finding_id: "F-REL-1", verdict: "upheld", reason: "확인" }]);
  assert.equal(run(fx.ws, "score.mjs", [ctx.run_dir, "--quiet"]).code, 0);
  const r = run(fx.ws, "report.mjs", [ctx.run_dir], { env });
  assert.equal(r.code, 0, r.err);
  assert.ok(!existsSync(join(runDir, "caffeinate.pid")), "report 뒤에는 pid 파일이 없어야 함");
  assert.ok(waitGone(pid), "report가 caffeinate를 꺼야 함");
});

test("VERIFY_NO_KEEP_AWAKE=1이면 caffeinate를 띄우지 않는다", () => {
  const p = run(fx.ws, "prepare.mjs", PREPARE_ARGS, { env: { PATH: `${stubDir}:${process.env.PATH}` } });
  assert.equal(p.code, 0, p.err);
  assert.ok(!existsSync(join(runDirOf(p.out), "caffeinate.pid")), "시험 기본값(끔)에서는 pid 파일이 없어야 함");
});
