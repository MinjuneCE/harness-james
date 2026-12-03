import { INDEX } from "./memory.mjs";
import { finding, ok } from "./finding.mjs";

export function loadedText(text) {
  let t = text;
  const fm = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(t);
  if (fm) t = t.slice(fm[0].length);
  return t.replace(/^[ \t]*<!--[\s\S]*?-->[ \t]*(?:\r?\n|$)/gm, "");
}

export function measure(text) {
  const lines = text === "" ? 0 : text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
  return { bytes: Buffer.byteLength(text, "utf8"), lines };
}

const pct = (n, of) => Math.round((n / of) * 1000) / 10;
const withPct = (m, limits) => ({ ...m, bytesPct: pct(m.bytes, limits.bytes), linesPct: pct(m.lines, limits.lines) });

export function budgetCheck(mem, config) {
  if (mem.indexText === null) return [finding("FAIL", "no-index", `${INDEX}가 없습니다`)];
  const { limits, budget } = config;
  const raw = withPct(measure(mem.indexText), limits);
  const loaded = withPct(measure(loadedText(mem.indexText)), limits);
  const out = [];
  const over = loaded.bytes > limits.bytes || loaded.lines > limits.lines;
  const overBudget = loaded.bytes > budget.indexBytes;
  out.push(finding(over || overBudget ? "INFO" : "PASS", "index",
    `${INDEX}: 원본 ${raw.lines}줄·${raw.bytes.toLocaleString("en-US")}B(${raw.bytesPct}%), 실리는 내용 ${loaded.lines}줄·${loaded.bytes.toLocaleString("en-US")}B(바이트 ${loaded.bytesPct}%, 줄 ${loaded.linesPct}%), 한도 ${limits.bytes.toLocaleString("en-US")}B·${limits.lines}줄, 내부 예산 ${budget.indexBytes.toLocaleString("en-US")}B`,
    { data: { raw, loaded, limits, budget: budget.indexBytes } }));
  if (over) out.push(finding("FAIL", "index-limit", `${INDEX}의 실리는 내용이 한도를 넘어 뒷부분이 시작 때 잘립니다`, { data: { loaded, limits } }));
  if (overBudget) out.push(finding("WARN", "index-budget", `${INDEX}가 내부 예산 ${budget.indexBytes.toLocaleString("en-US")}B를 넘었습니다. 메모리 정리 세션에서 합치기·지우기나 허브로 접기를 고를 때입니다`, { data: { bytes: loaded.bytes, budget: budget.indexBytes } }));
  if (mem.hubs.length) {
    const sizes = mem.hubs.map((h) => ({ file: h.file, ...measure(h.text) }));
    for (const s of sizes) if (s.bytes > budget.hubBytes) out.push(finding("WARN", "hub", `허브 ${s.file}이(가) ${s.bytes.toLocaleString("en-US")}B로 허브 예산 ${budget.hubBytes.toLocaleString("en-US")}B를 넘었습니다. 나누기를 검토하세요`, { file: s.file, data: s }));
    if (!sizes.some((s) => s.bytes > budget.hubBytes)) out.push(ok(`허브 ${sizes.length}개 모두 허브 예산 안입니다(최대 ${Math.max(...sizes.map((s) => s.bytes)).toLocaleString("en-US")}B)`, { kind: "hubs", data: { hubs: sizes } }));
  }
  if (mem.hasUnfiledSection) {
    const count = mem.unfiled.length;
    if (count > budget.unfiledLines) out.push(finding("WARN", "unfiled", `"${mem.marks.unfiledHeading}" 줄이 ${count}개로 문턱 ${budget.unfiledLines}개를 넘었습니다. 허브로 접을 때입니다`, { data: { count, threshold: budget.unfiledLines } }));
    else out.push(finding("PASS", "unfiled", `"${mem.marks.unfiledHeading}" 줄 ${count}개(문턱 ${budget.unfiledLines})`, { data: { count, threshold: budget.unfiledLines } }));
  }
  return out;
}
