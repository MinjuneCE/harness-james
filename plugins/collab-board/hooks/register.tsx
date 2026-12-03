// collab-board: 우측 칸의 "게시판" 탭. 세션들이 함께 쓰는 `.loop/collab/board.jsonl`을
// 읽기만 해서 진행 중인 일, 최근 끝난 일, 전체 목록, 역할별 처리 현황을 그린다.
//
// 모델에 닿는 것은 없다: 훅은 session.start(다음으로 넘김), 이 mod의 /board 명령,
// 이 mod 칸의 ui.render·ui.scroll·ui.key뿐이다(ui.key는 이 칸 안에서 누른 키만, 상세 화면의 Esc·←·Backspace만 받는다). 도구 호출(tool.*)·프롬프트(prompt.*)·
// classic.* 훅은 걸지 않고, /board는 모델 요청에 들어가지 않는 답(isTextDisplayOnly)을 낸다.
//
// 역할·계보·옛 이름·옛 줄 규칙은 pane-collab 프로젝트 설정 `.loop/collab/config.json`(없으면 기본값)에서 읽는다(config.ts).
//
// 읽기 부담: 2초마다 게시판·projects.json·config.json의 크기·수정 시각만 보고, 바뀌었을 때만 다시 읽는다.
// herdr는 칸이 보일 때만 5초에 한 번 `herdr agent list`(읽기)를 부른다. 실패하면 조용히 마지막 값을 둔다.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { BoardFilter } from '../types'
import { agentStates, buildModel, findItem, fold, isItemId } from './board'
import type { AgentState, Folded, Projects, Role } from './board'
import { CONFIG, DEFAULT_CONFIG, parseConfig } from './config'
import type { CollabConfig } from './config'
import { renderDetail, renderMissing, renderPane } from './view'
import type { Act, Drawn } from './view'

export const PANE = 'collab-board'
export const TITLE = '게시판'
export const BOARD = '.loop/collab/board.jsonl'
export const PROJECTS = '.loop/collab/projects.json'
export { CONFIG }
export const TICK_MS = 2000
export const HERDR_MS = 5000
const HERDR_BINS = ['herdr', '/opt/homebrew/bin/herdr', '/usr/local/bin/herdr']

const filterAtom = atom({ plugin: 'collab-board', key: 'filter' } as const, 'all' as BoardFilter)
const listOpenAtom = atom({ plugin: 'collab-board', key: 'isListOpen' } as const, true)
const offsetAtom = atom({ plugin: 'collab-board', key: 'listOffset' } as const, 0)
const detailAtom = atom({ plugin: 'collab-board', key: 'detailId' } as const, '')
const detailOffsetAtom = atom({ plugin: 'collab-board', key: 'detailOffset' } as const, 0)

/** 모듈 메모리: 다시 불러오면 처음부터(값은 파일에서 다시 읽는다). */
const mem = {
  root: undefined as string | undefined,
  /** 'looking' 찾는 중, 'none' 게시판 없음, 'ok' 찾음 */
  phase: 'looking' as 'looking' | 'none' | 'ok',
  boardSig: '',
  projectsSig: '',
  configSig: '',
  folded: { items: [], lastAt: '', skipped: 0 } as Folded,
  projects: undefined as Projects | undefined,
  config: DEFAULT_CONFIG as CollabConfig,
  agents: undefined as Record<Role, AgentState> | undefined,
  herdrAt: -Infinity,
  herdrBin: undefined as string | undefined,
  now: 0,
  minute: -1,
  isBusy: false,
  readError: undefined as string | undefined,
  drawn: { listRows: 0, maxOffset: 0, fits: true } as Drawn,
  ticker: undefined as { cancel: () => void } | undefined,
}

const join = (root: string, rel: string) => `${root.replace(/\/$/, '')}/${rel}`
const parent = (dir: string) => {
  const cut = dir.replace(/\/$/, '').lastIndexOf('/')
  return cut <= 0 ? '/' : dir.slice(0, cut)
}

