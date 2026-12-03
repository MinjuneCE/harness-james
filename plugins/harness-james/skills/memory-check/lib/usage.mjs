import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { INDEX } from "./memory.mjs";
import { finding } from "./finding.mjs";
import { projectSlugOf } from "./locate.mjs";

const READ_VERB = /(?<![\w-])(cat|head|tail|sed\s+-n|grep|egrep|rg|less|bat|awk|wc)(?![\w-])/;
const HARMLESS_REDIRECT = /\d*>&\d+|&?\d*>\s*\/dev\/null/g;
const WRITE_MARK = /(^|[^<])>|(?<![\w-])tee(?![\w-])|sed\s+-i|(?<![\w-])(mv|cp|rm|perl\s+-i)(?![\w-])/;
const FILE_TOOLS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NAME = String.raw`([^/\s"'\`\\;|&<>()]+\.md)`;

function matcher(memoryDir) {
  const patterns = [new RegExp(`${escape(memoryDir)}/${NAME}`, "g"), new RegExp(`projects/${escape(projectSlugOf(memoryDir))}/memory/${NAME}`, "g")];
  return (text) => {
    const found = new Set();
    for (const re of patterns) for (const m of String(text ?? "").matchAll(re)) found.add(m[1]);
    return [...found];
  };
}

function scanSession(path, filesIn) {
  const reads = new Map(), writes = new Set();
  const read = (f) => reads.set(f, (reads.get(f) ?? 0) + 1);
  for (const line of readFileSync(path, "utf8").split("\n")) {
    if (!line.includes('"tool_use"') || !line.includes(".md")) continue;
    let d;
    try { d = JSON.parse(line); } catch { continue; }
    const content = d?.message?.content;
    if (!Array.isArray(content)) continue;
    for (const b of content) {
      if (b?.type !== "tool_use") continue;
      const input = b.input ?? {};
      if (b.name === "Read") for (const f of filesIn(input.file_path)) read(f);
      else if (FILE_TOOLS.has(b.name)) for (const f of filesIn(input.file_path ?? input.notebook_path)) writes.add(f);
      else if (b.name === "Bash") {
        const cmd = String(input.command ?? "");
        const files = filesIn(cmd);
        if (!files.length) continue;
        if (WRITE_MARK.test(cmd.replace(HARMLESS_REDIRECT, ""))) continue;
        if (READ_VERB.test(cmd)) for (const f of files) read(f);
      }
    }
  }
  reads.delete(INDEX);
  return { reads, writes };
}

const quantile = (sorted, q) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] : 0);

export function usageCheck(mem, { transcriptsDir, since, memoryDir }) {
  if (!existsSync(transcriptsDir)) return [finding("INFO", "usage", `대화 기록 폴더가 없습니다(${transcriptsDir})`, { data: { sessions: 0, transcriptsDir } })];
  const sinceMs = since ? new Date(`${since}T00:00:00`).getTime() : null;
  const sessions = readdirSync(transcriptsDir).filter((f) => f.endsWith(".jsonl")).map((f) => join(transcriptsDir, f)).filter((p) => statSync(p).isFile() && (sinceMs === null || statSync(p).mtimeMs >= sinceMs)).sort();
  const filesIn = matcher(memoryDir);
  const hubSet = new Set(mem.hubs.map((h) => h.file));
  const folded = new Set(mem.hubs.flatMap((h) => h.members.map((e) => e.target)));
  const existing = new Set(mem.files.map((f) => f.file));
  const perFile = new Map();
  let withReads = 0, readOnly = 0;
  const perSession = [];
  for (const s of sessions) {
    const { reads, writes } = scanSession(s, filesIn);
    const bodies = [...reads.keys()].filter((f) => !hubSet.has(f));
    perSession.push(bodies.length);
    if (bodies.length) withReads++;
    if (bodies.some((f) => !writes.has(f))) readOnly++;
    for (const [f, n] of reads) {
      const row = perFile.get(f) ?? { file: f, reads: 0, sessions: 0, readOnlySessions: 0, exists: existing.has(f) };
      row.reads += n; row.sessions++;
      if (!writes.has(f)) row.readOnlySessions++;
      perFile.set(f, row);
    }
  }
  const rows = [...perFile.values()].sort((a, b) => b.reads - a.reads || a.file.localeCompare(b.file));
  const files = rows.filter((r) => !hubSet.has(r.file));
  const hubs = mem.hubs.map((h) => perFile.get(h.file) ?? { file: h.file, reads: 0, sessions: 0, readOnlySessions: 0, exists: true });
  const foldedRows = files.filter((r) => folded.has(r.file));
  const neverRead = mem.files.filter((f) => !f.isHub && !perFile.has(f.file)).map((f) => f.file);
  perSession.sort((a, b) => a - b);
  const data = {
    transcriptsDir, since: since ?? null, sessions: sessions.length, sessionsWithReads: withReads, sessionsReadOnly: readOnly,
    readsPerSession: { median: quantile(perSession, 0.5), p90: quantile(perSession, 0.9) },
    files, hubs, neverRead,
    folded: { members: folded.size, reads: foldedRows.reduce((n, r) => n + r.reads, 0), files: foldedRows },
  };
  const pct = sessions.length ? Math.round((withReads / sessions.length) * 1000) / 10 : 0;
  return [finding("INFO", "usage", `대화 기록 ${sessions.length}개${since ? `(${since} 이후)` : ""} 중 메모리 본문을 연 세션 ${withReads}개(${pct}%), 쓰지 않고 읽기만 한 세션 ${readOnly}개. 본문 열람 ${files.reduce((n, r) => n + r.reads, 0)}번, 한 번도 안 열린 파일 ${neverRead.length}개${mem.hubs.length ? `, 허브에 접힌 ${folded.size}개의 열람 ${data.folded.reads}번` : ""}`, { data })];
}
