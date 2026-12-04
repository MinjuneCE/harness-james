import { expect, mock, test } from 'claude-code/testing'
import type { On, SessionUsage, TurnStepChunk, TurnStepResult } from 'claude-code'

import { detailLines, fill, fitPieces, fmtTokens, pieces, toneOfFill } from '../hooks/band'

const BAND = {
  plugin: 'context-band',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 140,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

const HOUR = 3_600_000

/** The session beneath the plugin, answered before (its prompt cache is there): its usage figures, growing by `step` tokens per read. */
function session(on: On, step = 0) {
  let tokens = 84_100
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('session.model', () => ({ value: 'claude-opus-5-5' }))
  on('turn.start', ($, e) => ({ turnId: e.turnId }))
  on('turn.complete', ($, e) => ({ text: e.answer }))
  on('session.usage', ($, e) => {
    const usage: SessionUsage = {
      startedAt: 0,
      context: { tokens, window: 200_000, percent: Math.round((tokens / 200_000) * 100) },
      rateLimits: [
        { kind: 'five_hour', percentUsed: 34, resetsAt: new Date(2 * HOUR + 13 * 60_000).toISOString() },
        { kind: 'seven_day', percentUsed: 92 },
      ],
      cost: { usd: 1.24 },
      promptCache: { isWarm: true, ttl: '5m' },
    }
    if (e?.breakdown !== undefined) {
      usage.context.breakdown = {
        categories: [
          { name: '시스템 프롬프트', tokens: 3_100, color: 'promptBorder', isDeferred: false, kind: 'used' },
          { name: '메모리 파일', tokens: 6_200, color: 'permission', isDeferred: false, kind: 'used' },
          { name: '메시지', tokens: 54_300, color: 'claude', isDeferred: false, kind: 'used' },
          { name: '여유 공간', tokens: 116_000, color: 'inactive', isDeferred: false, kind: 'free' },
          { name: '압축 버퍼', tokens: 33_000, color: 'inactive', isDeferred: false, kind: 'buffer' },
        ],
        totalTokens: 84_100,
        maxTokens: 200_000,
        rawMaxTokens: 200_000,
        autocompactSource: 'model-default',
        percentage: 42,
        gridRows: [],
        model: 'claude-opus-5-5',
        memoryFiles: [
          { path: '/repo/CLAUDE.md', type: 'Project', tokens: 2_100 },
          { path: '/Users/me/.claude/projects/x/memory/MEMORY.md', type: 'AutoMem', tokens: 4_100 },
        ],
        mcpTools: [],
        agents: [],
        autoCompactThreshold: 160_000,
        isAutoCompactEnabled: true,
        apiUsage: null,
      }
    }
    tokens += step

    return { value: usage }
  })
}

test('the band shows the window, the way to compaction, memory, cost and limits', async ($, on) => {
  const clock = mock.clock(on, { now: 23 * 60_000 })
  session(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  // The start hook asks for the reading and hands on; it lands a moment later.
  await clock.settle()

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    for (const text of [/53% 84\.1k\/160k/, /자동압축까지 75\.9k/, /메모리 2개 6\.2k/, /\$1\.24/, /5시간 34%/, /7일 92%/, /세션 23m/]) {
      expect(await ui.find({ type: 'Text', text }), String(text)).toBeDefined()
    }
    expect(await ui.find({ type: 'Text', text: /구성/ }), 'details start folded').toBeUndefined()

    await ui.press({ key: 'detail' })
    expect(await ui.find({ type: 'Text', text: /메시지 54\.3k · 여유 116k · 압축 버퍼 33\.0k/ }), 'parts').toBeDefined()
    expect(await ui.find({ type: 'Text', text: /CLAUDE\.md\(Project\) 2\.1k · MEMORY\.md\(AutoMem\) 4\.1k/ }), 'memory').toBeDefined()
    expect(await ui.find({ type: 'Text', text: /5시간 34% · 1h 50m 후 초기화/ }), 'reset').toBeDefined()
    await ui.press({ key: 'detail' })
    await ui.unmount()
  }
})

test('the band keeps to its width, dropping the least telling pieces', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  session(on)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await clock.settle()

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal', props: { ...BAND.props, bodyColumns: 64 } })
  expect(await ui.find({ type: 'Text', text: /53%/ }), 'the fill stays').toBeDefined()
  expect(await ui.find({ type: 'Text', text: /세션/ }), 'the age goes first').toBeUndefined()
  await ui.unmount()
})

