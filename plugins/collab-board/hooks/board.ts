// 게시판 줄(board.jsonl)을 항목으로 접고, 화면 한 장에 필요한 값으로 바꾼다.
// 순수 함수만 있다: 파일·프로세스·시계는 register.tsx가 읽어서 넘긴다.
// 단계 이름은 줄에 적힌 상태 값만으로 기계적으로 정한다(요약·모델 호출 없음).
import type { BoardFilter } from '../types'
import { DEFAULT_CONFIG } from './config'
import type { CollabConfig, Legacy } from './config'

export type { Legacy }
/** 역할 이름. 어떤 역할이 있는지는 pane-collab 설정(config.ts)이 정한다. */
export type Role = string

/** 게시판 줄·세션 이름 → 지금 역할 이름(`<이름>-main-N`이면 계보로 읽는다). 모르는 이름은 그대로(user, all …). */
export function roleOf(raw: string, names: Record<string, string> = DEFAULT_CONFIG.names): string {
  const name = raw.trim().toLowerCase().replace(/-main-\d+$/, '')
  return names[name] ?? name
}
const roles = (raw: unknown, names: Record<string, string>): string[] =>
  String(raw ?? '')
    .split(',')
    .map(r => roleOf(r, names))
    .filter(r => r !== '')

export const KIND_KO: Record<string, string> = {
  'impl-request': '구현 요청',
  'infra-request': '인프라 요청',
  'retest-request': '재시험 요청',
  'run-request': '실행 요청',
  'run-result': '실행 결과',
  defect: '결함',
  decision: '결정',
  handover: '인계',
  'doc-change': '문서 변경',
  note: '알림',
  resource: '자원',
  worktree: 'worktree',
  ack: '확인',
}
export const KIND_SHORT: Record<string, string> = {
  'impl-request': '구현',
  'infra-request': '인프라',
  'retest-request': '재시험',
  'run-request': '실행',
  'run-result': '결과',
  defect: '결함',
  decision: '결정',
  handover: '인계',
  'doc-change': '문서',
  note: '알림',
  resource: '자원',
  worktree: 'wt',
  ack: '확인',
}
export const STATUS_KO: Record<string, string> = {
  open: '열림',
  doing: '진행',
  blocked: '막힘',
  done: '끝남',
  cancelled: '취소',
}
export const LIVE = ['open', 'doing', 'blocked']
export const isLive = (s: string) => LIVE.includes(s)

export type Step = { at: string; by: string; label: string; status?: string; note?: string; links?: string[] }
export type Item = {
  id: string
  at: string
  from: string[]
  to: string[]
  kind: string
  title: string
  status: string
  project: string
  updated: string
  /** 마지막으로 상태가 바뀐 때(add 포함). */
  statusAt: string
  lastNote?: string
  /** add와 update에 붙은 links를 모은 것(처음 나온 차례). */
  links: string[]
  steps: Step[]
}

const COMMON_KINDS = ['handover', 'resource', 'worktree']
function legacyProject(id: string, kind: string, legacy: Legacy): string {
  if (legacy.ids?.[id]) return legacy.ids[id]
  if ((legacy.commonKinds ?? COMMON_KINDS).includes(kind)) return 'common'
  for (const r of legacy.ranges ?? []) if (id <= r.through) return r.project
  return 'common'
}

const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x !== '') : [])

/** `C-261130-13` 꼴인지(대소문자 무시). */
export const isItemId = (s: string) => /^c-\d{6}-\d+$/i.test(s.trim())
export function findItem(folded: Folded, id: string): Item | undefined {
  const want = id.trim().toUpperCase()
  return folded.items.find(i => i.id.toUpperCase() === want)
}

export type Folded = { items: Item[]; lastAt: string; skipped: number }

/** 줄을 차례로 접는다(collab.mjs의 fold와 같은 규칙). 깨진 줄은 건너뛴다. 역할 별칭과 옛 줄 규칙은 설정에서. */
export function fold(text: string, config: CollabConfig = DEFAULT_CONFIG): Folded {
  const { names, legacy } = config
  const map = new Map<string, Item>()
  let lastAt = ''
  let skipped = 0
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue
    let e: Record<string, unknown>
    try {
      e = JSON.parse(line)
    } catch {
      skipped += 1
      continue
    }
    const id = String(e.id ?? '')
    const at = String(e.at ?? '')
    if (id === '' || at === '') {
      skipped += 1
      continue
    }
    if (at > lastAt) lastAt = at
    if (e.op === 'add') {
      if (map.has(id)) continue
      const from = roles(e.from, names)
      const kind = String(e.kind ?? '')
      const status = String(e.status ?? 'open')
      map.set(id, {
        id,
        at,
        from,
        to: roles(e.to, names),
        kind,
        title: String(e.title ?? ''),
        status,
        project: typeof e.project === 'string' && e.project !== '' ? e.project : legacyProject(id, kind, legacy),
        updated: at,
        statusAt: at,
        links: strs(e.links),
        steps: [{ at, by: from[0] ?? '?', label: '요청', status }],
      })
    } else if (e.op === 'update') {
      const item = map.get(id)
      if (item === undefined) continue
      const status = typeof e.status === 'string' && e.status !== '' ? e.status : undefined
      const note = typeof e.note === 'string' && e.note !== '' ? e.note : undefined
      if (status !== undefined) {
        if (status !== item.status) item.statusAt = at
        item.status = status
      }
      if (typeof e.project === 'string' && e.project !== '') item.project = e.project
      if (note !== undefined) item.lastNote = note
      const links = strs(e.links)
      for (const l of links) if (!item.links.includes(l)) item.links.push(l)
      item.updated = at
      item.steps.push({
        at,
        by: roles(e.by, names)[0] ?? '?',
        label: status !== undefined ? STATUS_KO[status] ?? status : '메모',
        ...(status !== undefined ? { status } : {}),
        ...(note !== undefined ? { note } : {}),
        ...(links.length > 0 ? { links } : {}),
      })
    } else {
      skipped += 1
    }
  }
  return { items: [...map.values()], lastAt, skipped }
}

