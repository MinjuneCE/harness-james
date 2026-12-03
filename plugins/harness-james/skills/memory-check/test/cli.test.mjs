import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync, readFileSync, existsSync, realpathSync, symlinkSync, linkSync } from "node:fs";
import { join } from "node:path";
import { setup, run, check, cleanup, tree, SKILL, write, read } from "./helpers.mjs";
import { DEFAULTS } from "../lib/config.mjs";

after(cleanup);

test("the markdown report opens with the verdict counts", () => {
  const ctx = setup("v0");
  const r = run(ctx, ["--memory-dir", ctx.mem]);
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.split("\n");
  assert.match(lines[0], /^# /);
  const summary = lines.slice(0, 8).find((l) => /FAIL \d+ · WARN \d+ · INFO \d+ · PASS \d+/.test(l));
  assert.ok(summary, r.stdout.slice(0, 400));
  for (const id of ["짝 맞추기", "예산", "형식", "링크", "포인터", "상시", "중복", "오래된", "스냅숏"]) assert.match(r.stdout, new RegExp(`## .*${id}`));
});

test("exit code is 1 when any check fails", () => {
  const ctx = setup("v0");
  write(ctx, "MEMORY.md", read(ctx, "MEMORY.md") + "- [Ghost](ghost.md) — ghost\n");
  assert.equal(run(ctx, ["--memory-dir", ctx.mem]).status, 1);
});

test("the memory folder is never written, and --out inside it is refused with exit 2", () => {
  const ctx = setup("hub");
  const before = tree(ctx.mem);
  const out = join(ctx.root, "report.md");
  assert.equal(run(ctx, ["--memory-dir", ctx.mem, "--usage", "--out", out]).status, 0);
  assert.ok(existsSync(out));
  assert.match(readFileSync(out, "utf8"), /^# /);
  const bad = run(ctx, ["--memory-dir", ctx.mem, "--out", join(ctx.mem, "report.md")]);
  assert.equal(bad.status, 2);
  assert.deepEqual(tree(ctx.mem), before);
});

test("--out into the memory folder through a different letter case is refused when the disk ignores case", (t) => {
  const ctx = setup("v0");
  const upper = ctx.mem.replace(/memory$/, "MEMORY");
  if (!existsSync(upper)) { t.skip("case-sensitive file system"); return; }
  const before = tree(ctx.mem);
  assert.equal(run(ctx, ["--memory-dir", ctx.mem, "--out", join(upper, "r.md")]).status, 2);
  assert.deepEqual(tree(ctx.mem), before);
});

test("--out through a symlink or hard link to a memory file is refused", () => {
  const ctx = setup("v0");
  const before = tree(ctx.mem);
  const soft = join(ctx.root, "soft.md");
  const hard = join(ctx.root, "hard.md");
  symlinkSync(join(ctx.mem, "project_alpha.md"), soft);
  linkSync(join(ctx.mem, "project_beta.md"), hard);
  assert.equal(run(ctx, ["--memory-dir", ctx.mem, "--out", soft]).status, 2);
  assert.equal(run(ctx, ["--memory-dir", ctx.mem, "--out", hard]).status, 2);
  const dangling = join(ctx.root, "dangling.md");
  symlinkSync(join(ctx.mem, "new_from_link.md"), dangling);
  assert.equal(run(ctx, ["--memory-dir", ctx.mem, "--out", dangling]).status, 2);
  assert.deepEqual(tree(ctx.mem), before);
  const plain = join(ctx.root, "plain.md");
  assert.equal(run(ctx, ["--memory-dir", ctx.mem, "--out", plain]).status, 0);
  assert.equal(run(ctx, ["--memory-dir", ctx.mem, "--out", plain]).status, 0);
});

test("errors exit 2: unknown option, missing folder, broken config", () => {
  const ctx = setup("v0");
  assert.equal(run(ctx, ["--nope"]).status, 2);
  assert.equal(run(ctx, ["--memory-dir", join(ctx.root, "missing")]).status, 2);
  assert.equal(run(ctx, ["--since", "yesterday", "--usage", "--memory-dir", ctx.mem]).status, 2);
  writeFileSync(join(ctx.projects, "memory-check.json"), "{ broken");
  assert.equal(run(ctx, ["--memory-dir", ctx.mem]).status, 2);
  writeFileSync(join(ctx.projects, "memory-check.json"), JSON.stringify({ budget: { indexBytes: "big" } }));
  assert.equal(run(ctx, ["--memory-dir", ctx.mem]).status, 2);
});

test("without --memory-dir the folder comes from the config dir and the project slug", () => {
  const ctx = setup("v0");
  const cwd = join(ctx.root, "p", "proj");
  mkdirSync(cwd, { recursive: true });
  const expected = join(ctx.cfg, "projects", realpathSync(cwd).replace(/[^A-Za-z0-9]/g, "-"), "memory");
  const missing = run(ctx, ["--json"], { cwd });
  assert.equal(missing.status, 2);
  assert.match(missing.stderr, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});

test("without --memory-dir the project settings autoMemoryDirectory wins, local settings first", () => {
  const ctx = setup("v0");
  mkdirSync(join(ctx.proj, ".claude"), { recursive: true });
  writeFileSync(join(ctx.proj, ".claude", "settings.json"), JSON.stringify({ autoMemoryDirectory: "/nowhere/memory" }));
  writeFileSync(join(ctx.proj, ".claude", "settings.local.json"), JSON.stringify({ autoMemoryDirectory: ctx.mem.replace(ctx.root, "~") }));
  const r = run(ctx, ["--json"], { cwd: join(ctx.proj, "docs") });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.memoryDir, ctx.mem);
  assert.equal(out.configPath, join(ctx.projects, "memory-check.json"));
  assert.equal(out.configFound, false);
});

test("without project settings the user settings autoMemoryDirectory is used, then CLAUDE_CODE_PROJECT_DIR_NAME", () => {
  const ctx = setup("v0");
  writeFileSync(join(ctx.cfg, "settings.json"), JSON.stringify({ autoMemoryDirectory: ctx.mem }));
  const r = run(ctx, ["--json"]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).memoryDir, ctx.mem);
  writeFileSync(join(ctx.cfg, "settings.json"), "{}");
  const named = run(ctx, ["--json"], { env: { CLAUDE_CODE_PROJECT_DIR_NAME: "-p-proj" } });
  assert.equal(named.status, 0, named.stderr);
  assert.equal(JSON.parse(named.stdout).memoryDir, ctx.mem);
});

test("managed settings autoMemoryDirectory wins over project local settings, as the settings precedence says", () => {
  const ctx = setup("v0");
  mkdirSync(join(ctx.proj, ".claude"), { recursive: true });
  writeFileSync(join(ctx.proj, ".claude", "settings.local.json"), JSON.stringify({ autoMemoryDirectory: "/nowhere/local" }));
  const managed = join(ctx.root, "managed-settings.json");
  writeFileSync(managed, JSON.stringify({ autoMemoryDirectory: ctx.mem }));
  const r = run(ctx, ["--json"], { env: { MEMORY_CHECK_MANAGED_SETTINGS: managed } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).memoryDir, ctx.mem);
});

test("--config points at another config file", () => {
  const ctx = setup("hub");
  const f = join(ctx.root, "alt.json");
  writeFileSync(f, JSON.stringify({ alwaysOn: ["project_alpha.md"] }));
  const r = check(ctx, ["--config", f]);
  assert.equal(r.configPath, f);
  assert.equal(r.configFound, true);
  assert.equal(r.status, 1);
});

test("the example config is valid and holds only known keys", () => {
  const ex = JSON.parse(readFileSync(join(SKILL, "memory-check.example.json"), "utf8"));
  assert.ok(Array.isArray(ex.alwaysOn) && ex.alwaysOn.length > 0);
  assert.deepEqual(Object.keys(ex).sort(), Object.keys(DEFAULTS).sort());
  for (const k of Object.keys(DEFAULTS)) if (typeof DEFAULTS[k] === "object" && !Array.isArray(DEFAULTS[k])) assert.deepEqual(Object.keys(ex[k]).sort(), Object.keys(DEFAULTS[k]).sort(), k);
  const ctx = setup("v0");
  writeFileSync(join(ctx.projects, "memory-check.json"), JSON.stringify(ex));
  assert.ok([0, 1].includes(run(ctx, ["--memory-dir", ctx.mem]).status));
});