/** 작업 폴더에서 위로 올라가며 `.loop/collab/board.jsonl`이 있는 첫 폴더. */
async function findRoot($: EngineInterface, cwd: string): Promise<string | undefined> {
  let dir = cwd
  for (let n = 0; n < 8; n++) {
    const has = await $.fs.exists(join(dir, BOARD)).catch(() => false)
    if (has) return dir
    const up = parent(dir)
    if (up === dir) break
    dir = up
  }
  return undefined
}

async function sigOf($: EngineInterface, path: string): Promise<string> {
  const s = await $.fs.stat(path)
  return `${s.size}:${s.mtimeMs}`
}

/** 설정이 바뀌었으면 다시 읽고 게시판도 다시 접게 한다(별칭·옛 줄 규칙이 접기에 들어가서). 없으면 기본값. */
async function refreshConfig($: EngineInterface, root: string): Promise<boolean> {
  let sig = 'none'
  try {
    sig = await sigOf($, join(root, CONFIG))
  } catch {
    // 없음: 기본값
  }
  if (sig === mem.configSig) return false
  try {
    mem.config = sig === 'none' ? DEFAULT_CONFIG : parseConfig(await $.fs.read(join(root, CONFIG)))
  } catch {
    mem.config = DEFAULT_CONFIG
  }
  mem.configSig = sig
  mem.boardSig = ''
  return true
}

/** 바뀐 파일만 다시 읽는다. 바뀐 것이 있으면 true. */
async function refreshFiles($: EngineInterface): Promise<boolean> {
  const root = mem.root
  if (root === undefined) return false
  let changed = await refreshConfig($, root)
  try {
    const sig = await sigOf($, join(root, BOARD))
    if (sig !== mem.boardSig) {
      const text = await $.fs.read(join(root, BOARD))
      mem.folded = fold(text, mem.config)
      mem.boardSig = sig
      mem.readError = undefined
      changed = true
    }
  } catch (err) {
    if (mem.boardSig === '') mem.readError = String((err as Error)?.message ?? err).slice(0, 80)
  }
  try {
    const sig = await sigOf($, join(root, PROJECTS))
    if (sig !== mem.projectsSig) {
      mem.projects = JSON.parse(await $.fs.read(join(root, PROJECTS))) as Projects
      mem.projectsSig = sig
      changed = true
    }
  } catch {
    // 없거나 깨지면 마지막 값(처음이면 프로젝트 거르기 없이 전부)
  }
  return changed
}

async function refreshAgents($: EngineInterface): Promise<boolean> {
  if (mem.now - mem.herdrAt < HERDR_MS) return false
  mem.herdrAt = mem.now
  const bins = mem.herdrBin !== undefined ? [mem.herdrBin] : HERDR_BINS
  for (const bin of bins) {
    try {
      const run = await $.process.run([bin, 'agent', 'list'], { timeoutMs: 4000 })
      if (run.exitCode !== 0) continue
      const states = agentStates(run.stdout, mem.config)
      if (states === undefined) continue
      mem.herdrBin = bin
      const changed = JSON.stringify(states) !== JSON.stringify(mem.agents)
      mem.agents = states
      return changed
    } catch {
      // 다음 후보, 또는 마지막 값 유지
    }
  }
  return false
}

async function isShown($: EngineInterface): Promise<boolean> {
  try {
    const pane = (await $.ui.panes()).find(p => p.id === PANE)
    return pane !== undefined && pane.isPlaced && pane.isShown
  } catch {
    return false
  }
}

async function tick($: EngineInterface, force = false): Promise<void> {
  if (mem.isBusy || mem.phase !== 'ok') return
  mem.isBusy = true
  try {
    mem.now = await $.clock.now()
    const shown = force || (await isShown($))
    if (!shown) return
    let changed = await refreshFiles($)
    if (await refreshAgents($)) changed = true
    const minute = Math.floor(mem.now / 60_000)
    if (minute !== mem.minute) {
      mem.minute = minute
      changed = true
    }
    if (changed || force) $.ui.invalidate('ui.render')
  } catch {
    // 한 번 놓쳐도 다음 틱이 따라잡는다
  } finally {
    mem.isBusy = false
  }
}

