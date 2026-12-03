import { existsSync, readFileSync } from "node:fs";
import { DEFAULT_LAYOUT } from "./memory.mjs";

export const DEFAULTS = Object.freeze({
  alwaysOn: [],
  limits: Object.freeze({ bytes: 25000, lines: 200 }),
  budget: Object.freeze({ indexBytes: 10000, hubBytes: 8192, unfiledLines: 15 }),
  staleDays: 30,
  duplicateMinScore: 0.5,
  layout: DEFAULT_LAYOUT,
});

export class ConfigError extends Error {}

const isPositive = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;

function mergeSection(name, given) {
  if (given === undefined) return { ...DEFAULTS[name] };
  if (typeof given !== "object" || given === null || Array.isArray(given)) throw new ConfigError(`${name}은(는) 객체여야 합니다`);
  const out = { ...DEFAULTS[name] };
  for (const [k, v] of Object.entries(given)) {
    if (!(k in out)) throw new ConfigError(`모르는 설정 키: ${name}.${k}`);
    if (!isPositive(v)) throw new ConfigError(`${name}.${k}는 0 이상의 숫자여야 합니다`);
    out[k] = v;
  }
  return out;
}

function mergeLayout(given) {
  if (given === undefined) return { ...DEFAULTS.layout };
  if (typeof given !== "object" || given === null || Array.isArray(given)) throw new ConfigError("layout은(는) 객체여야 합니다");
  const out = { ...DEFAULTS.layout };
  for (const [k, v] of Object.entries(given)) {
    if (!(k in out)) throw new ConfigError(`모르는 설정 키: layout.${k}`);
    if (typeof v !== "string" || v.trim() === "" || /[\r\n]/.test(v)) throw new ConfigError(`layout.${k}는 한 줄 글이어야 합니다`);
    out[k] = v.trim();
  }
  if (!/^[A-Za-z0-9][\w-]*$/.test(out.hubPrefix)) throw new ConfigError("layout.hubPrefix는 영문·숫자·_·-로 된 파일 이름 앞부분이어야 합니다");
  return out;
}

export function normalizeConfig(raw) {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new ConfigError("설정 파일은 JSON 객체여야 합니다");
  for (const k of Object.keys(raw)) if (!(k in DEFAULTS)) throw new ConfigError(`모르는 설정 키: ${k}`);
  const alwaysOn = raw.alwaysOn ?? [];
  if (!Array.isArray(alwaysOn) || alwaysOn.some((x) => typeof x !== "string")) throw new ConfigError("alwaysOn은 파일 이름 목록이어야 합니다");
  const staleDays = raw.staleDays ?? DEFAULTS.staleDays;
  const duplicateMinScore = raw.duplicateMinScore ?? DEFAULTS.duplicateMinScore;
  if (!isPositive(staleDays)) throw new ConfigError("staleDays는 0 이상의 숫자여야 합니다");
  if (!isPositive(duplicateMinScore) || duplicateMinScore > 1) throw new ConfigError("duplicateMinScore는 0~1 사이 숫자여야 합니다");
  return {
    alwaysOn: [...alwaysOn],
    limits: mergeSection("limits", raw.limits),
    budget: mergeSection("budget", raw.budget),
    staleDays,
    duplicateMinScore,
    layout: mergeLayout(raw.layout),
  };
}

export function loadConfig(path) {
  if (!existsSync(path)) return { config: normalizeConfig({}), found: false };
  let raw;
  try { raw = JSON.parse(readFileSync(path, "utf8")); }
  catch (e) { throw new ConfigError(`설정 파일을 읽을 수 없습니다(${path}): ${e.message}`); }
  return { config: normalizeConfig(raw), found: true };
}
