// 게시판 탭 한 장: 머리 줄, 요약, 진행 중·열린 일 카드(단계 점), 최근 끝난 일,
// 게시판 전체 목록(거르기·접기·자체 스크롤), 역할별 처리 현황 막대.
// 줄 수는 칸 높이(bodyRows)에 맞춰 미리 세어, 전체 목록이 남는 줄을 쓴다.
import type { BoxProps, ButtonProps, ElementConstructor, RenderElement, TextProps } from 'claude-code'

import type { BoardFilter } from '../types'
import { KIND_KO, KIND_SHORT, STATUS_KO, cellWidth, cleanTitle, cutCells, dayLabel, foldSteps, hm, mdhm, when, wrapCells } from './board'
import type { AgentState, Item, Model, RoleRow, Step } from './board'

export type Els = {
  Box: ElementConstructor<BoxProps>
  Text: ElementConstructor<TextProps>
  Button: ElementConstructor<ButtonProps>
}
export type Act = {
  setFilter: (f: BoardFilter) => void
  toggleList: () => void
  scrollList: (by: number) => void
  /** 항목 상세 화면 열기. */
  open: (id: string) => void
  /** 상세 화면에서 목록으로. */
  back: () => void
  scrollDetail: (by: number) => void
}
export type Frame = {
  cols: number
  rows: number
  filter: BoardFilter
  isListOpen: boolean
  listOffset: number
}
/** 그린 뒤 register가 쓰는 값: 어느 화면인지, 넘기는 창의 줄 수와 최대 첫 줄, 칸에 다 들어갔는지. */
export type Drawn = { mode?: 'list' | 'detail'; listRows: number; maxOffset: number; fits: boolean }

/** 공백으로 칸 너비 `w`까지 채운다. */
const pad = (t: string, w: number) => t + ' '.repeat(Math.max(0, w - cellWidth(t)))

export const STATUS_COLOR: Record<string, string> = {
  open: 'warning',
  doing: 'suggestion',
  blocked: 'error',
  done: 'success',
  cancelled: 'subtle',
}
const STATUS_WORD: Record<string, string> = { open: '열림', doing: '진행 중', blocked: '막힘', done: '끝남', cancelled: '취소' }
export type Filter = { id: BoardFilter; label: string; hotkey?: string }
export const FILTERS: Filter[] = [
  { id: 'all', label: '전체', hotkey: '1' },
  { id: 'open', label: '열림', hotkey: '2' },
  { id: 'doing', label: '진행', hotkey: '3' },
  { id: 'done', label: '끝남', hotkey: '4' },
]
/** 역할 이름표의 칸 너비 상한. 더 긴 역할 이름은 줄여 보인다. */
const ROLE_MAX_W = 10
/** 거르기 칩: 상태 넷 + 켜진 역할(단축키는 한 자리 숫자 5–9까지만). */
export function filtersFor(roles: readonly string[]): Filter[] {
  return [...FILTERS, ...roles.map((r, n) => ({ id: r, label: cutCells(r, ROLE_MAX_W), ...(5 + n <= 9 ? { hotkey: String(5 + n) } : {}) }))]
}

const STEP_W = 10
const CONN_W = 2
const FOLD_W = 5
const END_W = 4
const LIST_MIN = 6
const RECENT_MAX = 5

const roles = (rs: string[]) => rs.join(',')
const md = (at: string) => `${Number(at.slice(5, 7))}/${Number(at.slice(8, 10))}`

function cardHeight(i: Item, inner: number): number {
  return 2 + 1 + wrapCells(cleanTitle(i.title), inner, 2).length + 3
}

