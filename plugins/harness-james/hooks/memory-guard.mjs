#!/usr/bin/env node
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, realpathSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const INDEX_NAME = "MEMORY.md";
const DEFAULT_EDIT_LIMIT = 3;
const KEEP_SNAPSHOTS = 50;
const SHOW_LOST = 5;
const HINT = "목차는 한 줄씩 Edit로 고치세요. 여러 세션이 함께 쓰는 파일이라 통째로 쓰면 다른 세션이 더한 줄이 사라집니다.";

const ENTRY = /^\s*[-*]\s.*?\]\(([^)\s]+\.md)\)/;
const WRAPPERS = new Set(["env", "command", "exec", "nohup", "time", "sudo", "builtin", "nice"]);
const RESERVED = new Set(["!", "{", "}", "if", "then", "else", "elif", "fi", "do", "done", "while", "until"]);
const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh"]);
const ASSIGN = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/s;
const BREAK = new Set([" ", "\t", "\n", ";", "&", "|", "(", ")", "<", ">"]);

export function indexEntries(text) {
  const out = [];
  for (const line of String(text ?? "").split("\n")) {
    const m = ENTRY.exec(line);
    if (m) out.push({ target: m[1], line: line.trim() });
  }
  return out;
}

function lostEntries(before, after) {
  const kept = new Set(indexEntries(after).map((e) => e.target));
  const seen = new Set();
  return indexEntries(before).filter((e) => !kept.has(e.target) && !seen.has(e.target) && seen.add(e.target));
}

export const writeLoss = (current, next) => lostEntries(current, next);
export const editLoss = (oldString, newString) => lostEntries(oldString, newString);

const MANAGED_SETTINGS = {
  darwin: "/Library/Application Support/ClaudeCode/managed-settings.json",
  linux: "/etc/claude-code/managed-settings.json",
  win32: "C:\\Program Files\\ClaudeCode\\managed-settings.json",
};

const blank = (v) => v === undefined || v === null || v === "";
const configDir = (env) => (blank(env.CLAUDE_CONFIG_DIR) ? join(env.HOME || homedir(), ".claude") : env.CLAUDE_CONFIG_DIR);
const expandHome = (p, env) => p.replace(/^~(?=\/|$)/, env.HOME || homedir());

function readJson(file) {
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return null; }
}

function configuredMemoryDirs(cwd, env) {
  const files = [MANAGED_SETTINGS[process.platform] ?? MANAGED_SETTINGS.linux, join(configDir(env), "settings.json")];
  const roots = new Set();
  if (!blank(env.CLAUDE_PROJECT_DIR)) roots.add(env.CLAUDE_PROJECT_DIR);
  for (let d = resolve(cwd || "."); ; d = dirname(d)) {
    roots.add(d);
    if (dirname(d) === d) break;
  }
  for (const r of roots) files.push(join(r, ".claude", "settings.json"), join(r, ".claude", "settings.local.json"));
  const dirs = new Set();
  for (const f of files) {
    const v = readJson(f)?.autoMemoryDirectory;
    if (typeof v === "string" && v) dirs.add(resolve(expandHome(v, env)));
  }
  return dirs;
}

function indexMatcher(cwd, env) {
  const dirs = configuredMemoryDirs(cwd, env);
  return (path) => {
    if (basename(path) !== INDEX_NAME) return false;
    const dir = dirname(resolve(path));
    return /\/projects\/[^/]+\/memory$/.test(dir) || dirs.has(dir);
  };
}

function captureBalanced(src, i) {
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (c === "\\") { j++; continue; }
    if (c === "'") { const k = src.indexOf("'", j + 1); if (k < 0) throw new Error("unterminated quote"); j = k; continue; }
    if (c === '"') { j = skipDouble(src, j); continue; }
    if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return j;
  }
  throw new Error("unterminated $(");
}

function skipDouble(src, i) {
  for (let j = i + 1; j < src.length; j++) {
    if (src[j] === "\\") { j++; continue; }
    if (src[j] === "$" && src[j + 1] === "(") { j = captureBalanced(src, j + 1); continue; }
    if (src[j] === '"') return j;
  }
  throw new Error("unterminated quote");
}

