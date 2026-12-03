import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

const blank = (v) => v === undefined || v === null || v === "";

export const homeOf = (env) => (blank(env.HOME) ? homedir() : env.HOME);
export const configDirOf = (env) => (blank(env.CLAUDE_CONFIG_DIR) ? join(homeOf(env), ".claude") : env.CLAUDE_CONFIG_DIR);
export const expandHome = (p, env) => p.replace(/^~(?=\/|$)/, homeOf(env));
export const slugOf = (path) => path.replace(/[^A-Za-z0-9]/g, "-");

function git(cwd, args) {
  try { return execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 5000 }).trim(); }
  catch { return null; }
}

export function projectRoot(cwd, env) {
  if (!blank(env.CLAUDE_PROJECT_DIR)) return resolve(env.CLAUDE_PROJECT_DIR);
  return git(cwd, ["rev-parse", "--show-toplevel"]) ?? resolve(cwd);
}

function repoRootForSlug(cwd) {
  const common = git(cwd, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  if (common && basename(common) === ".git") return dirname(common);
  return git(cwd, ["rev-parse", "--show-toplevel"]) ?? resolve(cwd);
}

function settingValue(file) {
  try {
    const v = JSON.parse(readFileSync(file, "utf8"))?.autoMemoryDirectory;
    return typeof v === "string" && v ? v : null;
  } catch { return null; }
}

const MANAGED_SETTINGS = {
  darwin: "/Library/Application Support/ClaudeCode/managed-settings.json",
  linux: "/etc/claude-code/managed-settings.json",
  win32: "C:\\Program Files\\ClaudeCode\\managed-settings.json",
};

export const managedSettingsPath = (env) => (blank(env.MEMORY_CHECK_MANAGED_SETTINGS) ? MANAGED_SETTINGS[process.platform] ?? MANAGED_SETTINGS.linux : env.MEMORY_CHECK_MANAGED_SETTINGS);

export function resolveMemoryDir({ explicit, cwd, env }) {
  if (explicit) return resolve(cwd, expandHome(explicit, env));
  const root = projectRoot(cwd, env);
  for (const f of [managedSettingsPath(env), join(root, ".claude", "settings.local.json"), join(root, ".claude", "settings.json"), join(configDirOf(env), "settings.json")]) {
    const v = settingValue(f);
    if (v) return resolve(expandHome(v, env));
  }
  return join(configDirOf(env), "projects", projectNameOf(cwd, env), "memory");
}

function projectNameOf(cwd, env) {
  if (!blank(env.CLAUDE_CONFIG_DIR) && !blank(env.CLAUDE_CODE_PROJECT_DIR_NAME)) return env.CLAUDE_CODE_PROJECT_DIR_NAME;
  return slugOf(repoRootForSlug(cwd));
}

export const defaultConfigPath = (memoryDir) => join(dirname(memoryDir), "memory-check.json");

export function projectSlugOf(memoryDir) {
  const parent = dirname(memoryDir);
  return basename(dirname(parent)) === "projects" ? basename(parent) : slugOf(memoryDir);
}

export function transcriptsDirOf(memoryDir, cwd, env) {
  const parent = dirname(memoryDir);
  if (basename(dirname(parent)) === "projects") return parent;
  return join(configDirOf(env), "projects", projectNameOf(cwd, env));
}

const realOr = (p) => { try { return realpathSync(p); } catch { return resolve(p); } };

// 스냅숏 하위 폴더 이름(memory-guard의 snapshotKey와 같은 규칙): 기본 설정 폴더(~/.claude)의
// projects/<이름>/memory면 <이름>, 그 밖(다른 프로필의 설정 폴더, autoMemoryDirectory)은 메모리 폴더의
// 실제 경로(링크를 푼 것)를 슬러그로 바꾼 것. 프로필마다 다른 메모리 폴더가 한 스냅숏 폴더에 섞이지 않고,
// projects가 기본 폴더로 이어진 프로필은 기본과 같은 폴더를 쓴다.
export function snapshotKeyOf(memoryDir, env) {
  const real = realOr(memoryDir);
  const parent = dirname(real);
  if (basename(real) === "memory" && dirname(parent) === realOr(join(homeOf(env), ".claude", "projects"))) return basename(parent);
  return slugOf(real);
}

export function snapshotDirOf(memoryDir, env) {
  const base = !blank(env.MEMORY_GUARD_STATE_DIR)
    ? env.MEMORY_GUARD_STATE_DIR
    : join(blank(env.XDG_STATE_HOME) ? join(homeOf(env), ".local", "state") : env.XDG_STATE_HOME, "memory-guard");
  return join(base, snapshotKeyOf(memoryDir, env));
}
