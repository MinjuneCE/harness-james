import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync, rmSync, realpathSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { snapshotKeyOf, snapshotDirOf } from "../lib/locate.mjs";
import { run, setup, check, cleanup, findingsOf, withVerdict, write, edit, read, memoryFile, memFile, SLUG } from "./helpers.mjs";

after(cleanup);

const kinds = (fs) => fs.map((f) => f.kind).sort();
const config = (ctx, obj) => writeFileSync(join(ctx.projects, "memory-check.json"), JSON.stringify(obj));

test("a clean flat index has no FAIL or WARN and exits 0", () => {
  const r = check(setup("v0"));
  assert.equal(r.status, 0);
  assert.equal(r.counts.FAIL, 0, JSON.stringify(r.checks, null, 1));
  assert.equal(r.counts.WARN, 0, JSON.stringify(r.checks, null, 1));
  assert.equal(r.layout, "flat");
});

test("a clean hub layout has no FAIL or WARN and exits 0", () => {
  const r = check(setup("hub"));
  assert.equal(r.status, 0);
  assert.equal(r.counts.FAIL, 0, JSON.stringify(r.checks, null, 1));
  assert.equal(r.counts.WARN, 0, JSON.stringify(r.checks, null, 1));
  assert.equal(r.layout, "hubs");
});

test("flat pairing fails on a missing target, an orphan file and a repeated line", () => {
  const ctx = setup("v0");
  rmSync(memFile(ctx, "reference_gamma.md"));
  write(ctx, "project_delta.md", memoryFile({ name: "delta" }));
  write(ctx, "MEMORY.md", read(ctx, "MEMORY.md") + "- [Alpha again](project_alpha.md) — dup\n");
  const r = check(ctx);
  assert.equal(r.status, 1);
  const fails = withVerdict(r, "pairing", "FAIL");
  assert.deepEqual(kinds(fails), ["duplicate", "missing-file", "orphan"]);
  assert.equal(fails.find((f) => f.kind === "orphan").file, "project_delta.md");
  assert.equal(fails.find((f) => f.kind === "missing-file").file, "reference_gamma.md");
  assert.equal(fails.find((f) => f.kind === "duplicate").file, "project_alpha.md");
});

test("hub pairing fails when a file is filed twice or only cross-listed, and when a hub is not in the index", () => {
  const ctx = setup("hub");
  edit(ctx, "hub_harness.md", "- [Beta tooling]", "- [Alpha design](project_alpha.md) — alpha service design notes\n- [Beta tooling]");
  edit(ctx, "MEMORY.md", "- [Gamma dashboard](reference_gamma.md) — gamma dashboard link\n", "");
  edit(ctx, "hub_harness.md", "- [Beta tooling](project_beta.md) — beta tooling for harness checks", "Also applies here:\n- [Gamma dashboard](reference_gamma.md) — gamma dashboard link (filed in hub ops)\n- [Beta tooling](project_beta.md) — beta tooling for harness checks");
  const r = check(ctx);
  const fails = withVerdict(r, "pairing", "FAIL");
  assert.ok(fails.some((f) => f.kind === "duplicate" && f.file === "project_alpha.md"), JSON.stringify(fails));
  assert.ok(fails.some((f) => f.kind === "orphan" && f.file === "reference_gamma.md"), JSON.stringify(fails));
  assert.ok(fails.some((f) => f.kind === "orphan" && f.file === "project_beta.md"), JSON.stringify(fails));

  const ctx2 = setup("hub");
  edit(ctx2, "MEMORY.md", "- [Harness](hub_harness.md) — open when building skills (1)\n", "");
  const r2 = check(ctx2);
  assert.ok(withVerdict(r2, "pairing", "FAIL").some((f) => f.kind === "hub-unlisted" && f.file === "hub_harness.md"));
});

test("cross lines must match the filed line, name the right hub and point at a real file", () => {
  const ctx = setup("hub");
  edit(ctx, "hub_ops.md", "beta tooling for harness checks (filed in hub harness)", "beta tooling, reworded (filed in hub ops)");
  edit(ctx, "hub_ops.md", "Also applies here (filed in another hub or always-on):\n", "Also applies here (filed in another hub or always-on):\n- [Ghost](project_ghost.md) — gone (filed in hub harness)\n");
  const r = check(ctx);
  const f = findingsOf(r, "pairing");
  assert.ok(f.some((x) => x.verdict === "WARN" && x.kind === "cross-mismatch" && x.file === "project_beta.md"), JSON.stringify(f));
  assert.ok(f.some((x) => x.verdict === "WARN" && x.kind === "cross-hub-mismatch" && x.file === "project_beta.md"), JSON.stringify(f));
  assert.ok(f.some((x) => x.verdict === "FAIL" && x.kind === "cross-missing" && x.file === "project_ghost.md"), JSON.stringify(f));
});