async function start($: EngineInterface, cwd: string): Promise<void> {
  const root = await findRoot($, cwd)
  if (root === undefined) {
    mem.phase = 'none'
    return
  }
  mem.root = root
  mem.phase = 'ok'
  await refreshConfig($, root).catch(() => false)
  const roles = mem.config.roles.join('|')
  await $.command
    .register({
      name: 'board',
      description: `게시판 탭 열기/닫기. /board <전체|열림|진행|끝남${roles ? `|${roles}` : ''}> 거르기, /board fold 목록 접기·펴기, /board up|down 목록 넘기기`,
      argumentHint: `[all|open|doing|done${roles ? `|${roles}` : ''}|fold|up|down]`,
      immediate: true,
    })
    .catch(() => {})
  await tick($, true)
  $.ui.open({ id: PANE, title: TITLE }).catch(() => {})
  mem.ticker?.cancel()
  mem.ticker = $.clock.every(TICK_MS, () => void tick($))
}

const BASE_WORDS: Record<string, BoardFilter> = {
  all: 'all',
  전체: 'all',
  open: 'open',
  열림: 'open',
  doing: 'doing',
  진행: 'doing',
  done: 'done',
  끝남: 'done',
}
/** /board 거르기 낱말: 상태 넷과 켜진 역할, 그 역할의 계보·옛 이름(예: scn은 scenarios). */
export function wordsFor(config: CollabConfig): Record<string, BoardFilter> {
  const out: Record<string, BoardFilter> = { ...BASE_WORDS }
  for (const r of config.roles) out[r] = r
  for (const [name, r] of Object.entries(config.names)) if (config.roles.includes(r) && out[name] === undefined) out[name] = r
  return out
}

async function setFilter($: EngineInterface, f: BoardFilter): Promise<void> {
  await update($, detailAtom, () => '')
  await update($, filterAtom, () => f)
  await update($, offsetAtom, () => 0)
  await update($, listOpenAtom, () => true)
  $.ui.invalidate('ui.render')
}
async function scrollList($: EngineInterface, by: number): Promise<void> {
  const max = mem.drawn.maxOffset
  await update($, offsetAtom, o => Math.min(max, Math.max(0, o + by)))
  $.ui.invalidate('ui.render')
}
/** 상세 화면 열기: 목록의 거르기·넘긴 자리는 그대로 둔다. */
async function openDetail($: EngineInterface, id: string): Promise<void> {
  await update($, detailAtom, () => id.trim().toUpperCase())
  await update($, detailOffsetAtom, () => 0)
  $.ui.invalidate('ui.render')
}
async function back($: EngineInterface): Promise<void> {
  await update($, detailAtom, () => '')
  $.ui.invalidate('ui.render')
}
async function scrollDetail($: EngineInterface, by: number): Promise<void> {
  const max = mem.drawn.mode === 'detail' ? mem.drawn.maxOffset : 0
  await update($, detailOffsetAtom, o => Math.min(max, Math.max(0, o + by)))
  $.ui.invalidate('ui.render')
}
/** 지금 화면의 창을 넘긴다(상세면 상세, 아니면 전체 목록). */
const scrollShown = ($: EngineInterface, by: number) => (mem.drawn.mode === 'detail' ? scrollDetail($, by) : scrollList($, by))