function stepColumn(els: Els, s: Step, today: string, isLast: boolean, liveColor: string, key: string): RenderElement {
  const { Box, Text } = els
  return (
    <Box key={key} width={STEP_W} flexDirection="column" alignItems="center" flexShrink={0}>
      <Text color={isLast ? liveColor : 'success'} bold={isLast} wrap="truncate-end">
        {isLast ? '◉' : '●'} {s.label}
      </Text>
      <Text dimColor={!isLast} wrap="truncate-end">
        {s.by}
      </Text>
      <Text dimColor wrap="truncate-end">
        {when(s.at, today)}
      </Text>
    </Box>
  )
}
/** 카드 안 폭 `inner`에 들어가는 단계 칸 수(접기 칸 포함, foldSteps의 room). */
export function stepRoom(count: number, inner: number): number {
  if (count * (STEP_W + CONN_W) + END_W <= inner) return count
  let k = 1
  while ((k + 1) * STEP_W + (k + 2) * CONN_W + FOLD_W + END_W <= inner) k += 1
  return k + 1
}
function plainColumn(els: Els, top: string, key: string, width: number): RenderElement {
  const { Box, Text } = els
  return (
    <Box key={key} width={width} flexDirection="column" alignItems="center" flexShrink={0}>
      <Text dimColor>{top}</Text>
      <Text> </Text>
      <Text> </Text>
    </Box>
  )
}
function connector(els: Els, key: string): RenderElement {
  const { Box, Text } = els
  return (
    <Box key={key} width={CONN_W} flexDirection="column" flexShrink={0}>
      <Text dimColor>──</Text>
    </Box>
  )
}

function card(els: Els, i: Item, inner: number, today: string, act: Act): RenderElement {
  const { Box, Button, Text } = els
  const color = STATUS_COLOR[i.status] ?? 'text'
  const { shown, hidden } = foldSteps(i.steps, stepRoom(i.steps.length, inner))
  const cols: RenderElement[] = []
  shown.forEach((s, n) => {
    if (n > 0) cols.push(connector(els, `c${n}`))
    if (hidden > 0 && (shown.length === 1 ? n === 0 : n === 1)) {
      cols.push(plainColumn(els, `…+${hidden}`, 'fold', FOLD_W))
      cols.push(connector(els, 'cf'))
    }
    cols.push(stepColumn(els, s, today, n === shown.length - 1, color, `s${n}`))
  })
  cols.push(connector(els, 'ce'))
  cols.push(plainColumn(els, '◌ 끝', 'end', END_W))
  return (
    <Box key={`card:${i.id}`} flexDirection="column" borderStyle="round" borderColor={color} paddingX={1}>
      <Box flexDirection="row" justifyContent="space-between">
        <Button key={`open:card:${i.id}`} plain onPress={() => act.open(i.id)}>
          <Text bold>{cutCells(`${roles(i.from)} → ${roles(i.to)}`, Math.max(8, inner - 12))}</Text>
          <Text dimColor>{cutCells(` · ${KIND_KO[i.kind] ?? i.kind}`, Math.max(0, inner - 12 - cellWidth(`${roles(i.from)} → ${roles(i.to)}`)))}</Text>
        </Button>
        <Text color={color} bold>
          {STATUS_WORD[i.status] ?? i.status}
        </Text>
      </Box>
      {wrapCells(cleanTitle(i.title), inner, 2).map((line, n) => (
        <Button key={`open:card:${i.id}:t${n}`} plain onPress={() => act.open(i.id)}>
          {line}
        </Button>
      ))}
      <Box flexDirection="row">{cols}</Box>
    </Box>
  )
}

function summary(els: Els, m: Model): RenderElement {
  const { Box, Text } = els
  const parts: RenderElement[] = []
  const sep = () => <Text dimColor> · </Text>
  if (m.forUser > 0) {
    parts.push(
      <Text color="warning" bold>
        👤 사용자 앞 {m.forUser}
      </Text>,
    )
    parts.push(sep())
  }
  parts.push(<Text color="suggestion">진행 {m.doing}</Text>)
  parts.push(sep())
  parts.push(<Text color="warning">열림 {m.open}</Text>)
  if (m.blocked > 0) {
    parts.push(sep())
    parts.push(<Text color="error">막힘 {m.blocked}</Text>)
  }
  parts.push(sep())
  parts.push(<Text color="success">오늘 끝남 {m.doneToday}</Text>)
  return (
    <Box flexDirection="row" backgroundColor={m.forUser > 0 ? 'bg-warning' : undefined}>
      <Text wrap="truncate-end">{parts}</Text>
    </Box>
  )
}

