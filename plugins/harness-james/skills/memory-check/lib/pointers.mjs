import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { finding } from "./finding.mjs";
import { expandHome } from "./locate.mjs";

const REF = /\[ref\s*(?:→|->)\s*([^\]]+)\]/g;
const SPAN = /`([^`\n]+)`/g;
const FENCE = /^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$/gm;
const PATHISH = /^(~\/|\/|\.{1,2}\/|\.?[A-Za-z0-9_@][\w.@-]*\/)/;
const BAD = /\s|:\/\/|[<>{}$|"'()[\]]/;

const isCommandLike = (p) => p.startsWith("/") && (p.includes(":") || p.split("/").filter(Boolean).length < 2);

export function pointersIn(text) {
  const out = [];
  const seen = new Set();
  for (const line of text.replace(FENCE, "").split("\n")) {
    const raw = [...[...line.matchAll(SPAN)].map((m) => m[1]), ...[...line.matchAll(REF)].map((m) => m[1])];
    for (let p of raw) {
      p = p.trim().replace(/[.,;:]+$/, "").replace(/#L?\d+(-L?\d+)?$/, "").replace(/:\d+(-\d+)?$/, "");
      if (!p.includes("/") || BAD.test(p) || !PATHISH.test(p) || isCommandLike(p) || seen.has(p)) continue;
      seen.add(p);
      out.push({ path: p, line });
    }
  }
  return out;
}

const PLACEHOLDER = /(^|[\/_.-])(N{1,3}|X{1,3}|x|YYYY|YY|MM|DD|YYMMDD|YYYYMMDD|HHMM|NNN)(?=$|[\/_.-])/;
const SERVER_ROOTS = new Set(["root", "opt", "etc", "app", "srv", "home", "var", "usr", "data", "mnt"]);
const SAID_REMOVED = /(removed|deleted|gone|moved|renamed|no longer|retired|dropped|지웠|지움|삭제|없어|없앴|없음|옮겼|옮김|이름이 바뀌|폐기)/i;

export function whyMissingIsExpected(path, line) {
  if (PLACEHOLDER.test(path)) return "placeholder";
  if (path.startsWith(".git/")) return "other-repo";
  if (isAbsolute(path) && SERVER_ROOTS.has(path.split("/").filter(Boolean)[0])) return "server";
  if (SAID_REMOVED.test(line)) return "said-removed";
  return null;
}

function git(cwd, args) {
  try { return execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 10000, maxBuffer: 64 * 1024 * 1024 }); }
  catch { return null; }
}

function trackedIndex(root) {
  const files = new Set(), dirs = new Set();
  const listing = git(root, ["ls-files", "-z"]);
  if (listing === null) return { files, dirs, isRepo: false };
  for (const f of listing.split("\0").filter(Boolean)) {
    files.add(f);
    for (let d = dirname(f); d !== "."; d = dirname(d)) { if (dirs.has(d)) break; dirs.add(d); }
  }
  return { files, dirs, isRepo: true };
}

const globless = (p) => {
  const i = p.search(/[*?]/);
  if (i < 0) return { path: p, glob: false };
  const cut = p.slice(0, i);
  return { path: cut.endsWith("/") ? cut.slice(0, -1) : dirname(cut), glob: true };
};

function resolvePointer(path, root, env) {
  if (path === "~" || path.startsWith("~/")) return resolve(expandHome(path, env));
  if (path.startsWith("../")) return resolve(root, path);
  if (isAbsolute(path)) {
    const segs = path.split("/").filter(Boolean);
    return existsSync(`/${segs[0]}`) || SERVER_ROOTS.has(segs[0]) ? resolve(path) : null;
  }
  const rel = path.replace(/^(\.\/)+/, "");
  return existsSync(join(root, rel.split("/")[0])) ? resolve(root, rel) : null;
}

export function pointersCheck(mem, { root, env }) {
  const tracked = trackedIndex(root);
  const nestedCache = new Map();
  const isTracked = (abs) => {
    const rel = relative(root, abs);
    if (tracked.files.has(rel) || tracked.dirs.has(rel)) return true;
    const dir = statSync(abs).isDirectory() ? abs : dirname(abs);
    const key = `${dir}\0${abs}`;
    if (!nestedCache.has(key)) {
      const top = git(dir, ["rev-parse", "--show-toplevel"]);
      nestedCache.set(key, Boolean(top && resolve(top.trim()) !== resolve(root) && git(dir, ["ls-files", "--error-unmatch", "--", abs]) !== null));
    }
    return nestedCache.get(key);
  };
  const out = [], missing = [], explained = [], research = [], untracked = [], unknownBase = [];
  let checked = 0, inRepoTracked = 0, outside = 0;
  for (const f of mem.files) {
    for (const { path: p, line } of pointersIn(f.body)) {
      const { path, glob } = globless(p);
      const abs = resolvePointer(path, root, env);
      if (!abs) { unknownBase.push({ file: f.file, path: p }); continue; }
      checked++;
      if (!existsSync(abs)) {
        const reason = whyMissingIsExpected(p, line);
        if (reason) explained.push({ file: f.file, path: p, reason }); else missing.push({ file: f.file, path: p });
        continue;
      }
      const inRoot = abs === root || abs.startsWith(root + sep);
      if (!inRoot) { outside++; continue; }
      if (isTracked(abs)) { inRepoTracked++; continue; }
      const rel = relative(root, abs);
      if (rel === ".research" || rel.startsWith(`.research${sep}`)) research.push({ file: f.file, path: p });
      else untracked.push({ file: f.file, path: p });
    }
  }
  if (missing.length) out.push(finding("WARN", "missing", `가리키는 경로가 없는 것 ${missing.length}개`, { items: missing }));
  if (explained.length) out.push(finding("INFO", "missing-explained", `없지만 자리 표시·다른 레포·서버 경로이거나 본문이 지웠다·옮겼다고 적은 것 ${explained.length}개(참고)`, { items: explained }));
  if (research.length) out.push(finding("WARN", "untracked-research", `git 밖(.research)을 가리키는 것 ${research.length}개. 사라지거나 바뀌어도 기록이 남지 않습니다`, { items: research }));
  if (untracked.length) out.push(finding("INFO", "untracked", `레포 안이지만 git이 추적하지 않는 경로 ${untracked.length}개`, { items: untracked }));
  if (unknownBase.length) out.push(finding("INFO", "unknown-base", `어디 기준인지 알 수 없는 상대 경로 ${unknownBase.length}개(다른 레포 경로일 수 있음)`, { items: unknownBase }));
  const warn = missing.length + research.length;
  out.unshift(finding(warn ? "INFO" : "PASS", "summary", `경로 ${checked}개 확인: 레포 안 추적 ${inRepoTracked}, 레포 밖 있음 ${outside}, 문제 ${warn}${tracked.isRepo ? "" : ` (${root}은(는) git 레포가 아님)`}`, { data: { checked, tracked: inRepoTracked, outside, problems: warn, root } }));
  return out;
}
