import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readdirSync, readFileSync, existsSync, realpathSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { indexEntries, bashIndexWrites, editLoss, writeLoss, snapshotKey, snapshotDir } from "../memory-guard.mjs";
import { snapshotKeyOf } from "../../skills/memory-check/lib/locate.mjs";

const HOOK = resolve(dirname(fileURLToPath(import.meta.url)), "../memory-guard.mjs");
const HOME = mkdtempSync(join(tmpdir(), "memory-guard-"));
const SLUG = "-work-proj";
const MEM = join(HOME, ".claude", "projects", SLUG, "memory");
const INDEX = join(MEM, "MEMORY.md");
const STATE = join(HOME, "state");
const CWD = join(HOME, "proj");
mkdirSync(MEM, { recursive: true });
mkdirSync(CWD, { recursive: true });
test.after(() => rmSync(HOME, { recursive: true, force: true }));

const line = (n) => `- [Rule ${n}](feedback_rule_${n}.md) — rule ${n} text`;
const BASE = ["## Always on", ...[1, 2, 3, 4, 5, 6].map(line), ""].join("\n");
const reset = (text = BASE) => {
  writeFileSync(INDEX, text);
  rmSync(STATE, { recursive: true, force: true });
};

function run(tool_name, tool_input, cwd = CWD, hook = HOOK) {
  const r = spawnSync(process.execPath, [hook], {
    input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name, tool_input, cwd }),
    encoding: "utf8",
    env: { ...process.env, HOME, MEMORY_GUARD_STATE_DIR: STATE, CLAUDE_CONFIG_DIR: "", XDG_STATE_HOME: "" },
  });
  assert.equal(r.status, 0, r.stderr);
  if (!r.stdout.trim()) return { decision: "none", reason: "" };
  const out = JSON.parse(r.stdout).hookSpecificOutput;
  return { decision: out.permissionDecision, reason: out.permissionDecisionReason };
}
const snapshots = () => (existsSync(join(STATE, SLUG)) ? readdirSync(join(STATE, SLUG)).sort() : []);

test("indexEntries returns the link target of each index line", () => {
  assert.deepEqual(indexEntries(BASE).map((e) => e.target), [1, 2, 3, 4, 5, 6].map((n) => `feedback_rule_${n}.md`));
  assert.deepEqual(indexEntries("## Topic hubs\n- [Ops](hub_ops.md) — open (3)\ntext [x](y.md) not a list line").map((e) => e.target), ["hub_ops.md"]);
});

test("writeLoss lists entries missing from the new content and ignores additions and reordering", () => {
  assert.deepEqual(writeLoss(BASE, BASE.replace(line(2) + "\n", "").replace(line(5) + "\n", "")).map((e) => e.target), ["feedback_rule_2.md", "feedback_rule_5.md"]);
  assert.deepEqual(writeLoss(BASE, BASE + line(7) + "\n"), []);
  assert.deepEqual(writeLoss(BASE, [line(6), line(5), line(4), line(3), line(2), line(1)].join("\n")), []);
});

test("editLoss counts entries of old_string that do not survive in new_string", () => {
  const old = [line(1), line(2), line(3)].join("\n");
  assert.equal(editLoss(old, "").length, 3);
  assert.equal(editLoss(old, [line(3), line(1)].join("\n")).length, 1);
  assert.equal(editLoss(old, [line(2), line(3), line(1)].join("\n")).length, 0);
});

test("Write that drops index entries is denied with a count, examples and the one-line Edit hint", () => {
  reset();
  const r = run("Write", { file_path: INDEX, content: ["## Always on", line(1), line(6), ""].join("\n") });
  assert.equal(r.decision, "deny");
  assert.match(r.reason, /4/);
  assert.match(r.reason, /feedback_rule_2\.md/);
  assert.match(r.reason, /한 줄씩 Edit/);
  assert.deepEqual(snapshots(), []);
});