export const register: Register = on => {
  on('session.start', ($, e, next) => {
    mem.phase = 'looking'
    void start($, e.cwd).catch(() => {
      mem.phase = 'none'
    })
    return next(e)
  })

  // 답은 사람에게만(모델 요청에 들어가지 않음). 알림은 토스트로.
  on('command.run', { command: 'board' }, async ($, e) => {
    const word = e.args.trim().toLowerCase()
    const done = { isTextDisplayOnly: true } as const
    if (mem.phase !== 'ok') {
      $.ui.toast(`게시판 없음: ${BOARD}을 찾지 못했어요`)
      return done
    }
    if (word === '') {
      const pane = (await $.ui.panes()).find(p => p.id === PANE)
      if (pane !== undefined && pane.isPlaced && pane.isShown) await $.ui.close({ id: PANE })
      else {
        const opened = await $.ui.open({ id: PANE, title: TITLE })
        if (!opened.isPlaced) $.ui.toast(`게시판: ${opened.reason}`)
        void tick($, true)
      }
      return done
    }
    if (word === 'fold') {
      await update($, listOpenAtom, v => !v)
      $.ui.invalidate('ui.render')
      return done
    }
    if (word === 'up' || word === 'down') {
      const page = Math.max(1, mem.drawn.listRows - 2)
      await scrollShown($, word === 'up' ? -page : page)
      return done
    }
    if (word === 'back') {
      await back($)
      return done
    }
    if (isItemId(word)) {
      // 없는 번호도 상세 화면에서 "게시판에 없어요" 한 줄로 알린다
      await openDetail($, word)
      await $.ui.open({ id: PANE, title: TITLE }).catch(() => {})
      return done
    }
    const f = wordsFor(mem.config)[word]
    if (f === undefined) {
      $.ui.toast(`/board ${word}: 모르는 거르기예요. ${[...Object.keys(BASE_WORDS), ...mem.config.roles].join(' ')} fold up down back C-YYMMDD-NN`)
      return done
    }
    await setFilter($, f)
    await $.ui.open({ id: PANE, title: TITLE }).catch(() => {})
    return done
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const els = $.ui.resolve(e)
    if (mem.phase === 'none') return renderMissing(els, `${BOARD}을 찾지 못했어요`)
    if (mem.phase === 'looking') return renderMissing(els, '찾는 중…')
    if (mem.boardSig === '' && mem.readError !== undefined) return renderMissing(els, `읽지 못했어요 (${mem.readError})`)
    const [filter, isListOpen, listOffset, detailId, detailOffset] = await Promise.all([
      read($, filterAtom),
      read($, listOpenAtom),
      read($, offsetAtom),
      read($, detailAtom),
      read($, detailOffsetAtom),
    ])
    const rows = e.props.placement === 'inline' ? Math.min(e.props.scroll.bodyRows, 40) : e.props.scroll.bodyRows
    const drawn: Drawn = { listRows: 0, maxOffset: 0, fits: true }
    const act: Act = {
      setFilter: f => void setFilter($, f),
      toggleList: () => void update($, listOpenAtom, v => !v).then(() => $.ui.invalidate('ui.render')),
      scrollList: by => void scrollList($, by),
      open: id => void openDetail($, id),
      back: () => void back($),
      scrollDetail: by => void scrollDetail($, by),
    }
    const frame = { cols: e.props.bodyColumns, rows, filter, isListOpen, listOffset }
    if (detailId !== '') {
      const tree = renderDetail(els, findItem(mem.folded, detailId), detailId, frame, detailOffset, act, drawn)
      mem.drawn = drawn
      return tree
    }
    const model = buildModel(mem.folded, mem.projects, mem.agents, mem.now === 0 ? await $.clock.now() : mem.now, filter, mem.config.roles)
    const tree = renderPane(els, model, frame, act, drawn)
    mem.drawn = drawn
    return tree
  })

  // 칸이 한 화면에 다 들어갈 때 바퀴·화살표는 전체 목록 창을 넘긴다. 넘칠 때는 엔진이 칸 전체를 넘긴다.
  on('ui.scroll', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    if (!mem.drawn.fits || mem.drawn.maxOffset === 0 || !Number.isFinite(e.by) || e.by === 0) return next(e)
    try {
      await scrollShown($, e.by)
      return {}
    } catch {
      return next(e)
    }
  })

  // 상세 화면에서만: Esc·←·Backspace는 목록으로. 그 밖의 키와 목록 화면의 키는 그대로 넘긴다.
  on('ui.key', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    const isBack = e.ctrl !== true && e.meta !== true && (e.key === 'escape' || e.key === 'left' || e.key === 'backspace')
    if (mem.drawn.mode !== 'detail' || !isBack) return next(e)
    try {
      await back($)
      return {}
    } catch {
      return next(e)
    }
  })
}

export { BASE_WORDS }