/** 제목 앞의 `[구현 요청]` 같은 꼬리표는 종류 칸과 겹치니 뗀다. */
export const cleanTitle = (t: string) => t.replace(/^\s*(\[[^\]]*\]\s*)+/, '').trim()

// ---- 시각: 게시판은 `2026-12-01T10:19:01+09:00`처럼 쓴다. 날짜·시각은 글자 그대로 읽는다.

/** 지금(ms)을 게시판 시간대의 날짜 `YYYY-MM-DD`로. 시간대는 게시판 마지막 줄의 것. */
export function dayOf(nowMs: number, sampleAt: string): string {
  const m = /([+-])(\d\d):(\d\d)$/.exec(sampleAt)
  const offset = m === null ? 0 : (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) * 60_000
  return new Date(nowMs + offset).toISOString().slice(0, 10)
}
export function prevDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`)
  return new Date(d.getTime() - 86_400_000).toISOString().slice(0, 10)
}
const md = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`
export const hm = (at: string) => at.slice(11, 16)
/** 오늘이면 `10:13`, 어제면 `어제 10:13`, 그 밖은 `11/29 10:13`. */
export function when(at: string, today: string): string {
  const day = at.slice(0, 10)
  if (day === today) return hm(at)
  if (day === prevDay(today)) return `어제 ${hm(at)}`
  return `${md(day)} ${hm(at)}`
}
/** 상세 화면 시각: `11/30 15:31`. */
export const mdhm = (at: string) => `${md(at.slice(0, 10))} ${hm(at)}`
export function dayLabel(day: string, today: string): string {
  if (day === today) return `오늘 ${md(day)}`
  if (day === prevDay(today)) return `어제 ${md(day)}`
  return md(day)
}

// ---- herdr

export type AgentState = 'working' | 'idle' | 'blocked' | 'done' | 'none'
/** `herdr agent list` 출력에서 켜진 역할마다 살아 있는 메인(`<계보>-main-N`, N 가장 큰 것)의 상태. */
export function agentStates(json: string, config: CollabConfig = DEFAULT_CONFIG): Record<Role, AgentState> | undefined {
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    return undefined
  }
  const agents = (data as { result?: { agents?: unknown } })?.result?.agents
  if (!Array.isArray(agents)) return undefined
  const best: Record<string, { n: number; state: AgentState }> = {}
  for (const a of agents as { name?: unknown; agent_status?: unknown }[]) {
    const m = /^([a-z][a-z0-9-]*)-main-(\d+)$/.exec(String(a?.name ?? ''))
    if (m === null) continue
    const prefix = m[1] ?? ''
    const role = config.lineages[prefix] ?? config.names[prefix] ?? prefix
    const n = Number(m[2] ?? 0)
    const s = String(a.agent_status ?? '')
    const state: AgentState = s === 'working' || s === 'idle' || s === 'blocked' || s === 'done' ? s : 'idle'
    if (best[role] === undefined || n > best[role].n) best[role] = { n, state }
  }
  const out = {} as Record<Role, AgentState>
  for (const r of config.roles) out[r] = best[r]?.state ?? 'none'
  return out
}

// ---- 화면 한 장

export type Projects = { target?: string; projects?: Record<string, { title?: string }> }

export type RoleRow = { role: Role; agent: AgentState; doneToday: number; doing: number; open: number; blocked: number }
export type Model = {
  title: string
  lastAt: string
  today: string
  doing: number
  open: number
  blocked: number
  doneToday: number
  forUser: number
  active: Item[]
  recent: Item[]
  list: Item[]
  total: number
  roles: RoleRow[]
}

/** 상태가 끝남(done)으로 바뀐 시각이 오늘인지. */
const doneToday = (i: Item, today: string) => i.status === 'done' && i.statusAt.slice(0, 10) === today

