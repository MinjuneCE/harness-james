import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export const INDEX = "MEMORY.md";
export const TYPES = new Set(["user", "feedback", "project", "reference"]);
const ENTRY = /^\s*[-*]\s+.*?\]\(([^)\s]+\.md)\)/;
const escapeRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// 허브 구조의 표시 글: 허브 파일 이름 앞부분, 허브 안 교차 줄 머리, 목차의 "새 줄" 칸 머리. 설정 layout으로 바꾼다.
export const DEFAULT_LAYOUT = Object.freeze({ hubPrefix: "hub_", crossHeading: "Also applies here", unfiledHeading: "New, not filed yet" });

export function marksOf(layout = {}) {
  const l = { ...DEFAULT_LAYOUT, ...layout };
  const stem = l.hubPrefix.replace(/[_-]+$/, "");
  return {
    ...l,
    hubFile: new RegExp(`^${escapeRe(l.hubPrefix)}.+\\.md$`),
    crossHead: new RegExp(`^\\s*${escapeRe(l.crossHeading)}(?![\\p{L}\\p{N}_])`, "iu"),
    unfiledHead: new RegExp(`^#{1,6}\\s*${escapeRe(l.unfiledHeading)}`, "iu"),
    hubStem: new RegExp(`^${escapeRe(stem.toLowerCase())}${stem === l.hubPrefix ? "" : "[_-]"}`),
  };
}
const DEFAULT_MARKS = marksOf();

const unquote = (v) => {
  const t = v.trim();
  if (t.startsWith('"') && t.endsWith('"') && t.length >= 2) {
    try { return JSON.parse(t); } catch { return t.slice(1, -1); }
  }
  if (t.startsWith("'") && t.endsWith("'") && t.length >= 2) return t.slice(1, -1).replace(/''/g, "'");
  return t;
};

export function parseFrontmatter(text) {
  const lines = text.split(/\r?\n/);
  if (lines[0] !== "---") return { has: false, fields: {}, metadata: {}, body: text, bodyStartLine: 1 };
  const end = lines.indexOf("---", 1);
  if (end < 0) return { has: false, fields: {}, metadata: {}, body: text, bodyStartLine: 1 };
  const fields = {}, metadata = {};
  let inMeta = false;
  for (let i = 1; i < end; i++) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const top = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    const nested = /^\s+([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    let key, value, target;
    if (top) { key = top[1]; value = top[2]; target = fields; inMeta = key === "metadata" && value.trim() === ""; if (inMeta) { fields.metadata = metadata; continue; } }
    else if (nested && inMeta) { key = nested[1]; value = nested[2]; target = metadata; }
    else continue;
    if (/^[>|][-+]?$/.test(value.trim())) {
      const parts = [];
      const keyIndent = /^\s*/.exec(line)[0].length;
      while (i + 1 < end && /^\s*\S/.test(lines[i + 1]) && /^\s*/.exec(lines[i + 1])[0].length > keyIndent) parts.push(lines[++i].trim());
      target[key] = parts.join(value.trim().startsWith("|") ? "\n" : " ");
    } else target[key] = unquote(value);
  }
  return { has: true, fields, metadata, body: lines.slice(end + 1).join("\n"), bodyStartLine: end + 2 };
}

export function entriesOf(text, marks = DEFAULT_MARKS) {
  const out = [];
  let section = "", cross = false;
  text.split(/\r?\n/).forEach((line, i) => {
    const h = /^#{1,6}\s+(.*)$/.exec(line);
    if (h) { section = h[1].trim(); cross = false; }
    if (marks.crossHead.test(line)) { cross = true; return; }
    const m = ENTRY.exec(line);
    if (m) out.push({ target: m[1], line: line.trim(), lineNo: i + 1, section, cross });
  });
  return out;
}

export function canonicalLine(line) {
  let t = line.trim().replace(/^[-*]\s+/, "").replace(/^always-on:\s*/i, "");
  for (let prev = null; prev !== t; ) {
    prev = t;
    t = t.replace(/\s*\(filed in hub [^)]*\)\s*$/i, "").replace(/\s*\[cleanup candidate\]\s*$/i, "").replace(/\s*\[ref\s*(?:→|->)\s*[^\]]*\]\s*$/i, "").trim();
  }
  return t;
}

export function filedInOf(line) {
  if (/^\s*[-*]\s+always-on:/i.test(line)) return "always-on";
  const m = /\(filed in hub ([^)]*)\)\s*(?:\[[^\]]*\]\s*)*$/i.exec(line);
  return m ? m[1].trim() : null;
}

export const hubKey = (s, marks = DEFAULT_MARKS) => s.toLowerCase().replace(marks.hubStem, "").replace(/\.md$/, "").replace(/_/g, "-");

export function loadMemory(dir, layoutConfig = {}) {
  const marks = marksOf(layoutConfig);
  const names = readdirSync(dir).filter((f) => f.endsWith(".md") && statSync(join(dir, f)).isFile()).sort();
  const indexText = names.includes(INDEX) ? readFileSync(join(dir, INDEX), "utf8") : null;
  const files = names.filter((f) => f !== INDEX).map((file) => {
    const text = readFileSync(join(dir, file), "utf8");
    const fm = parseFrontmatter(text);
    const isHub = marks.hubFile.test(file);
    const entries = isHub ? entriesOf(fm.body, marks) : [];
    return {
      file,
      text,
      fm,
      body: fm.body,
      isHub,
      name: fm.fields.name ?? null,
      description: fm.fields.description ?? null,
      type: fm.metadata.type ?? null,
      modified: fm.metadata.modified ?? null,
      members: entries.filter((e) => !e.cross),
      cross: entries.filter((e) => e.cross),
    };
  });
  const indexEntries = indexText === null ? [] : entriesOf(indexText, marks);
  const hubs = files.filter((f) => f.isHub);
  const layout = hubs.length || indexEntries.some((e) => marks.hubFile.test(e.target)) ? "hubs" : "flat";
  const unfiled = indexEntries.filter((e) => marks.unfiledHead.test(`## ${e.section}`));
  return { dir, indexText, indexEntries, files, hubs, layout, marks, unfiled, hasUnfiledSection: indexText !== null && indexText.split(/\r?\n/).some((l) => marks.unfiledHead.test(l)) };
}
