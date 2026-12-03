import { test, after } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { setup, check, cleanup, findingsOf } from "./helpers.mjs";

after(cleanup);

const use = (name, input) => JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", name, input }] } });

function transcript(ctx, id, lines, mtime) {
  const f = join(ctx.projects, `${id}.jsonl`);
  writeFileSync(f, lines.join("\n") + "\n");
  if (mtime) utimesSync(f, new Date(mtime), new Date(mtime));
}

const usageOf = (r) => findingsOf(r, "usage")[0];

test("usage is off unless --usage is given", () => {
  const r = check(setup("v0"));
  assert.ok(!r.checks.some((c) => c.id === "usage"));
});

test("usage counts Read and redirect-free Bash reads of memory bodies per file and per session", () => {
  const ctx = setup("hub");
  const m = ctx.mem;
  transcript(ctx, "s1", [
    use("Read", { file_path: `${m}/project_alpha.md` }),
    use("Bash", { command: `cat ${m}/reference_gamma.md` }),
    use("Bash", { command: `sed -n 1,5p ${m}/project_alpha.md 2>/dev/null` }),
    use("Read", { file_path: `${m}/MEMORY.md` }),
  ]);
  transcript(ctx, "s2", [
    use("Bash", { command: `grep -n x ${m}/hub_ops.md` }),
    use("Bash", { command: `cat ${m}/project_beta.md > /tmp/copy.md` }),
    use("Write", { file_path: `${m}/project_alpha.md`, content: "x" }),
    use("Read", { file_path: `${m}/project_alpha.md` }),
  ]);
  transcript(ctx, "s3", ["not json", use("Read", { file_path: "/elsewhere/project_alpha.md" })]);
  const u = usageOf(check(ctx, ["--usage"]));
  assert.equal(u.verdict, "INFO");
  assert.equal(u.data.sessions, 3);
  assert.equal(u.data.sessionsWithReads, 2);
  assert.equal(u.data.sessionsReadOnly, 1);
  const files = Object.fromEntries(u.data.files.map((f) => [f.file, f]));
  assert.deepEqual([files["project_alpha.md"].reads, files["project_alpha.md"].sessions], [3, 2]);
  assert.equal(files["reference_gamma.md"].reads, 1);
  assert.equal(files["project_beta.md"], undefined);
  assert.equal(files["MEMORY.md"], undefined);
  assert.equal(u.data.hubs.find((h) => h.file === "hub_ops.md").reads, 1);
  const folded = u.data.folded;
  assert.equal(folded.reads, 3);
  assert.deepEqual(folded.files.map((f) => f.file), ["project_alpha.md"]);
  assert.ok(u.data.neverRead.includes("project_beta.md"));
});

test("usage --since skips transcripts last changed before the date", () => {
  const ctx = setup("v0");
  transcript(ctx, "old", [use("Read", { file_path: `${ctx.mem}/project_alpha.md` })], "2026-10-01T00:00:00Z");
  transcript(ctx, "new", [use("Read", { file_path: `${ctx.mem}/project_beta.md` })], "2026-11-29T00:00:00Z");
  const u = usageOf(check(ctx, ["--usage", "--since", "2026-11-01"]));
  assert.equal(u.data.sessions, 1);
  assert.deepEqual(u.data.files.map((f) => f.file), ["project_beta.md"]);
  assert.equal(u.data.since, "2026-11-01");
});

test("usage also counts reads through another path to the same project folder", () => {
  const ctx = setup("v0");
  transcript(ctx, "s1", [use("Bash", { command: `head -3 ~/.claude-alt/projects/-p-proj/memory/project_alpha.md` })]);
  const u = usageOf(check(ctx, ["--usage"]));
  assert.equal(u.data.files[0].file, "project_alpha.md");
});