test("Write that only adds or reorders entries is allowed silently and leaves a snapshot of the current index", () => {
  reset();
  assert.equal(run("Write", { file_path: INDEX, content: BASE + line(7) + "\n" }).decision, "none");
  assert.equal(snapshots().length, 1);
  assert.equal(readFileSync(join(STATE, SLUG, snapshots()[0]), "utf8"), BASE);
  writeFileSync(INDEX, BASE + "x\n");
  assert.equal(run("Write", { file_path: INDEX, content: [...[6, 5, 4, 3, 2, 1].map(line), ""].join("\n") }).decision, "none");
  assert.equal(snapshots().length, 2);
});

test("an unchanged index is not snapshotted twice in a row", () => {
  reset();
  run("Write", { file_path: INDEX, content: BASE + line(7) + "\n" });
  run("Write", { file_path: INDEX, content: BASE + line(8) + "\n" });
  assert.equal(snapshots().length, 1);
});

test("snapshots keep only the latest 50", () => {
  reset();
  mkdirSync(join(STATE, SLUG), { recursive: true });
  for (let i = 0; i < 55; i++) writeFileSync(join(STATE, SLUG, `20260101T0000${String(i).padStart(2, "0")}000Z-old.md`), `old ${i}`);
  run("Write", { file_path: INDEX, content: BASE + line(7) + "\n" });
  const left = snapshots();
  assert.equal(left.length, 50);
  assert.ok(!left.includes("20260101T000000000Z-old.md"));
  assert.ok(left.some((f) => readFileSync(join(STATE, SLUG, f), "utf8") === BASE));
});

test("Edit removing or moving one line is allowed, removing three or more entries is denied", () => {
  reset();
  assert.equal(run("Edit", { file_path: INDEX, old_string: line(3) + "\n", new_string: "" }).decision, "none");
  assert.equal(run("Edit", { file_path: INDEX, old_string: [line(2), line(3)].join("\n"), new_string: [line(3), line(2)].join("\n") }).decision, "none");
  assert.equal(run("Edit", { file_path: INDEX, old_string: [line(2), line(3)].join("\n"), new_string: "" }).decision, "none");
  const r = run("Edit", { file_path: INDEX, old_string: [line(2), line(3), line(4)].join("\n"), new_string: "" });
  assert.equal(r.decision, "deny");
  assert.match(r.reason, /3/);
  assert.match(r.reason, /한 줄씩 Edit/);
});

test("the Edit limit can be changed with MEMORY_GUARD_EDIT_LIMIT", () => {
  reset();
  const r = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ tool_name: "Edit", tool_input: { file_path: INDEX, old_string: [line(2), line(3)].join("\n"), new_string: "" }, cwd: CWD }),
    encoding: "utf8",
    env: { ...process.env, HOME, MEMORY_GUARD_STATE_DIR: STATE, MEMORY_GUARD_EDIT_LIMIT: "2" },
  });
  assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, "deny");
});

test("other files are never checked, including memory topic files, hubs and other MEMORY.md copies", () => {
  reset();
  const empty = { content: "" };
  assert.equal(run("Write", { file_path: join(MEM, "feedback_rule_1.md"), ...empty }).decision, "none");
  assert.equal(run("Write", { file_path: join(MEM, "hub_ops.md"), ...empty }).decision, "none");
  assert.equal(run("Write", { file_path: join(CWD, "MEMORY.md"), ...empty }).decision, "none");
  assert.equal(run("Write", { file_path: join(HOME, "mock", "v3", "MEMORY.md"), ...empty }).decision, "none");
  assert.deepEqual(snapshots(), []);
});

test("autoMemoryDirectory from the project settings is protected too", () => {
  const custom = join(HOME, "custom-mem");
  mkdirSync(custom, { recursive: true });
  writeFileSync(join(custom, "MEMORY.md"), BASE);
  mkdirSync(join(CWD, ".claude"), { recursive: true });
  writeFileSync(join(CWD, ".claude", "settings.local.json"), JSON.stringify({ autoMemoryDirectory: "~/custom-mem" }));
  try {
    assert.equal(run("Write", { file_path: join(custom, "MEMORY.md"), content: line(1) }).decision, "deny");
  } finally {
    rmSync(join(CWD, ".claude"), { recursive: true, force: true });
  }
});