function readWord(src, i, subs) {
  let raw = "", value = "", dyn = false;
  const sub = (from, to) => { subs.push(src.slice(from, to)); dyn = true; };
  while (i < src.length && !BREAK.has(src[i])) {
    const c = src[i];
    if (c === "\\") {
      if (src[i + 1] === "\n") { i += 2; continue; }
      raw += src.slice(i, i + 2); value += src[i + 1] ?? ""; i += 2; continue;
    }
    if (c === "'") {
      const k = src.indexOf("'", i + 1);
      if (k < 0) throw new Error("unterminated quote");
      raw += src.slice(i, k + 1); value += src.slice(i + 1, k); i = k + 1; continue;
    }
    if (c === '"') {
      let j = i + 1;
      for (; j < src.length && src[j] !== '"'; j++) {
        if (src[j] === "\\" && j + 1 < src.length) { value += src[++j]; continue; }
        if (src[j] === "$" && src[j + 1] === "(") { const k = captureBalanced(src, j + 1); sub(j + 2, k); value += src.slice(j, k + 1); j = k; continue; }
        if (src[j] === "`") { const k = src.indexOf("`", j + 1); if (k < 0) throw new Error("unterminated backtick"); sub(j + 1, k); value += src.slice(j, k + 1); j = k; continue; }
        value += src[j];
      }
      if (j >= src.length) throw new Error("unterminated quote");
      raw += src.slice(i, j + 1); i = j + 1; continue;
    }
    if (c === "$" && src[i + 1] === "(") {
      const k = captureBalanced(src, i + 1);
      sub(i + 2, k); raw += src.slice(i, k + 1); value += src.slice(i, k + 1); i = k + 1; continue;
    }
    if (c === "$" && src[i + 1] === "{") {
      const k = src.indexOf("}", i);
      if (k < 0) throw new Error("unterminated ${");
      raw += src.slice(i, k + 1); value += src.slice(i, k + 1); i = k + 1; continue;
    }
    if (c === "`") {
      const k = src.indexOf("`", i + 1);
      if (k < 0) throw new Error("unterminated backtick");
      sub(i + 1, k); raw += src.slice(i, k + 1); value += src.slice(i, k + 1); i = k + 1; continue;
    }
    raw += c; value += c; i++;
  }
  return { word: { raw, value, dyn }, end: i };
}

const REDIR = /^(\d*)(&>>|&>|>>|>\||>&|>|<<<|<<-|<<|<&|<>|<)/;

export function lex(src) {
  const cmds = [], subs = [], heredocs = [];
  let words = [], redirs = [];
  const endCmd = () => { if (words.length || redirs.length) cmds.push({ words, redirs }); words = []; redirs = []; };
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === " " || c === "\t") { i++; continue; }
    if (c === "\\" && src[i + 1] === "\n") { i += 2; continue; }
    if (c === "\n") {
      endCmd(); i++;
      while (heredocs.length) {
        const { delim, strip } = heredocs.shift();
        for (;;) {
          if (i >= src.length) break;
          const nl = src.indexOf("\n", i);
          const lineEnd = nl < 0 ? src.length : nl;
          const text = src.slice(i, lineEnd);
          i = nl < 0 ? src.length : nl + 1;
          if ((strip ? text.replace(/^\t+/, "") : text) === delim) break;
        }
      }
      continue;
    }
    if (c === "#" ) { const nl = src.indexOf("\n", i); i = nl < 0 ? src.length : nl; continue; }
    if ((c === "<" || c === ">") && src[i + 1] === "(") {
      const k = captureBalanced(src, i + 1);
      subs.push(src.slice(i + 2, k)); i = k + 1; continue;
    }
    if (c === ";" || c === "(" || c === ")" || (c === "&" && src[i + 1] !== ">") || c === "|") { endCmd(); i++; continue; }
    const rest = src.slice(i);
    const r = REDIR.exec(rest);
    if (r && (r[1] === "" || /^\d+$/.test(r[1]))) {
      i += r[0].length;
      while (src[i] === " " || src[i] === "\t") i++;
      const { word, end } = readWord(src, i, subs);
      i = end;
      const op = r[2];
      if (op === "<<" || op === "<<-") heredocs.push({ delim: word.value, strip: op === "<<-" });
      else redirs.push({ op, target: word });
      continue;
    }
    const { word, end } = readWord(src, i, subs);
    if (end === i) { i++; continue; }
    if (/^\d+$/.test(word.raw) && (src[end] === ">" || src[end] === "<")) {
      const rr = REDIR.exec(src.slice(end));
      i = end + rr[0].length;
      while (src[i] === " " || src[i] === "\t") i++;
      const t = readWord(src, i, subs);
      i = t.end;
      if (rr[2] === "<<" || rr[2] === "<<-") heredocs.push({ delim: t.word.value, strip: rr[2] === "<<-" });
      else redirs.push({ op: rr[2], target: t.word });
      continue;
    }
    words.push(word); i = end;
  }
  endCmd();
  return { cmds, subs };
}