test('while a turn runs the band follows the window as it grows', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  session(on, 10_000)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.turn.start({ text: 'go', turnId: 't1' })
  await clock.advance(5000)
  await clock.advance(5000)

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /65% 104k\/160k · 자동압축까지 55\.9k/ }), 'read again on each of the two ticks').toBeDefined()
  await ui.unmount()
})

test('the pieces read the snapshot', () => {
  expect(fmtTokens(84_100)).toBe('84.1k')
  expect(fmtTokens(1_000_000)).toBe('1.0M')
  const snap = { at: 0, model: 'claude-opus-5-5', startedAt: 0, window: 200_000, parts: [], memory: [], limits: [] }
  expect(pieces(snap, 0).map(p => p.text)).toEqual(['컨텍스트 첫 응답 전', 'opus-5-5', '세션 0m'])
  expect(pieces({ ...snap, effort: 'max' }, 0).map(p => p.text)).toContain('opus-5-5/max')
  expect(fitPieces(pieces({ ...snap, tokens: 190_000, compactAt: 160_000, isCompactSettled: true }, 0), 30).map(p => p.text)).toEqual([
    '119% 190k/160k',
    '곧 자동압축',
  ])
})

test('one basis for the figure, the bar and the color: the compaction point once settled, the window otherwise', () => {
  const at = { at: 0, model: 'claude-opus-5-5', startedAt: 0, window: 1_000_000, parts: [], memory: [], limits: [] }
  // On auto at 400K a 1M session compacts at about 367K, its own point once its first request went out.
  const settled = { ...at, tokens: 350_000, percent: 35, compactAt: 367_000, compactWindow: 400_000, isCompactSettled: true }
  expect(pieces(settled, 0).map(p => p.text)).toEqual(['95% 350k/367k', '자동압축까지 17.0k', 'opus-5-5', '세션 0m', '창 1.0M의 35%'])
  expect(fill(settled)?.percent, 'the bar reads the figure').toBe(95)
  expect(toneOfFill(settled), '95% of the way to compaction').toBe('error')
  // The narrowest keep the figure, then the way to compaction; the whole window's percent gives way first.
  expect(fitPieces(pieces(settled, 0), 31).map(p => p.text)).toEqual(['95% 350k/367k'])
  expect(fitPieces(pieces(settled, 0), 40).map(p => p.text)).toEqual(['95% 350k/367k', '자동압축까지 17.0k'])
  expect(detailLines(settled, 0).window).toBe('1.0M 중 350k(35%) · 압축 창 400k · 압축 지점 367k')
  // Before the first request the whole window counts: the point read then may still move, so it is drawn as no wall.
  const unsettled = { ...at, estimate: 30_500, compactAt: 967_000, compactWindow: 1_000_000 }
  expect(pieces(unsettled, 0).map(p => p.text)).toEqual(['3% ≈30.5k/1.0M', '자동압축 지점은 첫 응답 뒤', 'opus-5-5', '세션 0m'])
  expect(toneOfFill(unsettled)).toBe('inactive')
  expect(detailLines(unsettled, 0).window).toBe('1.0M 중 ≈30.5k(3%) · 압축 지점 967k(첫 응답 뒤 확정)')
  // A session the 400K window does not reach (an older build, a resumed conversation past it): its point is near 1M.
  const whole = { ...settled, compactAt: 967_000, compactWindow: 1_000_000 }
  expect(pieces(whole, 0).map(p => p.text)).toEqual(['36% 350k/967k', '자동압축까지 617k', 'opus-5-5', '세션 0m', '창 1.0M의 35%'])
  expect(toneOfFill(whole)).toBe('success')
  // Auto-compaction off: the window, as the status line reads it.
  expect(pieces({ ...at, tokens: 350_000, percent: 35 }, 0).map(p => p.text)).toEqual(['35% 350k/1.0M', 'opus-5-5', '세션 0m'])
})