test("Write to a new index that does not exist yet is allowed", () => {
  const other = join(HOME, ".claude", "projects", "-new-proj", "memory");
  mkdirSync(other, { recursive: true });
  assert.equal(run("Write", { file_path: join(other, "MEMORY.md"), content: line(1) }).decision, "none");
});

test("bashIndexWrites finds overwrites and appends of an index named MEMORY.md", () => {
  const kinds = (cmd) => bashIndexWrites(cmd, CWD, { HOME }).map((w) => w.kind);
  assert.deepEqual(kinds(`echo x > ${INDEX}`), ["overwrite"]);
  assert.deepEqual(kinds(`echo x >> ${INDEX}`), ["append"]);
  assert.deepEqual(kinds(`cat a | tee ${INDEX}`), ["overwrite"]);
  assert.deepEqual(kinds(`cat a | tee -a ${INDEX}`), ["append"]);
  assert.deepEqual(kinds(`cat ${INDEX}`), []);
});

test("Bash overwrites of the index are denied", () => {
  reset();
  const rel = "~/.claude/projects/-work-proj/memory/MEMORY.md";
  for (const cmd of [
    `echo x > ${INDEX}`,
    `echo x >| ${INDEX}`,
    `printf '%s\\n' a &> ${rel}`,
    `cat new.md | tee ${rel}`,
    `cat new.md | tee -i ${INDEX} /tmp/copy`,
    `cp /tmp/new.md ${INDEX}`,
    `mv -f /tmp/new.md ${rel}`,
    `cp /tmp/MEMORY.md ${MEM}/`,
    `cp -t ${MEM} /tmp/MEMORY.md`,
    `cd ${MEM} && echo x > MEMORY.md`,
    `M=${MEM}; sort $M/MEMORY.md > $M/MEMORY.md`,
    `echo x > "$HOME/.claude/projects/${SLUG}/memory/MEMORY.md"`,
    `bash -c "echo x > ${INDEX}"`,
    `echo $(echo x > ${INDEX})`,
  ]) {
    const r = run("Bash", { command: cmd });
    assert.equal(r.decision, "deny", cmd);
    assert.match(r.reason, /한 줄씩 Edit/, cmd);
  }
});

test("Bash commands that delete, move away or edit the index in place are denied", () => {
  reset();
  const rel = "~/.claude/projects/-work-proj/memory/MEMORY.md";
  for (const cmd of [
    `rm ${INDEX}`,
    `rm -f ${rel}`,
    `unlink ${INDEX}`,
    `rm -rf ${MEM}`,
    `cd ${MEM} && rm MEMORY.md`,
    `mv ${INDEX} ${MEM}/MEMORY.old.md`,
    `mv ${INDEX} /tmp/`,
    `mv -t /tmp ${INDEX}`,
    `sed -i '' '/rule 3/d' ${INDEX}`,
    `sed -i.bak -e '3d' ${INDEX}`,
    `sed --in-place '3d' ${INDEX}`,
    `perl -i -ne 'print unless /rule/' ${INDEX}`,
    `perl -pi -e 's/a/b/' ${INDEX}`,
  ]) {
    const r = run("Bash", { command: cmd });
    assert.equal(r.decision, "deny", cmd);
    assert.match(r.reason, /한 줄씩 Edit/, cmd);
  }
});