function expandWord(word, vars) {
  let unresolved = word.dyn;
  const value = word.value.replace(/^~(?=\/|$)/, vars.HOME).replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g, (m, a, b) => {
    const v = vars[a ?? b];
    if (v === undefined || v === "") { unresolved = true; return m; }
    return v;
  });
  return { value, unresolved };
}

function isDirectory(p) {
  try { return statSync(p).isDirectory(); } catch { return false; }
}

const OVERWRITE_OPS = new Set([">", ">|", "&>"]);
const APPEND_OPS = new Set([">>", "&>>"]);

const SED_LINE_DROP = new Set(["d", "D", "c"]);
const SED_TO_EOL = new Set(["a", "i", "r", "R", "w", "W", "b", "t", "T", ":", "#", "e", "v"]);

function skipDelimited(script, i, parts) {
  const delim = script[i++];
  for (let n = 0; n < parts; n++) {
    while (i < script.length && script[i] !== delim) {
      if (script[i] === "\\") i++;
      if (script[i] === "\n") throw new Error("newline inside sed pattern");
      i++;
    }
    if (i >= script.length) throw new Error("unterminated sed pattern");
    i++;
  }
  return i;
}

function skipAddress(script, i) {
  const one = () => {
    if (/[0-9]/.test(script[i])) { while (/[0-9~]/.test(script[i] ?? "")) i++; return true; }
    if (script[i] === "$") { i++; return true; }
    if (script[i] === "/") { i = skipDelimited(script, i, 1); while (/[IM]/.test(script[i] ?? "")) i++; return true; }
    if (script[i] === "\\" && script[i + 1]) { i = skipDelimited(script, i + 1, 1); while (/[IM]/.test(script[i] ?? "")) i++; return true; }
    return false;
  };
  if (one() && script[i] === ",") {
    i++;
    if (script[i] === "+" || script[i] === "~") { i++; while (/[0-9]/.test(script[i] ?? "")) i++; }
    else one();
  }
  return i;
}

export function sedDropsLines(script) {
  try {
    let i = 0;
    while (i < script.length) {
      while (i < script.length && /[\s;{}]/.test(script[i])) i++;
      if (i >= script.length) break;
      i = skipAddress(script, i);
      while (/[\s!]/.test(script[i] ?? "")) i++;
      const cmd = script[i];
      if (cmd === undefined) break;
      if (SED_LINE_DROP.has(cmd)) return true;
      if (cmd === "s") { i = skipDelimited(script, i + 1, 2); while (i < script.length && !/[;\n}]/.test(script[i])) { if (script[i] === "w") { const nl = script.indexOf("\n", i); i = nl < 0 ? script.length : nl; break; } i++; } continue; }
      if (cmd === "y") { i = skipDelimited(script, i + 1, 2); continue; }
      if (SED_TO_EOL.has(cmd)) { const nl = script.indexOf("\n", i); i = nl < 0 ? script.length : nl; continue; }
      i++;
    }
    return false;
  } catch {
    return true;
  }
}