function recentRow(els: Els, i: Item, today: string, cols: number, act: Act): RenderElement {
  const { Button, Text } = els
  const right = ` ${roles(i.to)} · ${when(i.updated, today)}`
  const room = Math.max(4, cols - cellWidth(right) - 2)
  const title = cleanTitle(i.title)
  const head = cutCells(title, room)
  const tail = head === title && i.lastNote !== undefined ? cutCells(` — ${i.lastNote}`, room - cellWidth(head)) : ''
  return (
    <Button key={`open:done:${i.id}`} plain onPress={() => act.open(i.id)}>
      <Text color={i.status === 'done' ? 'success' : 'subtle'}>{i.status === 'done' ? '✓ ' : '✗ '}</Text>
      <Text>{head}</Text>
      <Text dimColor>{pad(tail, room - cellWidth(head))}</Text>
      <Text dimColor>{right}</Text>
    </Button>
  )
}

type ListRow = { kind: 'day'; label: string } | { kind: 'item'; item: Item }

/** 전체 목록 머리: 거르기 이름과 건수. 위치 표시(`a–b / N`)와 헷갈리지 않게 빗금은 쓰지 않는다. */
export function listHead(filter: BoardFilter, count: number, total: number, cols: number): string {
  const name = FILTERS.find(x => x.id === filter)?.label ?? cutCells(filter, ROLE_MAX_W)
  if (filter === 'all') return cols >= 60 ? `게시판 전체 목록 · ${count}건` : `전체 ${count}건`
  // 오른쪽 위치 표시(약 19칸)와 한 줄에 들어가는 폭만큼만 길게
  if (cols >= 72) return `게시판 전체 목록 · ${name} ${count}건 (전체 ${total})`
  if (cols >= 60) return `전체 목록 · ${name} ${count}건`
  return `${name} ${count}건`
}

/**
 * 전체 목록 창의 위치를 항목 기준으로: 창에 든 항목의 첫·끝 번호 / 항목 수(날짜 구분 줄은 세지 않음).
 * 창에 항목이 없으면(날짜 줄만) 그 위까지 지나간 항목 수만 `k / N`으로.
 */
export function listPosition(rows: readonly { kind: string }[], offset: number, room: number): string {
  const total = rows.filter(r => r.kind === 'item').length
  if (total === 0) return `0 / 0`
  let before = 0
  for (let n = 0; n < Math.min(offset, rows.length); n++) if (rows[n]?.kind === 'item') before += 1
  const inWindow = rows.slice(offset, offset + room).filter(r => r.kind === 'item').length
  if (inWindow === 0) return `${before} / ${total}`
  return `${before + 1}–${before + inWindow} / ${total}`
}
function listRows(items: Item[], today: string): ListRow[] {
  const out: ListRow[] = []
  let day = ''
  for (const i of items) {
    const d = i.updated.slice(0, 10)
    if (d !== day) {
      day = d
      out.push({ kind: 'day', label: dayLabel(d, today) })
    }
    out.push({ kind: 'item', item: i })
  }
  return out
}
function listLine(els: Els, r: ListRow, cols: number, n: number, act: Act): RenderElement {
  const { Button, Text } = els
  if (r.kind === 'day') {
    const rule = '─'.repeat(Math.max(0, cols - cellWidth(r.label) - 1))
    return (
      <Text key={`day:${n}`} dimColor wrap="truncate-end">
        {r.label} {rule}
      </Text>
    )
  }
  const i = r.item
  const pair = pad(cutCells(`${roles(i.from)}→${roles(i.to)}`, 12), 13)
  const kind = pad(cutCells(KIND_SHORT[i.kind] ?? i.kind, 6), 7)
  return (
    <Button key={`open:list:${i.id}`} plain onPress={() => act.open(i.id)}>
      <Text dimColor>{hm(i.updated)} </Text>
      <Text color={STATUS_COLOR[i.status] ?? 'text'}>● </Text>
      <Text>{pair}</Text>
      <Text color="claude">{kind}</Text>
      <Text>{cutCells(cleanTitle(i.title), Math.max(4, cols - 28))}</Text>
    </Button>
  )
}

