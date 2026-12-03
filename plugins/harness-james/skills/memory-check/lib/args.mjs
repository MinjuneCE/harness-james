export class UsageError extends Error {}

export const USAGE = "사용법: memory-check.mjs [--memory-dir d] [--config f] [--usage [--since YYYY-MM-DD]] [--json] [--out f]";

const VALUED = new Set(["--memory-dir", "--config", "--since", "--out"]);

export function parseArgs(argv) {
  const out = { memoryDir: null, config: null, usage: false, since: null, json: false, out: null, help: false };
  for (let i = 0; i < argv.length; i++) {
    let a = argv[i];
    let value = null;
    const eq = a.indexOf("=");
    if (a.startsWith("--") && eq > 0) { value = a.slice(eq + 1); a = a.slice(0, eq); }
    if (VALUED.has(a)) {
      if (value === null) {
        if (i + 1 >= argv.length) throw new UsageError(`${a}에 값이 없습니다`);
        value = argv[++i];
      }
      if (a === "--memory-dir") out.memoryDir = value;
      else if (a === "--config") out.config = value;
      else if (a === "--out") out.out = value;
      else out.since = value;
      continue;
    }
    if (a === "--usage") out.usage = true;
    else if (a === "--json") out.json = true;
    else if (a === "-h" || a === "--help") out.help = true;
    else throw new UsageError(`모르는 인자: ${argv[i]}`);
  }
  if (out.since !== null) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(out.since) || Number.isNaN(Date.parse(`${out.since}T00:00:00Z`))) throw new UsageError(`--since는 YYYY-MM-DD여야 합니다: ${out.since}`);
    if (!out.usage) throw new UsageError("--since는 --usage와 함께 씁니다");
  }
  return out;
}