export function sedCall(args) {
  const scripts = [], files = [];
  let inPlace = false, fromFile = false, scriptGiven = false;
  for (let k = 0; k < args.length; k++) {
    const a = args[k].value;
    if (a === "--") { files.push(...args.slice(k + 1)); break; }
    if (a === "-i" || a === "--in-place") {
      inPlace = true;
      const next = args[k + 1]?.value;
      if (a === "-i" && next !== undefined && (next === "" || next.startsWith("."))) k++;
      continue;
    }
    if (a.startsWith("--in-place=")) { inPlace = true; continue; }
    if (a === "-e" || a === "--expression") { scripts.push(args[++k]?.value ?? ""); scriptGiven = true; continue; }
    if (a.startsWith("--expression=")) { scripts.push(a.slice(13)); scriptGiven = true; continue; }
    if (a === "-f" || a === "--file" || a.startsWith("--file=")) { fromFile = true; scriptGiven = true; if (!a.includes("=")) k++; continue; }
    if (/^-[A-Za-z]+$/.test(a)) {
      if (a.includes("i")) inPlace = true;
      if (/e$/.test(a) && !a.includes("i")) { scripts.push(args[++k]?.value ?? ""); scriptGiven = true; }
      if (/f$/.test(a) && !a.includes("i")) { fromFile = true; scriptGiven = true; k++; }
      continue;
    }
    if (/^-i./.test(a)) { inPlace = true; continue; }
    if (a.startsWith("-")) continue;
    if (!scriptGiven) { scripts.push(a); scriptGiven = true; continue; }
    files.push(args[k]);
  }
  return { inPlace, files, dropsLines: fromFile || scripts.some(sedDropsLines) };
}

function optionFree(args) {
  const out = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i].value === "--") { out.push(...args.slice(i + 1)); break; }
    if (!args[i].value.startsWith("-")) out.push(args[i]);
  }
  return out;
}

function movedSources(args) {
  const pos = [];
  let targetDir = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i].value;
    if (a === "--") { pos.push(...args.slice(i + 1)); break; }
    if (a === "-t" || a === "--target-directory") { targetDir = true; i++; continue; }
    if (a.startsWith("--target-directory=")) { targetDir = true; continue; }
    if (a.startsWith("-")) continue;
    pos.push(args[i]);
  }
  return targetDir ? pos : pos.slice(0, -1);
}

function targetsOfCopy(args) {
  let noClobber = false, targetDir = null;
  const pos = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i].value;
    if (a === "--") { pos.push(...args.slice(i + 1)); break; }
    if (a === "-t" || a === "--target-directory") { targetDir = args[++i]; continue; }
    if (a.startsWith("--target-directory=")) { targetDir = { ...args[i], value: a.slice(19) }; continue; }
    if (a === "--no-clobber" || a === "--update=none") { noClobber = true; continue; }
    if (/^-[A-Za-z]+$/.test(a)) { if (a.includes("n")) noClobber = true; continue; }
    if (a.startsWith("-")) continue;
    pos.push(args[i]);
  }
  if (noClobber) return [];
  if (targetDir) return pos.map((s) => ({ dir: targetDir, source: s }));
  if (pos.length < 2) return [];
  const dest = pos[pos.length - 1];
  return pos.slice(0, -1).map((s) => ({ dest, dir: dest, source: s }));
}

