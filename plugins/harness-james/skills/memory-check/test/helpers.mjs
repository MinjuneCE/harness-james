import assert from "node:assert/strict";
import { spawnSync, execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const SKILL = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const BIN = join(SKILL, "bin", "memory-check.mjs");
export const FIXTURES = join(SKILL, "test", "fixtures");
export const SLUG = "-p-proj";
export const NOW = "2026-11-30T00:00:00.000Z";

const roots = [];
export function cleanup() {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
}

export function setup(fixture) {
  const root = mkdtempSync(join(tmpdir(), "memory-check-"));
  roots.push(root);
  const cfg = join(root, "cfg");
  const projects = join(cfg, "projects", SLUG);
  const mem = join(projects, "memory");
  mkdirSync(mem, { recursive: true });
  cpSync(join(FIXTURES, fixture), mem, { recursive: true });
  const proj = join(root, "proj");
  mkdirSync(join(proj, "docs", "alpha"), { recursive: true });
  mkdirSync(join(proj, "tools"), { recursive: true });
  writeFileSync(join(proj, "docs", "alpha", "README.md"), "alpha\n");
  writeFileSync(join(proj, "tools", "beta.sh"), "echo beta\n");
  const g = (...a) => execFileSync("git", ["-C", proj, ...a], { stdio: "ignore" });
  g("init", "-q", "-b", "work");
  g("add", ".");
  g("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "-m", "init");
  const state = join(root, "state");
  const env = { HOME: root, CLAUDE_CONFIG_DIR: cfg, MEMORY_GUARD_STATE_DIR: state, MEMORY_CHECK_NOW: NOW, CLAUDE_PROJECT_DIR: "", CLAUDE_CODE_PROJECT_DIR_NAME: "", XDG_STATE_HOME: "", MEMORY_CHECK_MANAGED_SETTINGS: join(root, "no-managed-settings.json") };
  return { root, cfg, projects, mem, proj, state, env };
}

export function run(ctx, args, { cwd = ctx.proj, env = {} } = {}) {
  const r = spawnSync(process.execPath, [BIN, ...args], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, ...ctx.env, ...env },
  });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

export function check(ctx, extra = [], opts = {}) {
  const r = run(ctx, ["--memory-dir", ctx.mem, "--json", ...extra], opts);
  assert.ok(r.status === 0 || r.status === 1, `exit ${r.status}: ${r.stderr}`);
  return { ...JSON.parse(r.stdout), status: r.status };
}

export const findingsOf = (report, id) => {
  const c = report.checks.find((x) => x.id === id);
  assert.ok(c, `check ${id} missing`);
  return c.findings;
};
export const withVerdict = (report, id, verdict) => findingsOf(report, id).filter((f) => f.verdict === verdict);

export const memFile = (ctx, f) => join(ctx.mem, f);
export const write = (ctx, f, text) => writeFileSync(memFile(ctx, f), text);
export const read = (ctx, f) => readFileSync(memFile(ctx, f), "utf8");
export const edit = (ctx, f, from, to) => {
  const t = read(ctx, f);
  assert.ok(t.includes(from), `${f} lacks ${from}`);
  write(ctx, f, t.replace(from, to));
};

export function memoryFile({ name, type = "project", description = "desc", modified = "2026-11-20T00:00:00.000Z", body = "body" }) {
  return ["---", `name: ${name}`, `description: ${description}`, "metadata:", `  type: ${type}`, ...(modified ? [`  modified: ${modified}`] : []), "---", "", body, ""].join("\n");
}

export function tree(dir) {
  const out = {};
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    const s = statSync(p);
    out[f] = s.isDirectory() ? tree(p) : `${s.size}:${s.mtimeMs}`;
  }
  return out;
}