type Figures = { tokens?: number; estimate: number; compactAt: number; compactWindow: number; isAnswered: boolean }

/** A session on a 1M window whose figures the test moves; its breakdown names the compaction window and point. */
function sessionOn1M(on: On, figures: { now: Figures }) {
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('session.model', () => ({ value: 'claude-opus-5-5' }))
  on('turn.start', ($, e) => ({ turnId: e.turnId }))
  on('turn.complete', ($, e) => ({ text: e.answer }))
  on('turn.step', async function* ($, e) {
    const r: TurnStepResult = { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: null }
    return r
  })
  on('session.usage', ($, e) => {
    const f = figures.now
    const usage: SessionUsage = {
      startedAt: 0,
      context: f.tokens === undefined ? { window: 1_000_000 } : { tokens: f.tokens, window: 1_000_000, percent: Math.round(f.tokens / 10_000) },
      rateLimits: [],
    }
    if (f.isAnswered) usage.promptCache = { isWarm: true, ttl: '5m' }
    if (e?.breakdown !== undefined) {
      usage.context.breakdown = {
        categories: [],
        totalTokens: f.estimate,
        maxTokens: f.compactWindow,
        rawMaxTokens: f.compactWindow,
        autocompactSource: 'model-default',
        percentage: Math.round((f.estimate / f.compactWindow) * 100),
        gridRows: [],
        model: 'claude-opus-5-5',
        memoryFiles: [],
        mcpTools: [],
        agents: [],
        autoCompactThreshold: f.compactAt,
        isAutoCompactEnabled: true,
        apiUsage: null,
      }
    }

    return { value: usage }
  })
}

test('the figure, the bar and its color read the compaction point; the whole window trails the line and leads the details', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  sessionOn1M(on, { now: { tokens: 350_000, estimate: 350_000, compactAt: 367_000, compactWindow: 400_000, isAnswered: true } })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await clock.settle()

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal', props: { ...BAND.props, bodyColumns: 200 } })
  expect(await ui.find({ type: 'Text', text: /^95% 350k\/367k · 자동압축까지 17\.0k · opus-5-5 · 세션 0m · 창 1\.0M의 35%$/ }), 'the line').toBeDefined()
  const filled = await ui.find({ type: 'Text', text: /^█+$/ })
  expect(filled?.text, '95% of the 12 cells').toBe('█'.repeat(11))
  expect(filled?.props.color, 'the bar wears the color of the figure').toBe('error')
  expect((await ui.find({ type: 'Text', text: /^95% 350k\/367k$/ }))?.props.color).toBe('error')
  await ui.press({ key: 'detail' })
  expect(await ui.find({ type: 'Text', text: /창 {2}1\.0M 중 350k\(35%\) · 압축 창 400k · 압축 지점 367k/ }), 'the details').toBeDefined()
  await ui.unmount()
})

test('before the first request the compaction point is drawn as unsettled, and read again once a request has gone out', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  // The session fixes its 400K auto window at its first request; before it the 1M window counts in full.
  const figures: { now: Figures } = { now: { estimate: 30_500, compactAt: 967_000, compactWindow: 1_000_000, isAnswered: false } }
  sessionOn1M(on, figures)
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await clock.settle()

  let ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /3% ≈30\.5k\/1\.0M · 자동압축 지점은 첫 응답 뒤/ }), 'the window, and no wall yet').toBeDefined()
  expect(await ui.find({ type: 'Text', text: /자동압축까지/ }), 'no way to a point that may move').toBeUndefined()
  expect((await ui.find({ type: 'Text', text: /^3% ≈30\.5k\/1\.0M$/ }))?.props.color).toBe('inactive')
  await ui.unmount()

  await $.turn.start({ text: 'go', turnId: 't1' })
  const stream = $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', effort: 'max', messageCount: 1 })
  for (;;) if ((await stream.next()).done === true) break
  figures.now = { tokens: 31_000, estimate: 31_000, compactAt: 367_000, compactWindow: 400_000, isAnswered: true }
  await clock.advance(5000)

  ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /8% 31\.0k\/367k · 자동압축까지 336k/ }), 'the point the session fixed, read on the next tick').toBeDefined()
  await ui.unmount()
})