test("sed -i on the index is denied only when its script deletes or replaces whole lines", () => {
  reset();
  for (const cmd of [
    `sed -i '' '3d' ${INDEX}`,
    `sed -i '' '$d' ${INDEX}`,
    `sed -i '' '/rule 2/,/rule 4/D' ${INDEX}`,
    `sed -i '' '2c\\
new line' ${INDEX}`,
    `sed -i '' -e 's/a/b/' -e '/rule 5/d' ${INDEX}`,
    `sed -i '' 's/a/b/; /x/!d' ${INDEX}`,
    `sed -i '' --expression='/rule/ d' ${INDEX}`,
    `sed -i '' '/rule/{d;}' ${INDEX}`,
    `sed -i.bak -f /tmp/edit.sed ${INDEX}`,
  ]) {
    const r = run("Bash", { command: cmd });
    assert.equal(r.decision, "deny", cmd);
    assert.match(r.reason, /한 줄씩 Edit/, cmd);
  }
  for (const cmd of [
    `sed -i '' 's/rule 3 text/rule 3 better text/' ${INDEX}`,
    `sed -Ei 's/a/b/' ${INDEX}`,
    `sed -i.bak 's/old/dd/g' ${INDEX}`,
    `sed -i '' 's#^- \\[Rule 2\\](feedback_rule_2.md) — .*#- [Rule 2](feedback_rule_2.md) — reworded, deleted words#' ${INDEX}`,
    `sed -i '' '/delete me/s/a/b/' ${INDEX}`,
    `sed -i '' -e 's/a/b/' -e 's|c|d|' ${INDEX}`,
    `sed -i '' 'y/abc/xyz/' ${INDEX}`,
  ]) {
    assert.equal(run("Bash", { command: cmd }).decision, "none", cmd);
  }
});

test("deleting, moving or in-place editing other files stays allowed", () => {
  reset();
  for (const cmd of [
    `rm ${join(MEM, "feedback_rule_9.md")}`,
    `rm -rf /tmp/scratch`,
    `rm ${join(HOME, "mock", "v3", "MEMORY.md")}`,
    `mv /tmp/a.md ${join(MEM, "feedback_rule_9.md")}`,
    `sed -i '' 's/a/b/' ${join(MEM, "hub_ops.md")}`,
    `sed -n 1,3p ${INDEX}`,
    `sed -e 's/a/b/' ${INDEX} > /tmp/out.md`,
    `perl -ne 'print if /rule/' ${INDEX}`,
    `grep -c rm ${INDEX}`,
    `echo "rm ${INDEX}"`,
    `python3 -c "open('${INDEX}','w')"`,
  ]) {
    assert.equal(run("Bash", { command: cmd }).decision, "none", cmd);
  }
});

test("Bash reads, appends and writes elsewhere are never denied", () => {
  reset();
  for (const cmd of [
    `cat ${INDEX}`,
    `grep -n rule ${INDEX}`,
    `head -5 ${INDEX} > /tmp/head.md`,
    `sed -n 1,5p ${INDEX} 2>&1`,
    `wc -l ${INDEX} 2>/dev/null`,
    `diff <(cat ${INDEX}) /tmp/other.md`,
    `X=$(cat ${INDEX}); echo "$X" > /tmp/x.md`,
    `echo "$(grep rule ${INDEX})" | tee /tmp/out.md`,
    `echo "x > ${INDEX}"`,
    `git commit -m "fix: echo > ${INDEX} was the bug"`,
    `cat > /tmp/note.md <<'EOF'\necho x > ${INDEX}\ncp a ${INDEX}\nEOF`,
    `cp ${INDEX} /tmp/backup.md`,
    `cp -n /tmp/new.md ${INDEX}`,
    `echo x > ${join(HOME, "mock", "v3", "MEMORY.md")}`,
    `echo x > ${join(MEM, "feedback_rule_9.md")}`,
    `echo '- [R](r.md) — r' >> ${INDEX}`,
  ]) {
    assert.equal(run("Bash", { command: cmd }).decision, "none", cmd);
  }
});

test("a Bash append to the index leaves a snapshot, reads leave none", () => {
  reset();
  run("Bash", { command: `cat ${INDEX}` });
  assert.deepEqual(snapshots(), []);
  run("Bash", { command: `echo '- [R](r.md) — r' >> ${INDEX}` });
  assert.equal(snapshots().length, 1);
});