const AGENT_GLYPH: Record<AgentState, { glyph: string; color?: string }> = {
  working: { glyph: '●', color: 'suggestion' },
  blocked: { glyph: '▲', color: 'warning' },
  idle: { glyph: '○' },
  done: { glyph: '○' },
  none: { glyph: '·' },
}
function suffixText(r: RoleRow): { text: string; parts: { t: string; color?: string }[] } {
  const parts: { t: string; color?: string }[] = []
  if (r.doing > 0) parts.push({ t: `진행 ${r.doing}`, color: 'suggestion' })
  if (r.open > 0) parts.push({ t: `열림 ${r.open}`, color: 'warning' })
  if (r.blocked > 0) parts.push({ t: `막힘 ${r.blocked}`, color: 'error' })
  if (parts.length === 0) parts.push({ t: '없음' })
  parts.push({ t: `끝 ${r.doneToday}`, color: r.doneToday > 0 ? 'success' : undefined })
  return { text: parts.map(p => p.t).join(' · '), parts }
}
/** 막대를 칸 `width`에 나눈다: 0이 아닌 칸은 적어도 한 칸. */
export function barCells(counts: number[], width: number): number[] {
  const total = counts.reduce((a, b) => a + b, 0)
  if (total === 0 || width <= 0) return counts.map(() => 0)
  const raw = counts.map(c => (c / total) * width)
  const cells = raw.map((x, n) => ((counts[n] ?? 0) > 0 ? Math.max(1, Math.floor(x)) : 0))
  let left = width - cells.reduce((a, b) => a + b, 0)
  const order = raw
    .map((x, n) => ({ n, frac: x - Math.floor(x) }))
    .filter(o => (counts[o.n] ?? 0) > 0)
    .sort((a, b) => b.frac - a.frac)
  for (let k = 0; left > 0 && order.length > 0; k++, left--) {
    const o = order[k % order.length]
    if (o !== undefined) cells[o.n] = (cells[o.n] ?? 0) + 1
  }
  while (left < 0) {
    const big = cells.indexOf(Math.max(...cells))
    cells[big] = (cells[big] ?? 0) - 1
    left += 1
  }
  return cells
}
/** 역할별 처리 현황의 이름 칸 너비: 가장 긴 역할 이름(6칸 이상, ROLE_MAX_W 이하). */
export const roleWidth = (roles: readonly RoleRow[]) => Math.min(ROLE_MAX_W, Math.max(6, ...roles.map(r => cellWidth(r.role) + 1)))
function roleLine(els: Els, r: RoleRow, cols: number, suffixW: number, roleW: number): RenderElement {
  const { Box, Text } = els
  const g = AGENT_GLYPH[r.agent]
  const barW = Math.max(4, cols - 2 - roleW - 1 - suffixW - 1)
  const counts = [r.doneToday, r.doing, r.open, r.blocked]
  const colors = ['success', 'suggestion', 'warning', 'error']
  const cells = barCells(counts, barW)
  const { parts } = suffixText(r)
  return (
    <Box key={`role:${r.role}`} flexDirection="row">
      <Text color={g.color} dimColor={g.color === undefined}>
        {g.glyph}{' '}
      </Text>
      <Box width={roleW} flexShrink={0}>
        <Text bold>{cutCells(r.role, roleW - 1)}</Text>
      </Box>
      <Text>
        {cells.every(c => c === 0) ? <Text dimColor>{'░'.repeat(barW)}</Text> : cells.map((c, n) => (c > 0 ? <Text color={colors[n]}>{'█'.repeat(c)}</Text> : null))}
      </Text>
      <Text> </Text>
      <Text wrap="truncate-end">
        {parts.map((p, n) => (
          <Text>
            {n > 0 ? <Text dimColor> · </Text> : null}
            <Text color={p.color} dimColor={p.color === undefined}>
              {p.t}
            </Text>
          </Text>
        ))}
      </Text>
    </Box>
  )
}

