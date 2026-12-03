import { TYPES } from "./memory.mjs";
import { finding, ok } from "./finding.mjs";

const DAY = 86400000;
const STOP = new Set(["the", "and", "for", "with", "from", "into", "that", "this", "are", "not", "but", "its", "our", "via", "per", "all", "any", "one", "can", "has", "was", "now"]);

export function formatCheck(mem) {
  const out = [];
  const byName = new Map();
  for (const f of mem.files) {
    if (!f.fm.has) { out.push(finding("FAIL", "no-frontmatter", `${f.file}에 frontmatter가 없습니다`, { file: f.file })); continue; }
    for (const [field, value] of [["name", f.name], ["description", f.description], ["metadata.type", f.type]]) {
      if (value === null || value === undefined || String(value).trim() === "") out.push(finding("FAIL", "missing-field", `${f.file}에 ${field}가 없습니다`, { file: f.file, data: { field } }));
    }
    if (f.type && !TYPES.has(f.type)) out.push(finding("FAIL", "bad-type", `${f.file}의 metadata.type "${f.type}"은(는) user·feedback·project·reference가 아닙니다`, { file: f.file, data: { type: f.type } }));
    if (f.name) { if (!byName.has(f.name)) byName.set(f.name, []); byName.get(f.name).push(f.file); }
  }
  for (const [name, files] of byName) if (files.length > 1) out.push(finding("FAIL", "duplicate-name", `name "${name}"이(가) ${files.join(", ")}에 겹칩니다`, { data: { name, files } }));
  const noModified = mem.files.filter((f) => f.fm.has && !f.isHub && !f.modified).map((f) => f.file);
  if (!out.length) out.push(ok(`파일 ${mem.files.length}개의 frontmatter 필수 칸(name, description, metadata.type)이 모두 있습니다`));
  if (noModified.length) out.push(finding("INFO", "no-modified", `metadata.modified가 없는 파일 ${noModified.length}개`, { items: noModified }));
  return out;
}

export function tokens(text) {
  return new Set(String(text ?? "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !STOP.has(w)));
}

export function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let both = 0;
  for (const x of a) if (b.has(x)) both++;
  return both / (a.size + b.size - both);
}

export function duplicatesCheck(mem, config) {
  const files = mem.files.filter((f) => !f.isHub && f.description).map((f) => ({ file: f.file, description: f.description, t: tokens(f.description) }));
  const pairs = [];
  for (let i = 0; i < files.length; i++) {
    for (let j = i + 1; j < files.length; j++) {
      const score = jaccard(files[i].t, files[j].t);
      if (score >= config.duplicateMinScore) pairs.push({ a: files[i].file, b: files[j].file, score: Math.round(score * 100) / 100 });
    }
  }
  pairs.sort((x, y) => y.score - x.score || x.a.localeCompare(y.a));
  if (!pairs.length) return [ok(`description 겹침이 ${config.duplicateMinScore} 이상인 쌍이 없습니다`)];
  return [finding("INFO", "pairs", `description이 많이 겹치는 쌍 ${pairs.length}개(겹침 ≥ ${config.duplicateMinScore}). 합칠지는 사람이 봅니다`, { items: pairs })];
}

export function staleCheck(mem, config, now) {
  const items = [];
  for (const f of mem.files) {
    if (f.isHub || !["project", "reference"].includes(f.type) || !f.modified) continue;
    const t = Date.parse(f.modified);
    if (Number.isNaN(t)) continue;
    const days = Math.floor((now.getTime() - t) / DAY);
    if (days > config.staleDays) items.push({ file: f.file, modified: f.modified, days });
  }
  items.sort((a, b) => b.days - a.days || a.file.localeCompare(b.file));
  if (!items.length) return [ok(`project·reference 중 ${config.staleDays}일 넘게 고치지 않은 것이 없습니다`)];
  return [finding("INFO", "stale", `project·reference 중 ${config.staleDays}일 넘게 고치지 않은 것 ${items.length}개(확인 필요, 지우라는 뜻이 아닙니다)`, { items })];
}