test("a hub line count that disagrees with the hub is a WARN", () => {
  const ctx = setup("hub");
  edit(ctx, "MEMORY.md", "open when building skills (1)", "open when building skills (5)");
  assert.ok(withVerdict(check(ctx), "pairing", "WARN").some((f) => f.kind === "hub-count" && f.file === "hub_harness.md"));
});

test("budget reports raw and loaded size against 25,000 B and 200 lines, excluding frontmatter and block HTML comments", () => {
  const ctx = setup("v0");
  const body = read(ctx, "MEMORY.md");
  write(ctx, "MEMORY.md", "---\nnote: x\n---\n<!--\nhidden\n-->\n" + body);
  const idx = findingsOf(check(ctx), "budget").find((f) => f.kind === "index");
  assert.equal(idx.data.loaded.bytes, Buffer.byteLength(body));
  assert.equal(idx.data.loaded.lines, 6);
  assert.equal(idx.data.raw.lines, 12);
  assert.equal(idx.data.raw.bytes, Buffer.byteLength(read(ctx, "MEMORY.md")));
  assert.equal(idx.data.limits.bytes, 25000);
  assert.equal(idx.data.limits.lines, 200);
  assert.equal(idx.data.loaded.bytesPct, Math.round((Buffer.byteLength(body) / 25000) * 1000) / 10);
});

test("budget warns over the internal budget and fails past the load limit", () => {
  const ctx = setup("v0");
  config(ctx, { budget: { indexBytes: 100 } });
  assert.ok(withVerdict(check(ctx), "budget", "WARN").some((f) => f.kind === "index-budget"));
  const lines = Array.from({ length: 205 }, (_, i) => `- [x${i}](x${i}.md) — x`).join("\n");
  write(ctx, "MEMORY.md", read(ctx, "MEMORY.md") + lines + "\n");
  assert.ok(withVerdict(check(ctx), "budget", "FAIL").some((f) => f.kind === "index-limit"));
});

test("budget warns on a hub over the hub budget and on too many unfiled lines", () => {
  const ctx = setup("hub");
  config(ctx, { budget: { hubBytes: 200, unfiledLines: 0 } });
  const w = withVerdict(check(ctx), "budget", "WARN");
  assert.ok(w.some((f) => f.kind === "hub" && f.file === "hub_ops.md"), JSON.stringify(w));
  assert.ok(w.some((f) => f.kind === "unfiled" && f.data.count === 1), JSON.stringify(w));
});

test("format fails on missing fields, an unknown type and a repeated name, and lists files without modified", () => {
  const ctx = setup("v0");
  write(ctx, "project_alpha.md", "---\ndescription: no name\nmetadata:\n  type: project\n---\nbody\n");
  write(ctx, "project_beta.md", memoryFile({ name: "beta-tooling", type: "notes" }));
  write(ctx, "reference_gamma.md", memoryFile({ name: "user-identity", type: "reference", modified: null }));
  write(ctx, "user_identity.md", "no frontmatter at all\n");
  const f = findingsOf(check(ctx), "format");
  const fails = f.filter((x) => x.verdict === "FAIL");
  assert.ok(fails.some((x) => x.kind === "missing-field" && x.file === "project_alpha.md" && x.data.field === "name"), JSON.stringify(fails));
  assert.ok(fails.some((x) => x.kind === "bad-type" && x.file === "project_beta.md"), JSON.stringify(fails));
  assert.ok(fails.some((x) => x.kind === "no-frontmatter" && x.file === "user_identity.md"), JSON.stringify(fails));
  const noMod = f.find((x) => x.kind === "no-modified");
  assert.equal(noMod.verdict, "INFO");
  assert.deepEqual(noMod.items, ["project_alpha.md", "reference_gamma.md"]);
  assert.ok(!fails.some((x) => x.kind === "duplicate-name"), "the file without frontmatter has no name to repeat");
  write(ctx, "user_identity.md", memoryFile({ name: "gamma-dashboard", type: "user" }));
  write(ctx, "reference_gamma.md", memoryFile({ name: "gamma-dashboard", type: "reference" }));
  assert.ok(withVerdict(check(ctx), "format", "FAIL").some((x) => x.kind === "duplicate-name" && x.data.name === "gamma-dashboard"));
});

test("hub files are held to the same frontmatter rules", () => {
  const ctx = setup("hub");
  edit(ctx, "hub_ops.md", "metadata:\n  type: reference\n", "");
  assert.ok(withVerdict(check(ctx), "format", "FAIL").some((x) => x.file === "hub_ops.md"));
});

