// pane-collab 프로젝트 설정 `<작업 공간>/.loop/collab/config.json` 가운데 게시판 탭이 쓰는 칸만 읽는다.
// 규칙은 harness-james 플러그인 pane-collab 스킬의 lib/config.mjs와 같다: 파일이 없거나 깨지면 기본값,
// 타입이 맞지 않는 항목은 건너뛰고, "_"로 시작하는 키는 설명으로 본다. 파일은 고치지 않는다.
//
// 쓰는 칸:
//   roles          { "<역할>": true|false }   켜진 역할만 거르기 칩·역할별 처리 현황에 나온다(기본 다섯 모두 켜짐)
//   lineages       { "<계보>": "<역할>" }      herdr 세션 이름 <계보>-main-N → 역할(기본 impl·qa·scn→scenarios·infra·pm)
//   oldLineages    { "<옛 계보>": "<역할>" }    이름을 바꾼 계보. 세션 이름과 게시판 줄을 지금 역할로 읽는다
//   roleAliases    { "<옛 역할>": "<역할>" }    게시판 옛 줄의 역할 이름을 지금 이름으로 읽는다
//   legacyProjects { ids, commonKinds, ranges } project 칸이 없는 옛 줄을 프로젝트로 나누는 규칙

/** 옛 줄의 프로젝트 규칙(pane-collab 설정 legacyProjects와 같은 꼴). */
export type Legacy = { commonKinds?: string[]; ranges?: { through: string; project: string }[]; ids?: Record<string, string> }

export type CollabConfig = {
  /** 켜진 역할(기본 차례, 더한 역할은 뒤에). */
  roles: string[]
  /** 게시판 줄·세션 이름 속 이름 → 역할: 역할 이름, 계보, 옛 계보, 옛 역할 이름. */
  names: Record<string, string>
  /** herdr 세션 이름 `<계보>-main-N`의 계보 → 역할(옛 계보 포함). */
  lineages: Record<string, string>
  legacy: Legacy
  /** 설정 파일을 읽지 못한 까닭(없으면 빈칸이 아니라 undefined). */
  error?: string
}

export const CONFIG = '.loop/collab/config.json'
const DEFAULT_ROLES: Record<string, boolean> = { impl: true, qa: true, scenarios: true, infra: true, pm: true }
const DEFAULT_LINEAGES: Record<string, string> = { impl: 'impl', qa: 'qa', scn: 'scenarios', infra: 'infra', pm: 'pm' }

const RESERVED = new Set(['user', 'all'])
const ROLE_RE = /^[a-z][a-z0-9-]{0,31}$/
const LINEAGE_RE = /^[a-z][a-z0-9]{0,11}$/
const PROJECT_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/
const ITEM_ID = /^C-\d{6}-\d{2,}$/

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k)
const entries = (src: Record<string, unknown>, name: string): [string, unknown][] => {
  const sec = src[name]
  return isObj(sec) ? Object.entries(sec).filter(([k]) => !k.startsWith('_')) : []
}
const isProject = (v: unknown): v is string => typeof v === 'string' && (v === 'common' || PROJECT_NAME.test(v))

function legacyOf(src: unknown): Legacy {
  if (!isObj(src)) return {}
  const out: Legacy = {}
  if (isObj(src.ids)) {
    const ids: Record<string, string> = {}
    for (const [k, v] of Object.entries(src.ids)) if (ITEM_ID.test(k) && isProject(v)) ids[k] = v
    out.ids = ids
  }
  if (Array.isArray(src.commonKinds) && src.commonKinds.every(k => typeof k === 'string')) out.commonKinds = [...(src.commonKinds as string[])]
  if (Array.isArray(src.ranges)) {
    out.ranges = []
    for (const r of src.ranges) if (isObj(r) && typeof r.through === 'string' && ITEM_ID.test(r.through) && isProject(r.project)) out.ranges.push({ through: r.through, project: r.project })
  }
  return out
}

/** 설정 파일 내용(JSON.parse한 값, 없으면 undefined)을 기본값 위에 덧씌운다. */
export function collabConfig(raw?: unknown, error?: string): CollabConfig {
  const src = isObj(raw) ? raw : {}
  const on: Record<string, boolean> = { ...DEFAULT_ROLES }
  for (const [k, v] of entries(src, 'roles')) if (ROLE_RE.test(k) && !RESERVED.has(k) && typeof v === 'boolean') on[k] = v
  const isRole = (v: unknown): v is string => typeof v === 'string' && has(on, v)
  const lineages: Record<string, string> = { ...DEFAULT_LINEAGES }
  for (const [k, v] of entries(src, 'lineages')) if (LINEAGE_RE.test(k) && isRole(v)) lineages[k] = v
  for (const [k, v] of entries(src, 'oldLineages')) if (LINEAGE_RE.test(k) && isRole(v) && !has(lineages, k)) lineages[k] = v
  const names: Record<string, string> = {}
  for (const r of Object.keys(on)) names[r] = r
  for (const [k, v] of entries(src, 'roleAliases')) if (!has(on, k) && !RESERVED.has(k) && isRole(v)) names[k] = v
  for (const [k, r] of Object.entries(lineages)) if (!has(names, k)) names[k] = r
  return {
    roles: Object.keys(on).filter(r => on[r] === true),
    names,
    lineages,
    legacy: legacyOf(src.legacyProjects),
    ...(error !== undefined ? { error } : {}),
  }
}

/** 설정 파일 글을 읽는다. 깨졌으면 기본값과 까닭. */
export function parseConfig(text: string): CollabConfig {
  try {
    const raw: unknown = JSON.parse(text)
    if (!isObj(raw)) return collabConfig(undefined, 'not a JSON object')
    return collabConfig(raw)
  } catch (err) {
    return collabConfig(undefined, String((err as Error)?.message ?? err).slice(0, 80))
  }
}

export const DEFAULT_CONFIG: CollabConfig = collabConfig()
