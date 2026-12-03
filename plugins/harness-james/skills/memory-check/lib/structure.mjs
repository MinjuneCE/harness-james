import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { INDEX, canonicalLine, entriesOf, filedInOf, hubKey } from "./memory.mjs";
import { finding, ok } from "./finding.mjs";

const HUB_COUNT = /\((\d+)\)\s*$/;

export function placementsOf(mem) {
  const exists = new Set(mem.files.map((f) => f.file));
  const hubs = new Set(mem.hubs.map((h) => h.file));
  const places = new Map();
  const put = (file, where, entry) => { if (!places.has(file)) places.set(file, []); places.get(file).push({ where, entry }); };
  for (const e of mem.indexEntries) if (exists.has(e.target) && !hubs.has(e.target)) put(e.target, INDEX, e);
  for (const h of mem.hubs) for (const e of h.members) if (exists.has(e.target) && !hubs.has(e.target)) put(e.target, h.file, e);
  return places;
}

export function pairingCheck(mem) {
  const out = [];
  if (mem.indexText === null) return [finding("FAIL", "no-index", `${INDEX}가 없습니다`)];
  const exists = new Set(mem.files.map((f) => f.file));
  const hubFiles = new Set(mem.hubs.map((h) => h.file));
  for (const e of mem.indexEntries) {
    if (!exists.has(e.target)) out.push(finding("FAIL", "missing-file", `${INDEX}:${e.lineNo}가 가리키는 ${e.target}이(가) 없습니다`, { file: e.target, data: { from: INDEX, line: e.lineNo } }));
  }
  for (const h of mem.hubs) {
    for (const e of h.members) {
      if (!exists.has(e.target)) out.push(finding("FAIL", "missing-file", `${h.file}:${e.lineNo}가 가리키는 ${e.target}이(가) 없습니다`, { file: e.target, data: { from: h.file, line: e.lineNo } }));
    }
    const listed = mem.indexEntries.filter((e) => e.target === h.file);
    if (listed.length === 0) out.push(finding("FAIL", "hub-unlisted", `허브 ${h.file}이(가) ${INDEX}에 없습니다`, { file: h.file }));
    if (listed.length > 1) out.push(finding("FAIL", "duplicate", `허브 ${h.file}이(가) ${INDEX}에 ${listed.length}번 나옵니다`, { file: h.file, data: { places: listed.map((e) => `${INDEX}:${e.lineNo}`) } }));
    for (const e of listed) {
      const m = HUB_COUNT.exec(e.line);
      if (m && Number(m[1]) !== h.members.length) out.push(finding("WARN", "hub-count", `${INDEX}:${e.lineNo}의 항목 수 (${m[1]})가 ${h.file}의 소속 줄 ${h.members.length}개와 다릅니다`, { file: h.file, data: { claimed: Number(m[1]), actual: h.members.length } }));
    }
  }
  const places = placementsOf(mem);
  for (const f of mem.files) {
    if (hubFiles.has(f.file)) continue;
    const p = places.get(f.file) ?? [];
    if (p.length === 0) out.push(finding("FAIL", "orphan", `${f.file}이(가) ${mem.layout === "hubs" ? `${INDEX}와 허브 소속 줄` : INDEX} 어디에도 없습니다`, { file: f.file }));
    if (p.length > 1) out.push(finding("FAIL", "duplicate", `${f.file}이(가) ${p.length}곳에 소속돼 있습니다: ${p.map((x) => `${x.where}:${x.entry.lineNo}`).join(", ")}`, { file: f.file, data: { places: p.map((x) => `${x.where}:${x.entry.lineNo}`) } }));
  }
  for (const h of mem.hubs) {
    for (const c of h.cross) {
      if (!exists.has(c.target)) { out.push(finding("FAIL", "cross-missing", `${h.file}:${c.lineNo}의 교차 줄이 가리키는 ${c.target}이(가) 없습니다`, { file: c.target, data: { hub: h.file, line: c.lineNo } })); continue; }
      const p = places.get(c.target) ?? [];
      if (p.length !== 1) continue;
      const owner = p[0];
      if (canonicalLine(c.line) !== canonicalLine(owner.entry.line)) {
        out.push(finding("WARN", "cross-mismatch", `${h.file}:${c.lineNo}의 교차 줄이 소속 줄(${owner.where}:${owner.entry.lineNo})과 글자가 다릅니다`, { file: c.target, data: { hub: h.file, cross: c.line, filed: owner.entry.line } }));
      }
      const claimed = filedInOf(c.line);
      const actual = owner.where === INDEX ? "always-on" : hubKey(owner.where, mem.marks);
      if (claimed && hubKey(claimed, mem.marks) !== actual) {
        out.push(finding("WARN", "cross-hub-mismatch", `${h.file}:${c.lineNo}의 교차 줄은 소속을 "${claimed}"로 적었지만 실제 소속은 ${owner.where}입니다`, { file: c.target, data: { hub: h.file, claimed, actual: owner.where } }));
      }
    }
  }
  if (!out.length) {
    const memoryFiles = mem.files.length - mem.hubs.length;
    out.push(ok(`메모리 파일 ${memoryFiles}개가 모두 정확히 한 곳에 있습니다(${mem.layout === "hubs" ? `${INDEX} + 허브 ${mem.hubs.length}개` : INDEX})`, { data: { files: memoryFiles, hubs: mem.hubs.length } }));
  }
  return out;
}