test("links sort name mismatches into file stem, variant, similar and none, ignoring code spans", () => {
  const ctx = setup("v0");
  edit(ctx, "project_beta.md", "Tooling notes.", "See [[feedback_no_auto_push]], [[feedback-no-auto-push]], [[no_auto_push]], [[shared-check]], [[nothing-here]], `[[in-code]]` and [[no-auto-push]].\n```\n[[in-fence]]\n```\n");
  const r = check(ctx);
  const f = findingsOf(r, "links");
  const by = (kind) => f.filter((x) => x.kind === kind).map((x) => x.data.target).sort();
  assert.deepEqual(by("file-stem"), ["feedback_no_auto_push"]);
  assert.deepEqual(by("variant"), ["feedback-no-auto-push", "no_auto_push"]);
  assert.deepEqual(by("similar"), ["shared-check"]);
  assert.deepEqual(by("none"), ["nothing-here"]);
  for (const x of f.filter((x) => ["file-stem", "variant"].includes(x.kind))) assert.equal(x.verdict, "WARN");
  for (const x of f.filter((x) => ["similar", "none"].includes(x.kind))) assert.equal(x.verdict, "INFO");
  const similar = f.find((x) => x.kind === "similar");
  assert.equal(similar.data.suggestion, null);
  assert.deepEqual(similar.data.candidates.map((c) => c.file), ["feedback_shared_checkout.md"]);
  const aliases = f.find((x) => x.kind === "aliases");
  const row = aliases.items.find((a) => a.file === "feedback_no_auto_push.md");
  assert.equal(row.name, "no-auto-push");
  assert.deepEqual(row.spellings.map((s) => s.text).sort(), ["feedback-no-auto-push", "feedback_no_auto_push", "no-auto-push", "no_auto_push"]);
  const summary = f.find((x) => x.kind === "summary");
  assert.equal(summary.data.mismatched, 5);
  assert.equal(summary.data.variants, 3);
  assert.equal(summary.data.unmatched, 2);
});

test("similar link names list every candidate instead of picking one", () => {
  const ctx = setup("v0");
  write(ctx, "project_alpha_ops.md", memoryFile({ name: "alpha-ops-runbook" }));
  write(ctx, "MEMORY.md", read(ctx, "MEMORY.md") + "- [Alpha ops](project_alpha_ops.md) — ops\n");
  edit(ctx, "project_beta.md", "Tooling notes.", "See [[alph]].");
  const s = findingsOf(check(ctx), "links").find((x) => x.kind === "similar");
  assert.equal(s.verdict, "INFO");
  assert.equal(s.data.suggestion, null);
  assert.deepEqual(s.data.candidates.map((c) => c.file).sort(), ["project_alpha.md", "project_alpha_ops.md"]);
  assert.match(s.message, /후보/);
  assert.doesNotMatch(s.message, /→/);
});

test("missing paths that look like placeholders, other repos, servers or removed things are INFO, not WARN", () => {
  const ctx = setup("v0");
  edit(ctx, "project_beta.md", "Tooling notes.", [
    "Tickets in `docs/tickets/T-YYMMDD-NN/` and `docs/plans/x.md` and `docs/design-N/`.",
    "Hook `.git/hooks/pre-push` lives in another repo.",
    "Server env `/etc/sample-api/db.env` and `/opt/app/run.sh`.",
    "The old `docs/legacy.md` was removed on 11/20.",
    "옛 문서 `docs/old-plan.md`는 지웠어요.",
    "Still wanted: `docs/really-missing.md`.",
  ].join("\n"));
  const f = findingsOf(check(ctx), "pointers");
  assert.deepEqual(f.find((x) => x.kind === "missing").items.map((i) => i.path), ["docs/really-missing.md"]);
  const soft = f.find((x) => x.kind === "missing-explained");
  assert.equal(soft.verdict, "INFO");
  const reasons = Object.fromEntries(soft.items.map((i) => [i.path, i.reason]));
  assert.deepEqual(reasons, {
    "docs/tickets/T-YYMMDD-NN/": "placeholder",
    "docs/plans/x.md": "placeholder",
    "docs/design-N/": "placeholder",
    ".git/hooks/pre-push": "other-repo",
    "/etc/sample-api/db.env": "server",
    "/opt/app/run.sh": "server",
    "docs/legacy.md": "said-removed",
    "docs/old-plan.md": "said-removed",
  });
});

