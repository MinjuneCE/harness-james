// 시험이 함께 쓰는 것: 플러그인 아래의 세계(파일·herdr·칸·시계)를 메모리로 흉내 내고,
// 그린 나무를 터미널 글자처럼 펼쳐 읽는다.
import { mock } from 'claude-code/testing'
import type { On, RenderElement } from 'claude-code'

import { CONFIG_TEXT, HERDR_TEXT, PROJECTS_TEXT } from './fixtures'

export const ROOT = '/w/proj'
export const BOARD = `${ROOT}/.loop/collab/board.jsonl`
export const PROJECTS = `${ROOT}/.loop/collab/projects.json`
export const CONFIG = `${ROOT}/.loop/collab/config.json`
/** 2026-12-01 10:20 KST */
export const NOW = Date.parse('2026-12-01T10:20:00+09:00')

export const PANE = (cols = 80, rows = 70) =>
  ({
    plugin: 'collab-board',
    component: 'Pane',
    requestId: 'collab-board',
    props: {
      title: '게시판',
      isFocused: false,
      bodyColumns: cols,
      placement: 'dock',
      scroll: { offset: 0, bodyRows: rows },
      view: {},
    },
  }) as const

export type World = {
  files: Map<string, { text: string; mtimeMs: number }>
  herdr: { stdout: string; exitCode: number; isBroken?: boolean }
  calls: { read: string[]; stat: number; herdr: number; open: number; register: string[] }
  paneShown: boolean
}

/** 플러그인 아래의 엔진: 파일·herdr·칸·명령 등록·시계. */
export function world(on: On, board: string, opts: { withBoard?: boolean; config?: string | null } = {}) {
  const w: World = {
    files: new Map(),
    herdr: { stdout: HERDR_TEXT, exitCode: 0 },
    calls: { read: [], stat: 0, herdr: 0, open: 0, register: [] },
    paneShown: true,
  }
  if (opts.withBoard !== false) {
    w.files.set(BOARD, { text: board, mtimeMs: 1 })
    w.files.set(PROJECTS, { text: PROJECTS_TEXT, mtimeMs: 1 })
    if (opts.config !== null) w.files.set(CONFIG, { text: opts.config ?? CONFIG_TEXT, mtimeMs: 1 })
  }
  const clock = mock.clock(on, { now: NOW })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', (_, e) => {
    w.calls.register.push(e.name)
    return { value: { command: e.name } }
  })
  on('ui.open', () => {
    w.calls.open += 1
    return { value: { isPlaced: true } }
  })
  on('ui.close', () => ({ value: undefined }))
  on('ui.panes', () => ({ value: w.calls.open > 0 ? [{ id: 'collab-board', title: '게시판', isShown: w.paneShown, isFocused: false, isPlaced: true }] : [] }))
  on('ui.toast', () => ({ value: undefined }))
  on('fs.exists', (_, e) => ({ value: w.files.has(e.path) }))
  on('fs.stat', (_, e) => {
    w.calls.stat += 1
    const f = w.files.get(e.path)
    if (f === undefined) throw new Error(`stat ${e.path} failed: ENOENT`)
    return { value: { kind: 'file', size: new TextEncoder().encode(f.text).length, mtimeMs: f.mtimeMs, isLink: false } }
  })
  on('fs.read', (_, e) => {
    w.calls.read.push(e.path)
    const f = w.files.get(e.path)
    if (f === undefined) throw new Error(`read ${e.path} failed: ENOENT`)
    return { value: f.text }
  })
  on('process.run', (_, e) => {
    if (e.argv[0] !== 'herdr' && !String(e.argv[0]).endsWith('/herdr')) throw new Error('unexpected process')
    w.calls.herdr += 1
    if (w.herdr.isBroken === true) throw new Error('spawn herdr ENOENT')
    return { value: { exitCode: w.herdr.exitCode, stdout: w.herdr.stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  return { w, clock }
}

/** 게시판에 줄을 덧붙인다(크기·수정 시각이 바뀐다). */
export function append(w: World, line: object): void {
  const f = w.files.get(BOARD)
  if (f === undefined) return
  w.files.set(BOARD, { text: `${f.text}${JSON.stringify(line)}\n`, mtimeMs: f.mtimeMs + 1 })
}

// ---- 그린 나무를 글자로: Box column은 줄을 쌓고, row는 칸을 옆으로 붙인다(폭이 있으면 맞춰 채움).

type Node = RenderElement | string | number | boolean | null | undefined
function width(s: string): number {
  let n = 0
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0
    n += (c >= 0xac00 && c <= 0xd7a3) || (c >= 0x1100 && c <= 0x115f) || (c >= 0x3000 && c <= 0x9fff) || c >= 0x1f300 ? 2 : 1
  }
  return n
}
function pad(s: string, w: number): string {
  return s + ' '.repeat(Math.max(0, w - width(s)))
}
function inline(n: Node): string {
  if (n === null || n === undefined || typeof n === 'boolean') return ''
  if (typeof n === 'string' || typeof n === 'number') return String(n)
  const kids = ((n as { children?: Node[] }).children ?? []) as Node[]
  if (n.type === 'Button') {
    const label = (n.props as { label?: string }).label
    return kids.length > 0 ? kids.map(inline).join('') : label ?? ''
  }
  return kids.map(inline).join('')
}
function block(n: Node): string[] {
  if (n === null || n === undefined || typeof n === 'boolean') return []
  if (typeof n === 'string' || typeof n === 'number') return [String(n)]
  const props = ((n as { props?: Record<string, unknown> }).props ?? {}) as Record<string, unknown>
  const kids = (((n as { children?: Node[] }).children ?? []) as Node[]).filter(k => k !== null && k !== undefined && k !== false)
  if (n.type !== 'Box') return [inline(n)]
  if (props.display === 'none') return []
  let lines: string[]
  if (props.flexDirection === 'row') {
    const cols = kids.map(k => {
      const ls = block(k)
      const kw = typeof (k as { props?: { width?: unknown } })?.props?.width === 'number' ? ((k as { props: { width: number } }).props.width as number) : Math.max(0, ...ls.map(width))
      return { ls, w: kw }
    })
    const h = Math.max(0, ...cols.map(c => c.ls.length))
    const gap = typeof props.columnGap === 'number' ? ' '.repeat(props.columnGap) : ''
    lines = []
    for (let r = 0; r < h; r++) lines.push(cols.map((c, i) => (i === cols.length - 1 ? c.ls[r] ?? '' : pad(c.ls[r] ?? '', c.w))).join(gap).trimEnd())
    if (props.justifyContent === 'space-between' && cols.length === 2 && h === 1) lines = [`${cols[0]?.ls[0] ?? ''}  ⟷  ${cols[1]?.ls[0] ?? ''}`]
  } else lines = kids.flatMap(block)
  if (typeof props.borderStyle === 'string') {
    const inner = lines.map(l => `│ ${l}`)
    return ['╭──', ...inner, '╰──']
  }
  return lines
}
export function textRender(tree: RenderElement): string {
  return block(tree).join('\n')
}