/** 거르기 칩이 차지할 줄 수. 엔진은 plain 단추를 `N: 이름`으로 그리고(고른 칩은 `N: [이름]`), 단축키가 없는 칩은 이름만 그린다. 칩 사이는 한 칸. */
export function chipRowsFor(cols: number, filter: BoardFilter, filters: readonly Filter[] = FILTERS): number {
  let rows = 1
  let w = 0
  for (const f of filters) {
    const cw = cellWidth(f.hotkey === undefined ? f.label : `${f.hotkey}: ${f.label}`) + (f.id === filter ? 2 : 0)
    if (w > 0 && w + 1 + cw > cols) {
      rows += 1
      w = 0
    }
    w += (w > 0 ? 1 : 0) + cw
  }
  return rows
}
function chips(els: Els, filter: BoardFilter, act: Act, filters: readonly Filter[]): { el: RenderElement } {
  const { Box, Button, Text } = els
  return {
    el: (
      <Box flexDirection="row" flexWrap="wrap" columnGap={1}>
        {filters.map(f => (
          <Button key={`filter:${f.id}`} hotkey={f.hotkey} plain onPress={() => act.setFilter(f.id)}>
            {f.id === filter ? (
              <Text bold color="suggestion">
                [{f.label}]
              </Text>
            ) : (
              <Text dimColor>{f.label}</Text>
            )}
          </Button>
        ))}
      </Box>
    ),
  }
}