test("pointers warn on missing paths and on files kept outside git under .research, not on tracked files", () => {
  const ctx = setup("v0");
  mkdirSync(join(ctx.proj, ".research", "out"), { recursive: true });
  writeFileSync(join(ctx.proj, ".research", "out", "note.md"), "x");
  edit(ctx, "project_beta.md", "Tooling notes.", "Notes in `.research/out/note.md`, wanted `docs/nothere.md`, line `docs/alpha/README.md:12`, url `https://x.invalid/a/b` and `<placeholder>/x`.");
  const f = findingsOf(check(ctx), "pointers");
  const items = (kind) => (f.find((x) => x.kind === kind)?.items ?? []).map((i) => `${i.file} ${i.path}`);
  assert.equal(f.find((x) => x.kind === "untracked-research").verdict, "WARN");
  assert.deepEqual(items("untracked-research"), ["project_beta.md .research/out/note.md"]);
  assert.equal(f.find((x) => x.kind === "missing").verdict, "WARN");
  assert.deepEqual(items("missing"), ["project_beta.md docs/nothere.md"]);
  const all = JSON.stringify(f);
  assert.ok(!all.includes("x.invalid") && !all.includes("placeholder"), all);
});

test("pointers include hub [ref → path] markers", () => {
  const ctx = setup("hub");
  edit(ctx, "hub_ops.md", "[ref → docs/alpha/README.md]", "[ref → docs/alpha/MISSING.md]");
  const missing = withVerdict(check(ctx), "pointers", "WARN").find((x) => x.kind === "missing");
  assert.deepEqual(missing.items, [{ file: "hub_ops.md", path: "docs/alpha/MISSING.md" }]);
});

test("pointers skip slash commands and paths whose base is unknown instead of calling them missing", () => {
  const ctx = setup("v0");
  edit(ctx, "project_beta.md", "Tooling notes.", "Run `/pr-verify`, `/data/p3.js`, `./gradlew`, `/plugin:x/y` and `other-repo/src/a.java`.");
  const f = findingsOf(check(ctx), "pointers");
  assert.ok(!f.some((x) => x.kind === "missing"), JSON.stringify(f));
  assert.deepEqual(f.find((x) => x.kind === "unknown-base").items.map((i) => i.path).sort(), ["./gradlew", "other-repo/src/a.java"]);
  assert.deepEqual(f.find((x) => x.kind === "missing-explained").items.map((i) => [i.path, i.reason]), [["/data/p3.js", "server"]]);
});

test("always-on entries must sit in MEMORY.md, a hub-only entry fails, an unknown file warns", () => {
  const hub = setup("hub");
  config(hub, { alwaysOn: ["user_identity.md", "project_alpha.md", "feedback_gone.md"] });
  const f = findingsOf(check(hub), "always-on");
  assert.ok(f.some((x) => x.verdict === "FAIL" && x.kind === "only-in-hub" && x.file === "project_alpha.md"), JSON.stringify(f));
  assert.ok(f.some((x) => x.verdict === "WARN" && x.kind === "missing-file" && x.file === "feedback_gone.md"), JSON.stringify(f));
  assert.ok(!f.some((x) => x.file === "user_identity.md" && x.verdict !== "PASS"));

  const flat = setup("v0");
  config(flat, { alwaysOn: ["user_identity.md", "project_alpha.md"] });
  assert.deepEqual(findingsOf(check(flat), "always-on").map((x) => x.verdict), ["PASS"]);

  const none = setup("v0");
  assert.deepEqual(findingsOf(check(none), "always-on").map((x) => x.kind), ["no-config"]);
});

test("duplicates list description pairs with high overlap for a person to look at", () => {
  const ctx = setup("v0");
  write(ctx, "project_alpha2.md", memoryFile({ name: "alpha-design-2", description: "alpha service design notes and second-draft review decisions" }));
  write(ctx, "MEMORY.md", read(ctx, "MEMORY.md") + "- [Alpha 2](project_alpha2.md) — alpha again\n");
  const d = findingsOf(check(ctx), "duplicates");
  assert.equal(d.length, 1);
  assert.equal(d[0].verdict, "INFO");
  assert.deepEqual(d[0].items.map((p) => [p.a, p.b]), [["project_alpha.md", "project_alpha2.md"]]);
});

test("stale lists project and reference memories past the age limit only", () => {
  const ctx = setup("v0");
  write(ctx, "project_beta.md", memoryFile({ name: "beta-tooling", modified: "2026-10-01T00:00:00.000Z" }));
  write(ctx, "feedback_shared_checkout.md", memoryFile({ name: "shared-checkout-branch", type: "feedback", modified: "2026-09-01T00:00:00.000Z" }));
  const s = findingsOf(check(ctx), "stale");
  assert.equal(s[0].verdict, "INFO");
  assert.deepEqual(s[0].items.map((x) => x.file), ["project_beta.md"]);
  assert.equal(s[0].items[0].days, 60);
});