export function matches(i: Item, filter: BoardFilter): boolean {
  switch (filter) {
    case 'all':
      return true
    case 'open':
      return i.status === 'open' || i.status === 'blocked'
    case 'doing':
      return i.status === 'doing'
    case 'done':
      return i.status === 'done' || i.status === 'cancelled'
    default:
      return i.to.includes(filter) || i.from.includes(filter)
  }
}

export function buildModel(
  folded: Folded,
  projects: Projects | undefined,
  agents: Record<Role, AgentState> | undefined,
  nowMs: number,
  filter: BoardFilter,
  roleNames: readonly Role[] = DEFAULT_CONFIG.roles,
): Model {
  const target = projects?.target
  const title = (target !== undefined ? projects?.projects?.[target]?.title ?? target : undefined) ?? '게시판'
  const today = dayOf(nowMs, folded.lastAt)
  const scope = target === undefined ? folded.items : folded.items.filter(i => i.project === target)
  const byRecent = [...scope].sort((a, b) => (a.updated < b.updated ? 1 : a.updated > b.updated ? -1 : a.id < b.id ? 1 : -1))
  const live = byRecent.filter(i => isLive(i.status))
  const roleRows: RoleRow[] = roleNames.map(role => {
    const mine = scope.filter(i => i.to.includes(role))
    return {
      role,
      agent: agents?.[role] ?? 'none',
      doneToday: mine.filter(i => doneToday(i, today)).length,
      doing: mine.filter(i => i.status === 'doing').length,
      open: mine.filter(i => i.status === 'open').length,
      blocked: mine.filter(i => i.status === 'blocked').length,
    }
  })
  const list = byRecent.filter(i => matches(i, filter))
  return {
    title,
    lastAt: folded.lastAt,
    today,
    doing: live.filter(i => i.status === 'doing').length,
    open: live.filter(i => i.status === 'open').length,
    blocked: live.filter(i => i.status === 'blocked').length,
    doneToday: scope.filter(i => doneToday(i, today)).length,
    forUser: live.filter(i => i.to.includes('user')).length,
    active: live,
    recent: byRecent.filter(i => i.status === 'done' || i.status === 'cancelled').slice(0, 5),
    list,
    total: scope.length,
    roles: roleRows,
  }
}

// ---- 터미널 칸 너비(한글·이모지 2칸)

export function cellWidth(s: string): number {
  let w = 0
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0
    if (c === 0x200d || (c >= 0xfe00 && c <= 0xfe0f)) continue
    w += c >= 0x1100 && (c <= 0x115f || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xfe30 && c <= 0xfe4f) || (c >= 0xff00 && c <= 0xff60) || (c >= 0xffe0 && c <= 0xffe6) || c >= 0x1f300) ? 2 : 1
  }
  return w
}

/** 칸 너비 `width` 안에서 낱말 사이로 줄을 나눈다. `max`줄을 넘으면 마지막 줄 끝을 `…`로. */
export function wrapCells(text: string, width: number, max: number): string[] {
  const lines: string[] = []
  let cur = ''
  let curW = 0
  const words = text.split(/(\s+)/)
  const push = () => {
    lines.push(cur.trimEnd())
    cur = ''
    curW = 0
  }
  for (const word of words) {
    const w = cellWidth(word)
    if (curW + w <= width) {
      cur += word
      curW += w
      continue
    }
    if (/^\s+$/.test(word)) {
      push()
      continue
    }
    if (curW > 0 && w <= width) push()
    for (const ch of word) {
      const cw = cellWidth(ch)
      if (curW + cw > width) push()
      cur += ch
      curW += cw
    }
  }
  if (cur.trim() !== '') push()
  if (lines.length <= max) return lines
  const kept = lines.slice(0, max)
  kept[max - 1] = cutCells(`${kept[max - 1]} ${lines.slice(max).join(' ')}`, width)
  return kept
}

/** 칸 너비 `width`에 맞게 자르고 넘치면 `…`. */
export function cutCells(text: string, width: number): string {
  if (cellWidth(text) <= width) return text
  let out = ''
  let w = 0
  for (const ch of text) {
    const cw = cellWidth(ch)
    if (w + cw > width - 1) break
    out += ch
    w += cw
  }
  return `${out}…`
}

/** 단계 점들: 칸 수에 맞게 앞쪽을 접는다. 처음(요청)은 늘 남기고 접힌 수를 돌려준다. */
export function foldSteps(steps: Step[], room: number): { shown: Step[]; hidden: number } {
  // room: 점 칸 수(끝 점 제외)
  const first = steps[0]
  if (steps.length <= room || first === undefined) return { shown: steps, hidden: 0 }
  if (room < 3) return { shown: steps.slice(-1), hidden: steps.length - 1 }
  const keep = room - 2
  return { shown: [first, ...steps.slice(steps.length - keep)], hidden: steps.length - 1 - keep }
}