test("an unreadable command touching the index with a write form is denied, other unreadable commands pass", () => {
  reset();
  assert.equal(run("Bash", { command: `echo 'oops > ${INDEX}` }).decision, "deny");
  assert.equal(run("Bash", { command: `echo 'oops ${INDEX}` }).decision, "none");
  assert.equal(run("Bash", { command: `echo 'unrelated` }).decision, "none");
  assert.equal(run("Bash", { command: `node -e 'don't' && rm ${MEM}/feedback_rule_9.md` }).decision, "none");
});

test("malformed hook input passes silently", () => {
  const r = spawnSync(process.execPath, [HOOK], { input: "not json", encoding: "utf8", env: { ...process.env, HOME, MEMORY_GUARD_STATE_DIR: STATE } });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, "");
});

// 훅 경로가 링크를 지날 때, 프로필마다 다른 스냅숏 폴더, memory-check와 같은 폴더 이름 규칙.
test("the hook still guards when its path runs through a symlink (a profile's plugins folder linked to another)", () => {
  reset();
  const linkDir = join(HOME, "linked-hooks");
  symlinkSync(dirname(HOOK), linkDir);
  const viaLink = join(linkDir, "memory-guard.mjs");
  assert.notEqual(viaLink, realpathSync(viaLink));
  const r = run("Write", { file_path: INDEX, content: [line(1), ""].join("\n") }, CWD, viaLink);
  assert.equal(r.decision, "deny", "a Write dropping five entries must be denied through the link too");
  rmSync(linkDir);
});

test("snapshot folders: default config dir keeps the project name, another profile gets its own, a linked projects folder shares the default's", () => {
  const env = { HOME };
  assert.equal(snapshotKey(MEM, env), SLUG);
  const otherMem = join(HOME, ".claude-other", "projects", SLUG, "memory");
  mkdirSync(otherMem, { recursive: true });
  const other = snapshotKey(otherMem, env);
  assert.notEqual(other, SLUG);
  assert.equal(other, realpathSync(otherMem).replace(/[^A-Za-z0-9]/g, "-"));
  const linkedCfg = join(HOME, ".claude-linked");
  mkdirSync(linkedCfg, { recursive: true });
  symlinkSync(join(HOME, ".claude", "projects"), join(linkedCfg, "projects"));
  assert.equal(snapshotKey(join(linkedCfg, "projects", SLUG, "memory"), env), SLUG);
  assert.equal(snapshotDir(join(otherMem, "MEMORY.md"), { HOME, MEMORY_GUARD_STATE_DIR: STATE }), join(STATE, other));
  writeFileSync(join(otherMem, "MEMORY.md"), BASE);
  const before = existsSync(join(STATE, other)) ? readdirSync(join(STATE, other)).length : 0;
  reset();
  const r = spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ hook_event_name: "PreToolUse", tool_name: "Write", tool_input: { file_path: join(otherMem, "MEMORY.md"), content: BASE + line(7) + "\n" }, cwd: CWD }),
    encoding: "utf8",
    env: { ...process.env, HOME, MEMORY_GUARD_STATE_DIR: STATE, CLAUDE_CONFIG_DIR: join(HOME, ".claude-other"), XDG_STATE_HOME: "" },
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readdirSync(join(STATE, other)).length, before + 1, "the other profile's index is snapshotted into its own folder");
  assert.deepEqual(snapshots(), [], "the default profile's folder is untouched");
});

test("the hook and the memory-check skill name snapshot folders the same way", () => {
  const env = { HOME };
  const dirs = [
    MEM,
    join(HOME, ".claude-other", "projects", SLUG, "memory"),
    join(HOME, ".claude-linked", "projects", SLUG, "memory"),
    join(HOME, "custom", "auto-memory"),
    join(HOME, "not-there", "memory"),
  ];
  for (const d of dirs) assert.equal(snapshotKey(d, env), snapshotKeyOf(d, env), d);
});