test("snapshot comparison warns about index lines the last guard snapshot had and the index lost", () => {
  const ctx = setup("v0");
  assert.deepEqual(findingsOf(check(ctx), "snapshot").map((x) => x.kind), ["none"]);
  // setup의 설정 폴더(cfg)는 기본 ~/.claude가 아니라서 스냅숏 하위 폴더는 메모리 폴더 실제 경로의 슬러그다
  const key = realpathSync(ctx.mem).replace(/[^A-Za-z0-9]/g, "-");
  mkdirSync(join(ctx.state, key), { recursive: true });
  writeFileSync(join(ctx.state, key, "20261129T000000000Z-1.md"), "- [Old](project_old.md) — very old\n");
  writeFileSync(join(ctx.state, key, "20261130T000000000Z-1.md"), read(ctx, "MEMORY.md") + "- [Lost](project_lost.md) — lost line\n");
  const w = withVerdict(check(ctx), "snapshot", "WARN");
  assert.equal(w.length, 1);
  assert.deepEqual(w[0].items, ["- [Lost](project_lost.md) — lost line"]);
});

test("snapshot folders: the default config dir keeps the project name, other profiles get their own folder, a linked projects folder shares the default's", () => {
  const ctx = setup("v0");
  const home = ctx.root;
  const env = { HOME: home };
  const defMem = join(home, ".claude", "projects", SLUG, "memory");
  mkdirSync(defMem, { recursive: true });
  assert.equal(snapshotKeyOf(defMem, env), SLUG);
  const other = snapshotKeyOf(ctx.mem, env);
  assert.notEqual(other, SLUG);
  assert.equal(other, realpathSync(ctx.mem).replace(/[^A-Za-z0-9]/g, "-"));
  const linked = join(home, "linked-profile");
  mkdirSync(linked);
  symlinkSync(join(home, ".claude", "projects"), join(linked, "projects"));
  assert.equal(snapshotKeyOf(join(linked, "projects", SLUG, "memory"), env), SLUG);
  assert.equal(snapshotDirOf(defMem, { HOME: home, MEMORY_GUARD_STATE_DIR: ctx.state }), join(ctx.state, SLUG));
});

test("layout settings rename the hub file prefix, the cross-line heading and the unfiled heading", () => {
  const ctx = setup("hub");
  const rename = (from, to) => { write(ctx, to, read(ctx, from)); rmSync(memFile(ctx, from)); };
  rename("hub_ops.md", "topic-ops.md");
  rename("hub_harness.md", "topic-harness.md");
  edit(ctx, "MEMORY.md", "(hub_ops.md)", "(topic-ops.md)");
  edit(ctx, "MEMORY.md", "(hub_harness.md)", "(topic-harness.md)");
  edit(ctx, "MEMORY.md", "## New, not filed yet", "## 아직 안 접은 줄");
  edit(ctx, "topic-ops.md", "Also applies here (filed in another hub or always-on):", "여기에도 해당:");
  const without = check(ctx);
  assert.equal(without.layout, "flat");
  assert.ok(withVerdict(without, "pairing", "FAIL").some((f) => f.kind === "orphan"), "the default layout does not see topic-*.md as hubs");
  config(ctx, { layout: { hubPrefix: "topic-", crossHeading: "여기에도 해당", unfiledHeading: "아직 안 접은 줄" }, budget: { unfiledLines: 0 } });
  const r = check(ctx);
  assert.equal(r.layout, "hubs");
  assert.equal(r.counts.FAIL, 0, JSON.stringify(r.checks, null, 1));
  const w = withVerdict(r, "budget", "WARN");
  assert.ok(w.some((f) => f.kind === "unfiled" && f.data.count === 1 && f.message.includes("아직 안 접은 줄")), JSON.stringify(w));
  assert.deepEqual(withVerdict(r, "pairing", "WARN"), [], "the cross line's '(filed in hub harness)' still names topic-harness.md");
});

test("layout settings must be one-line text and the hub prefix a file-name start", () => {
  const ctx = setup("hub");
  for (const layout of [{ hubPrefix: "" }, { hubPrefix: "../x" }, { crossHeading: "a\nb" }, { unfiledHeading: 3 }, { other: "x" }, []]) {
    config(ctx, { layout });
    const r = run(ctx, ["--memory-dir", ctx.mem]);
    assert.equal(r.status, 2, JSON.stringify(layout));
    assert.match(r.stderr, /layout/);
  }
});