export function renderPane(els: Els, m: Model, f: Frame, act: Act, out: Drawn): RenderElement {
  const { Box, Button, Text } = els
  const cols = Math.max(30, f.cols)
  const inner = cols - 4
  const blank = () => <Text> </Text>

  // 줄 셈: 머리 1, 요약 1, 카드 머리 1, 끝난 일 머리 1 + n, 목록 머리 2(+거르기 줄 넘침), 역할 머리 1 + 4
  const recent = m.recent.slice(0, RECENT_MAX)
  const filters = filtersFor(m.roles.map(r => r.role))
  const chipRow = chips(els, f.filter, act, filters)
  const chipRows = chipRowsFor(cols, f.filter, filters)
  // 머리·요약·카드 머리(3) + 끝난 일(1+n) + 목록 머리(1, 펼치면 + 거르기, 접으면 + 빈 줄 1) + 역할(1+4)
  const fixed = 3 + 1 + recent.length + 1 + (f.isListOpen ? chipRows : 1) + 1 + m.roles.length
  const listWant = f.isListOpen ? LIST_MIN : 0
  let budget = f.rows - fixed - listWant
  const cards: RenderElement[] = []
  let cardRows = 0
  let hiddenCards = 0
  for (const i of m.active) {
    const h = cardHeight(i, inner)
    // 카드는 하나는 늘 그리고, 나머지는 자리가 있을 때만(숨긴 수는 한 줄로, 목록에서 보임)
    if (cards.length === 0 || h + (hiddenCards > 0 ? 0 : 1) <= budget) {
      cards.push(card(els, i, inner, m.today, act))
      budget -= h
      cardRows += h
    } else hiddenCards += 1
  }
  if (hiddenCards > 0) {
    budget -= 1
    cardRows += 1
  }

  const rows = f.isListOpen ? listRows(m.list, m.today) : []
  const listRoom = f.isListOpen ? Math.max(LIST_MIN, Math.min(rows.length, listWant + budget)) : 0
  const maxOffset = Math.max(0, rows.length - listRoom)
  const offset = Math.min(Math.max(0, f.listOffset), maxOffset)
  const window = rows.slice(offset, offset + listRoom)
  out.mode = 'list'
  out.listRows = listRoom
  out.maxOffset = maxOffset
  out.fits = fixed + cardRows + (f.isListOpen ? Math.max(1, window.length) : 0) <= f.rows

  const suffixW = Math.max(0, ...m.roles.map(r => cellWidth(suffixText(r).text)))
  const roleW = roleWidth(m.roles)
  const lastAt = m.lastAt === '' ? '' : `${md(m.lastAt)} ${hm(m.lastAt)} 갱신`

  return (
    <Box flexDirection="column" width={cols}>
      <Box flexDirection="row" justifyContent="space-between">
        <Text bold wrap="truncate-end">
          {m.title}
        </Text>
        <Text dimColor>{lastAt}</Text>
      </Box>
      {summary(els, m)}
      <Text dimColor>진행 중·열린 일{m.active.length === 0 ? ' — 없음' : ''}</Text>
      {cards}
      {hiddenCards > 0 ? <Text dimColor>  … 외 {hiddenCards}건은 아래 목록에</Text> : null}
      <Text dimColor>✓ 최근 끝난 일{recent.length === 0 ? ' — 없음' : ''}</Text>
      {recent.map(i => recentRow(els, i, m.today, cols, act))}
      <Box flexDirection="row" justifyContent="space-between">
        <Box flexShrink={1}>
          <Button key="list:toggle" hotkey="l" plain onPress={act.toggleList}>
            <Text dimColor>
              {f.isListOpen ? '▾' : '▸'}{' '}
              {listHead(f.filter, m.list.length, m.total, cols)}
            </Text>
          </Button>
        </Box>
        {f.isListOpen && maxOffset > 0 ? (
          <Box flexDirection="row" columnGap={1} flexShrink={0}>
            <Text dimColor>
              {listPosition(rows, offset, listRoom)}
            </Text>
            <Button key="list:up" hotkey="k" plain onPress={() => act.scrollList(-Math.max(1, listRoom - 2))}>
              <Text dimColor={offset === 0}>▲</Text>
            </Button>
            <Button key="list:down" hotkey="j" plain onPress={() => act.scrollList(Math.max(1, listRoom - 2))}>
              <Text dimColor={offset >= maxOffset}>▼</Text>
            </Button>
          </Box>
        ) : cols >= 60 ? (
          <Text dimColor>최근 활동 순</Text>
        ) : null}
      </Box>
      {f.isListOpen ? chipRow.el : null}
      {f.isListOpen ? (window.length === 0 ? <Text dimColor>  (해당 항목 없음)</Text> : window.map((r, n) => listLine(els, r, cols, n + offset, act))) : null}
      {f.isListOpen ? null : blank()}
      <Box flexDirection="row" justifyContent="space-between">
        <Text dimColor>역할별 처리 현황</Text>
        <Text dimColor>받은 일 · 오늘 끝남</Text>
      </Box>
      {m.roles.map(r => roleLine(els, r, cols, suffixW, roleW))}
    </Box>
  )
}

export function renderMissing(els: Els, why: string): RenderElement {
  const { Text } = els
  return <Text dimColor>게시판 없음 — {why}</Text>
}

// ---- 상세 화면: 한 항목의 제목 전체, 메모 전부(시간 순), 링크. 줄은 미리 칸 폭으로 나눠 잘림이 없다.

type Part = { t: string; color?: string; dim?: boolean; bold?: boolean }
type Line = Part[]