export function alwaysOnCheck(mem, config, configFound) {
  if (!configFound) return [finding("INFO", "no-config", "설정 파일이 없어 상시 목록을 볼 수 없습니다(memory-check.example.json 참고)")];
  const out = [];
  const exists = new Set(mem.files.map((f) => f.file));
  const inIndex = new Set(mem.indexEntries.map((e) => e.target));
  const inHub = new Map();
  for (const h of mem.hubs) for (const e of h.members) inHub.set(e.target, h.file);
  for (const f of config.alwaysOn) {
    if (!exists.has(f)) out.push(finding("WARN", "missing-file", `상시 목록의 ${f}이(가) 메모리 폴더에 없습니다`, { file: f }));
    else if (inIndex.has(f)) continue;
    else if (inHub.has(f)) out.push(finding("FAIL", "only-in-hub", `상시 기억 ${f}이(가) ${INDEX}에 없고 허브 ${inHub.get(f)}에만 있습니다`, { file: f, data: { hub: inHub.get(f) } }));
    else out.push(finding("FAIL", "not-in-index", `상시 기억 ${f}이(가) ${INDEX}에 없습니다`, { file: f }));
  }
  if (!out.length) out.push(ok(`상시 ${config.alwaysOn.length}개가 모두 ${INDEX}에 있습니다`, { data: { count: config.alwaysOn.length } }));
  return out;
}

export function snapshotCheck(mem, snapshotDir) {
  const snaps = existsSync(snapshotDir) ? readdirSync(snapshotDir).filter((f) => f.endsWith(".md")).sort() : [];
  if (!snaps.length) return [finding("INFO", "none", `보호 hook 스냅숏이 없습니다(${snapshotDir})`)];
  const latest = join(snapshotDir, snaps[snaps.length - 1]);
  const current = new Set([...mem.indexEntries.map((e) => e.target), ...mem.hubs.flatMap((h) => [...h.members, ...h.cross].map((e) => e.target))]);
  const seen = new Set();
  const lost = entriesOf(readFileSync(latest, "utf8"), mem.marks).filter((e) => !current.has(e.target) && !seen.has(e.target) && seen.add(e.target));
  if (lost.length) return [finding("WARN", "dropped", `마지막 스냅숏에 있던 목차 줄 ${lost.length}개가 지금 ${INDEX}와 허브에 없습니다`, { items: lost.map((e) => e.line), data: { snapshot: latest } })];
  return [ok(`마지막 스냅숏의 목차 줄이 모두 남아 있습니다`, { data: { snapshot: latest } })];
}