function analyze(src, cwd, vars, isIndex, depth, out) {
  if (depth > 8) return;
  const { cmds, subs } = lex(src);
  const add = (word, kind, base) => {
    const { value, unresolved } = expandWord(word, vars);
    if (basename(value) !== INDEX_NAME) return;
    const path = resolve(base, value);
    if (unresolved || isIndex(path)) out.push({ kind, path, unresolved });
  };
  let dir = cwd;
  for (const { words, redirs } of cmds) {
    let w = [...words];
    for (;;) {
      while (w.length && RESERVED.has(w[0].raw)) w.shift();
      while (w.length && ASSIGN.test(w[0].value)) {
        const [, k, v] = ASSIGN.exec(w[0].value);
        vars[k] = expandWord({ value: v, dyn: w[0].dyn }, vars).value;
        w.shift();
      }
      if (!w.length || !WRAPPERS.has(basename(w[0].value))) break;
      w.shift();
      while (w.length && w[0].value.startsWith("-")) w.shift();
    }
    for (const r of redirs) {
      if (OVERWRITE_OPS.has(r.op)) add(r.target, "overwrite", dir);
      else if (r.op === ">&" && !/^(\d+|-)$/.test(r.target.value)) add(r.target, "overwrite", dir);
      else if (APPEND_OPS.has(r.op)) add(r.target, "append", dir);
    }
    if (!w.length) continue;
    const head = basename(w[0].value);
    const args = w.slice(1);
    if (head === "cd" || head === "pushd") {
      const t = args.find((a) => !a.value.startsWith("-"));
      dir = t ? resolve(dir, expandWord(t, vars).value) : vars.HOME;
      continue;
    }
    if (head === "export") {
      for (const a of args) { const m = ASSIGN.exec(a.value); if (m) vars[m[1]] = expandWord({ value: m[2], dyn: a.dyn }, vars).value; }
      continue;
    }
    if (head === "tee") {
      const append = args.some((a) => a.value === "--append" || /^-[A-Za-z]*a[A-Za-z]*$/.test(a.value));
      for (const a of args) if (!a.value.startsWith("-")) add(a, append ? "append" : "overwrite", dir);
      continue;
    }
    if (head === "rm" || head === "unlink") {
      const recursive = args.some((a) => a.value === "--recursive" || /^-[A-Za-z]*[rR]/.test(a.value));
      for (const a of optionFree(args)) {
        add(a, "remove", dir);
        const { value, unresolved } = expandWord(a, vars);
        if (recursive && !unresolved && isIndex(join(resolve(dir, value), INDEX_NAME))) out.push({ kind: "remove", path: join(resolve(dir, value), INDEX_NAME), unresolved: false });
      }
      continue;
    }
    if (head === "perl") {
      if (args.some((a) => /^-[A-Za-z]*i/.test(a.value))) for (const a of optionFree(args)) add(a, "in-place", dir);
      continue;
    }
    if (head === "sed") {
      const s = sedCall(args);
      if (s.inPlace && s.dropsLines) for (const f of s.files) add(f, "in-place", dir);
      continue;
    }
    if (head === "mv") for (const s of movedSources(args)) add(s, "move", dir);
    if (head === "cp" || head === "mv") {
      for (const t of targetsOfCopy(args)) {
        if (t.dest) add(t.dest, "overwrite", dir);
        const src = expandWord(t.source, vars).value;
        const d = expandWord(t.dir, vars);
        const dirLike = !t.dest || d.value.endsWith("/") || isDirectory(resolve(dir, d.value));
        if (basename(src) === INDEX_NAME && dirLike) add({ value: join(d.value, INDEX_NAME), dyn: d.unresolved }, "overwrite", dir);
      }
      continue;
    }
    if (SHELLS.has(head)) {
      const k = args.findIndex((a) => a.value === "-c");
      if (k >= 0 && args[k + 1]) analyze(args[k + 1].value, dir, vars, isIndex, depth + 1, out);
    }
  }
  for (const s of subs) analyze(s, dir, { ...vars }, isIndex, depth + 1, out);
}

export function bashIndexWrites(command, cwd, env = process.env, isIndex = indexMatcher(cwd, env)) {
  const vars = { ...env, HOME: env.HOME || homedir(), CLAUDE_CONFIG_DIR: configDir(env), PWD: cwd };
  const out = [];
  analyze(String(command ?? ""), resolve(cwd || "."), vars, isIndex, 0, out);
  return out;
}

const realOr = (p) => { try { return realpathSync(p); } catch { return resolve(p); } };

// 스냅숏 하위 폴더 이름(memory-check 스킬 lib/locate.mjs snapshotKeyOf와 같은 규칙): 기본 설정 폴더(~/.claude)의
// projects/<이름>/memory면 <이름>, 그 밖(다른 프로필의 설정 폴더, autoMemoryDirectory)은 메모리 폴더 실제 경로의 슬러그.
export function snapshotKey(memDir, env = process.env) {
  const real = realOr(memDir);
  const parent = dirname(real);
  if (basename(real) === "memory" && dirname(parent) === realOr(join(env.HOME || homedir(), ".claude", "projects"))) return basename(parent);
  return real.replace(/[^A-Za-z0-9]/g, "-");
}

export function snapshotDir(indexPath, env = process.env) {
  const base = !blank(env.MEMORY_GUARD_STATE_DIR)
    ? env.MEMORY_GUARD_STATE_DIR
    : join(blank(env.XDG_STATE_HOME) ? join(env.HOME || homedir(), ".local", "state") : env.XDG_STATE_HOME, "memory-guard");
  return join(base, snapshotKey(dirname(resolve(indexPath)), env));
}