test('after /compact, and after a window found far smaller, the breakdown is read anew with no compaction event heard', async ($, on) => {
  const clock = mock.clock(on, { now: 0 })
  const asked: string[] = []
  let tokens = 150_000
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('session.model', () => ({ value: 'claude-opus-5-5' }))
  on('turn.start', ($, e) => ({ turnId: e.turnId }))
  on('command.run', () => ({}))
  on('session.usage', ($, e) => {
    asked.push(e?.breakdown === undefined ? 'plain' : 'breakdown')
    const usage: SessionUsage = { startedAt: 0, context: { tokens, window: 200_000, percent: Math.round((tokens / 200_000) * 100) }, rateLimits: [] }

    return { value: usage }
  })
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await clock.settle()
  expect(asked, 'the start reads the breakdown').toEqual(['breakdown'])

  // /compact, heard as its command.
  await $.command.run({ command: 'compact', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 200 } })
  await clock.settle()
  expect(asked.slice(1), 'read anew once the command is done').toEqual(['breakdown'])

  // An automatic compaction mid-turn: the next plain reading finds the window far smaller.
  await $.turn.start({ text: 'go', turnId: 't1' })
  await clock.advance(5000)
  expect(asked.slice(2), 'a window that held: a plain reading').toEqual(['plain'])
  tokens = 30_000
  await clock.advance(5000)
  expect(asked.slice(3), 'shrunk: the breakdown is read after it').toEqual(['plain', 'breakdown'])
  await clock.advance(5000)
  expect(asked.slice(5), 'and plain readings go on').toEqual(['plain'])
})

// ---- the model never waits on the band ----

test('no hook waits on the band: a request streams through raising nothing, and an answered turn hands on before its reading lands', async ($, on) => {
  const counts = new Map<string, number>()
  const flag = { inFlight: false }
  const count = (name: string): void => {
    if (flag.inFlight) counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  const never = new Promise<never>(() => {})
  const chunks: TurnStepChunk[] = Array.from({ length: 500 }, () => ({ kind: 'text', index: 0, text: '조각 ' }))
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('turn.start', ($, e) => ({ turnId: e.turnId }))
  on('turn.complete', ($, e) => ({ text: e.answer }))
  on('turn.step', async function* ($, e) {
    for (const c of chunks) yield c
    const r: TurnStepResult = { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: null }
    return r
  })
  // The host never answers a reading: a hook that waited on one would hold its dispatch for its whole budget.
  on('session.usage', () => (count('session.usage'), never))
  on('session.model', () => (count('session.model'), never))
  on('clock.now', () => (count('clock.now'), never))
  // A timer held for good.
  on('clock.every', () => never)
  for (const name of ['state.get', 'state.set'] as const) {
    // @ts-expect-error a counting pass-through
    on(name, ($, e, next) => (count(name), next(e)))
  }

  const t0 = performance.now()
  await $.session.start({ cwd: '/repo', surface: 'terminal', isInteractive: true })
  await $.turn.start({ text: 'go', turnId: 't1' })
  flag.inFlight = true
  const stream = $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', effort: 'max', messageCount: 1 })
  const got: TurnStepChunk[] = []
  for (;;) {
    const p = await stream.next()
    if (p.done === true) break
    got.push(p.value)
  }
  flag.inFlight = false
  expect(got, 'every chunk handed on as it came').toEqual(chunks)
  expect(Object.fromEntries(counts), 'nothing raised while the response streamed').toEqual({})
  await $.turn.complete({ answer: '', durationMs: 10, isAborted: false, turnId: 't1', reason: 'answer' })
  expect(performance.now() - t0, 'well under one hook budget').toBeLessThan(3000)
})
