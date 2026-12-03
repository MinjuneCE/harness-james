#!/usr/bin/env node
import { existsSync, lstatSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs, UsageError, USAGE } from "../lib/args.mjs";
import { loadConfig, ConfigError } from "../lib/config.mjs";
import { resolveMemoryDir, defaultConfigPath, projectRoot, expandHome } from "../lib/locate.mjs";
import { runChecks } from "../lib/run.mjs";
import { renderMarkdown } from "../lib/report.mjs";

function isMemoryFile(path, dir) {
  if (!existsSync(path)) return false;
  const st = statSync(path);
  return readdirSync(dir).some((f) => {
    const m = statSync(join(dir, f));
    return m.dev === st.dev && m.ino === st.ino;
  });
}

function isSymlink(path) {
  try { return lstatSync(path).isSymbolicLink(); } catch { return false; }
}

function isInside(path, dir) {
  if (isSymlink(path) || isMemoryFile(path, dir)) return true;
  const target = statSync(dir);
  for (let p = resolve(path); ; p = dirname(p)) {
    if (existsSync(p)) {
      const st = statSync(p);
      if (st.dev === target.dev && st.ino === target.ino) return true;
    }
    if (dirname(p) === p) return false;
  }
}

function main(argv, env, cwd) {
  const args = parseArgs(argv);
  if (args.help) { process.stdout.write(USAGE + "\n"); return 0; }
  const memoryDir = resolveMemoryDir({ explicit: args.memoryDir, cwd, env });
  if (!existsSync(memoryDir) || !statSync(memoryDir).isDirectory()) throw new UsageError(`메모리 폴더가 없습니다: ${memoryDir}`);
  const configPath = args.config ? resolve(cwd, expandHome(args.config, env)) : defaultConfigPath(memoryDir);
  const { config, found } = loadConfig(configPath);
  const outPath = args.out ? resolve(cwd, expandHome(args.out, env)) : null;
  if (outPath && isInside(outPath, memoryDir)) throw new UsageError(`메모리 폴더 안에는 쓰지 않습니다: ${outPath}`);
  const nowRaw = env.MEMORY_CHECK_NOW;
  const now = nowRaw ? new Date(nowRaw) : new Date();
  if (Number.isNaN(now.getTime())) throw new UsageError(`MEMORY_CHECK_NOW를 읽을 수 없습니다: ${nowRaw}`);
  const report = runChecks({ memoryDir, config, configPath, configFound: found, root: projectRoot(cwd, env), cwd, env, now, usage: args.usage, since: args.since });
  const text = args.json ? JSON.stringify(report, null, 2) + "\n" : renderMarkdown(report);
  if (outPath) writeFileSync(outPath, text);
  else process.stdout.write(text);
  return report.counts.FAIL ? 1 : 0;
}

try {
  process.exitCode = main(process.argv.slice(2), process.env, process.cwd());
} catch (e) {
  const known = e instanceof UsageError || e instanceof ConfigError;
  process.stderr.write(`memory-check: ${known ? e.message : e.stack}\n${e instanceof UsageError ? USAGE + "\n" : ""}`);
  process.exitCode = 2;
}