/** 상세 화면의 줄들(맨 위 막대 제외). 줄 하나 = 화면 한 줄. */
export function detailLines(i: Item, cols: number): Line[] {
  const out: Line[] = []
  const wrap = (text: string, indent: number, style: Omit<Part, 't'> = {}) => {
    for (const para of text.split('\n')) {
      for (const line of wrapCells(para, Math.max(8, cols - indent), Number.MAX_SAFE_INTEGER)) out.push([{ t: ' '.repeat(indent) + line, ...style }])
    }
  }
  const color = STATUS_COLOR[i.status] ?? 'text'
  out.push([{ t: i.id, bold: true }, { t: '  ' }, { t: STATUS_WORD[i.status] ?? i.status, color, bold: true }])
  wrap(`${roles(i.from)} → ${roles(i.to)} · ${KIND_KO[i.kind] ?? i.kind}`, 0)
  wrap(`만든 시각 ${mdhm(i.at)} · 마지막 ${mdhm(i.updated)}`, 0, { dim: true })
  out.push([{ t: '' }])
  out.push([{ t: '제목', dim: true }])
  wrap(i.title, 0)
  out.push([{ t: '' }])
  const notes = i.steps.length - 1
  out.push([{ t: `기록 ${i.steps.length}줄 (요청 1 · 갱신 ${notes})`, dim: true }])
  for (const s of i.steps) {
    const head: Line = [{ t: mdhm(s.at), dim: true }, { t: ' ' }, { t: s.by, bold: true }, { t: ' ' }]
    if (s.label === '요청') head.push({ t: `요청${s.status !== undefined ? ` · ${STATUS_KO[s.status] ?? s.status}` : ''}`, color: 'success' })
    else if (s.status !== undefined) head.push({ t: `→ ${STATUS_KO[s.status] ?? s.status}`, color: STATUS_COLOR[s.status] ?? 'text', bold: true })
    else head.push({ t: '메모', dim: true })
    out.push(head)
    if (s.note !== undefined) wrap(s.note, 2)
    for (const l of s.links ?? []) wrap(`↳ ${l}`, 2, { dim: true })
  }
  if (i.links.length > 0) {
    out.push([{ t: '' }])
    out.push([{ t: `링크 ${i.links.length}`, dim: true }])
    for (const l of i.links) wrap(`- ${l}`, 0)
  }
  return out
}

export function renderDetail(els: Els, item: Item | undefined, id: string, f: Frame, offset: number, act: Act, out: Drawn): RenderElement {
  const { Box, Button, Text } = els
  const cols = Math.max(30, f.cols)
  const lines: Line[] = item === undefined ? [[{ t: `${id} 항목이 게시판에 없어요.`, color: 'warning' }]] : detailLines(item, cols)
  const room = Math.max(3, f.rows - 1)
  const maxOffset = Math.max(0, lines.length - room)
  const at = Math.min(Math.max(0, offset), maxOffset)
  out.mode = 'detail'
  out.listRows = room
  out.maxOffset = maxOffset
  out.fits = true
  return (
    <Box flexDirection="column" width={cols}>
      <Box flexDirection="row" justifyContent="space-between">
        <Button key="detail:back" hotkey="h" plain onPress={act.back}>
          <Text color="suggestion">← 목록</Text>
        </Button>
        {maxOffset > 0 ? (
          <Box flexDirection="row" columnGap={1} flexShrink={0}>
            <Text dimColor>
              {at + 1}–{Math.min(lines.length, at + room)} / {lines.length}줄
            </Text>
            <Button key="detail:up" hotkey="k" plain onPress={() => act.scrollDetail(-Math.max(1, room - 2))}>
              <Text dimColor={at === 0}>▲</Text>
            </Button>
            <Button key="detail:down" hotkey="j" plain onPress={() => act.scrollDetail(Math.max(1, room - 2))}>
              <Text dimColor={at >= maxOffset}>▼</Text>
            </Button>
          </Box>
        ) : null}
      </Box>
      {lines.slice(at, at + room).map(line => (
        <Text wrap="truncate-end">
          {line.map(p => (
            <Text color={p.color} dimColor={p.dim === true} bold={p.bold === true}>
              {p.t === '' ? ' ' : p.t}
            </Text>
          ))}
        </Text>
      ))}
    </Box>
  )
}