export function snapshot(indexPath, env = process.env) {
  if (!existsSync(indexPath)) return null;
  const text = readFileSync(indexPath, "utf8");
  const dir = snapshotDir(indexPath, env);
  mkdirSync(dir, { recursive: true });
  const existing = readdirSync(dir).filter((f) => f.endsWith(".md")).sort();
  const latest = existing[existing.length - 1];
  if (latest && readFileSync(join(dir, latest), "utf8") === text) return null;
  const name = `${new Date().toISOString().replace(/[-:.]/g, "")}-${process.pid}.md`;
  writeFileSync(join(dir, name), text);
  const all = [...existing, name].sort();
  for (const f of all.slice(0, Math.max(0, all.length - KEEP_SNAPSHOTS))) rmSync(join(dir, f), { force: true });
  return join(dir, name);
}

function lossReason(lost) {
  const shown = lost.slice(0, SHOW_LOST).map((e) => e.target).join(", ");
  const more = lost.length > SHOW_LOST ? ` 외 ${lost.length - SHOW_LOST}개` : "";
  return `memory-guard: 자동 메모리 목차(MEMORY.md)의 기존 항목 ${lost.length}줄이 사라지는 쓰기라 막았습니다. 사라질 항목: ${shown}${more}. ${HINT}`;
}

const BASH_REASON = `memory-guard: 자동 메모리 목차(MEMORY.md)를 덮어쓰거나 지우거나 옮기거나 제자리에서 고치는 명령(>, tee, cp, mv, rm, unlink, sed -i, perl -i)이라 막았습니다. 줄을 더할 때는 >> 또는 tee -a를 쓰세요. ${HINT}`;
const UNREADABLE_WRITE = /(^|[^>])>(?!>)|\b(tee|cp|mv|rm|unlink)\b|\b(sed|perl)\b[^|;&]*\s-[A-Za-z]*i/;

export function decide(input, env = process.env) {
  const tool = input?.tool_name;
  const ti = input?.tool_input ?? {};
  const cwd = input?.cwd || process.cwd();
  const isIndex = indexMatcher(cwd, env);
  if (tool === "Write" || tool === "Edit" || tool === "MultiEdit") {
    const path = ti.file_path;
    if (typeof path !== "string" || !isIndex(path) || !existsSync(path)) return { decision: "allow" };
    if (tool === "Write") {
      const lost = writeLoss(readFileSync(path, "utf8"), ti.content ?? "");
      if (lost.length) return { decision: "deny", reason: lossReason(lost) };
      return { decision: "allow", snapshot: path };
    }
    const edits = Array.isArray(ti.edits) ? ti.edits : [ti];
    const lost = edits.flatMap((e) => editLoss(e.old_string ?? "", e.new_string ?? ""));
    const limitRaw = Number.parseInt(env.MEMORY_GUARD_EDIT_LIMIT ?? "", 10);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : DEFAULT_EDIT_LIMIT;
    if (lost.length >= limit) return { decision: "deny", reason: lossReason(lost) };
    return { decision: "allow", snapshot: path };
  }
  if (tool === "Bash") {
    const command = String(ti.command ?? "");
    if (!/memory/i.test(command)) return { decision: "allow" };
    let writes;
    try { writes = bashIndexWrites(command, cwd, env, isIndex); }
    catch { return command.includes(INDEX_NAME) && UNREADABLE_WRITE.test(command) ? { decision: "deny", reason: BASH_REASON } : { decision: "allow" }; }
    if (writes.some((w) => w.kind !== "append")) return { decision: "deny", reason: BASH_REASON };
    const append = writes.find((w) => w.kind === "append" && !w.unresolved);
    return append ? { decision: "allow", snapshot: append.path } : { decision: "allow" };
  }
  return { decision: "allow" };
}

// 링크를 푼 경로로 견준다: 플러그인 경로가 심볼릭 링크를 지나면(설정 폴더의 plugins가 다른 프로필로 이어진 경우, macOS /tmp)
// node는 import.meta.url을 실제 경로로 주는데 argv[1]은 링크 경로라, 글자로 견주면 훅이 아무것도 하지 않고 끝난다.
const isMain = Boolean(process.argv[1]) && fileURLToPath(import.meta.url) === realOr(process.argv[1]);
if (isMain) {
  let input = null;
  try { input = JSON.parse(readFileSync(0, "utf8")); } catch { process.exit(0); }
  const env = process.env;
  const result = decide(input, env);
  if (result.decision === "deny") {
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: result.reason } }) + "\n");
  } else if (result.snapshot) {
    try { snapshot(result.snapshot, env); } catch { process.exitCode = 0; }
  }
}
