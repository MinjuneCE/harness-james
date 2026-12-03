import { finding } from "./finding.mjs";

const LINK = /\[\[([^\]\n]+)\]\]/g;
const MIN_SIMILAR = 4;

export function stripCode(text) {
  return text
    .replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, "")
    .replace(/(`+)[^`\n][\s\S]*?\1/g, "");
}

export function linksIn(text) {
  return [...stripCode(text).matchAll(LINK)].map((m) => m[1].split("|")[0].trim()).filter(Boolean);
}

export const normName = (s) => s.toLowerCase().replace(/_/g, "-").replace(/^(feedback|project|user|reference)-/, "");

export function classifier(files) {
  const names = new Map(), stems = new Map(), normNames = new Map(), normStems = new Map();
  for (const f of files) {
    const stem = f.file.replace(/\.md$/, "");
    stems.set(stem, f);
    if (!normStems.has(normName(stem))) normStems.set(normName(stem), f);
    if (f.name) { names.set(f.name, f); if (!normNames.has(normName(f.name))) normNames.set(normName(f.name), f); }
  }
  return (target) => {
    if (names.has(target)) return { kind: "name", to: names.get(target) };
    if (stems.has(target)) return { kind: "file-stem", to: stems.get(target) };
    const n = normName(target);
    const v = normNames.get(n) ?? normStems.get(n);
    if (v) return { kind: "variant", to: v };
    if (n.length >= MIN_SIMILAR) {
      const found = new Map();
      for (const [k, f] of [...normNames, ...normStems]) if (k.length >= MIN_SIMILAR && (k.includes(n) || n.includes(k))) found.set(f.file, f);
      if (found.size) return { kind: "similar", to: null, candidates: [...found.values()].sort((a, b) => a.file.localeCompare(b.file)) };
    }
    return { kind: "none", to: null };
  };
}

const LABEL = { "file-stem": "파일 이름 줄기를 씀", variant: "접두어·_/- 변형", similar: "같은 이름은 없고 글자가 비슷한 이름만 있음", none: "대상 없음" };

export function linksCheck(mem) {
  const classify = classifier(mem.files);
  const sources = [...(mem.indexText === null ? [] : [{ file: "MEMORY.md", text: mem.indexText }]), ...mem.files.map((f) => ({ file: f.file, text: f.text }))];
  const occ = new Map();
  let total = 0;
  for (const s of sources) {
    for (const t of linksIn(s.text)) {
      total++;
      if (!occ.has(t)) occ.set(t, { count: 0, sources: new Set() });
      occ.get(t).count++;
      occ.get(t).sources.add(s.file);
    }
  }
  const out = [];
  const aliases = new Map();
  let variants = 0, unmatched = 0;
  for (const [target, o] of [...occ].sort((a, b) => a[0].localeCompare(b[0]))) {
    const c = classify(target);
    if (c.to && c.kind !== "similar") {
      const row = aliases.get(c.to.file) ?? { file: c.to.file, name: c.to.name, spellings: [] };
      row.spellings.push({ text: target, count: o.count });
      aliases.set(c.to.file, row);
    }
    if (c.kind === "name") continue;
    const suggestion = c.to ? c.to.name ?? c.to.file.replace(/\.md$/, "") : null;
    const verdict = c.kind === "file-stem" || c.kind === "variant" ? "WARN" : "INFO";
    if (verdict === "WARN") variants++; else unmatched++;
    const candidates = (c.candidates ?? []).map((f) => ({ name: f.name, file: f.file }));
    const hint = suggestion ? ` → [[${suggestion}]] (${c.to.file})` : candidates.length ? ` — 후보(글자만 비슷함, 뜻은 사람이 확인): ${candidates.map((x) => `${x.name ?? "-"} (${x.file})`).join(", ")}` : "";
    out.push(finding(verdict, c.kind, `[[${target}]] ${LABEL[c.kind]}${hint}, ${o.count}번(${[...o.sources].sort().join(", ")})`, { file: c.to?.file, data: { target, suggestion, candidates, count: o.count, sources: [...o.sources].sort() } }));
  }
  const rows = [...aliases.values()].filter((r) => r.spellings.some((s) => s.text !== r.name)).sort((a, b) => a.file.localeCompare(b.file));
  const multi = rows.filter((r) => r.spellings.length >= 2).length;
  const summary = { links: total, distinct: occ.size, mismatched: variants + unmatched, variants, unmatched, aliasFiles: rows.length, multiSpellingFiles: multi };
  out.unshift(finding(summary.mismatched ? "INFO" : "PASS", "summary", `[[링크]] ${total}개(대상 ${occ.size}종) 중 name과 안 맞는 대상 ${summary.mismatched}종: 표기 변형 ${variants}(WARN) + 비슷한 이름·대상 없음 ${unmatched}(INFO)`, { data: summary }));
  if (rows.length) out.push(finding("INFO", "aliases", `별칭 표: name과 다른 표기로 가리켜진 파일 ${rows.length}개(그중 표기가 2가지 이상 ${multi}개). 바른 표기는 [[name]]입니다`, { items: rows }));
  return out;
}
