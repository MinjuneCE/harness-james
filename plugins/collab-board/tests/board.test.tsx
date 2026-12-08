import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { agentStates, buildModel, cellWidth, cleanTitle, fold, foldSteps, roleOf, when, wrapCells } from '../hooks/board'
import { collabConfig, parseConfig } from '../hooks/config'
import { wordsFor } from '../hooks/register'
import { barCells, chipRowsFor, filtersFor, listHead, listPosition, stepRoom } from '../hooks/view'
import { BOARD_TEXT, CONFIG_TEXT, HERDR_TEXT, PROJECTS_TEXT } from './fixtures'
import { CONFIG, NOW, PANE, ROOT, append, textRender, world } from './kit'

const CFG = parseConfig(CONFIG_TEXT)

const SURFACES = ['terminal', 'desktop'] as const
const cmd = (args: string) => ({ command: 'board', args, origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 200 } }) as const
declare const console: { log: (...a: unknown[]) => void }

async function boot($: Engine, clock: { settle: () => Promise<void> }, cwd = ROOT) {
  await $.session.start({ cwd, surface: 'terminal', isInteractive: true })
  await clock.settle()
}

// ---- 접기·모델(순수 함수)

test('게시판 자료를 접으면 지금 프로젝트 33건, 진행 2 · 열림 1 · 오늘 끝남 1이고 공통 인계는 빠진다', async () => {
  const folded = fold(BOARD_TEXT, CFG)
  const m = buildModel(folded, JSON.parse(PROJECTS_TEXT), agentStates(HERDR_TEXT, CFG), NOW, 'all', CFG.roles)
  expect(m.title).toBe('웹 대시보드 개발')
  expect(m.total).toBe(33)
  expect([m.doing, m.open, m.blocked, m.doneToday, m.forUser]).toEqual([2, 1, 0, 1, 0])
  expect(m.active.map(i => i.id)).toEqual(['C-261201-02', 'C-261130-13', 'C-261130-12'])
  expect(m.list.some(i => i.kind === 'handover')).toBe(false)
  expect(m.recent.map(i => i.id)).toEqual(['C-261130-11', 'C-261130-16', 'C-261130-17', 'C-261130-14', 'C-261126-24'])
  const qaToImpl = m.active.find(i => i.id === 'C-261130-13')
  expect(qaToImpl?.steps.map(s => s.label)).toEqual(['요청', '진행', '메모', '메모', '메모', '메모', '메모', '메모', '메모', '메모'])
  expect(m.roles.map(r => [r.role, r.doing, r.open, r.doneToday])).toEqual([
    ['impl', 1, 0, 1],
    ['qa', 0, 0, 0],
    ['scenarios', 0, 0, 0],
    ['infra', 1, 1, 0],
  ])
})

test('단계 이름은 상태 값만으로 정한다: 상태 있는 줄은 그 이름, 없는 줄은 메모', async () => {
  const text = [
    { op: 'add', id: 'C-1', at: '2026-12-01T09:00:00+09:00', from: 'tester', to: 'dev', kind: 'defect', title: '[결함] 버튼이 안 눌려요', status: 'open', project: 'p' },
    { op: 'update', id: 'C-1', at: '2026-12-01T09:10:00+09:00', by: 'dev-main-3', status: 'doing' },
    { op: 'update', id: 'C-1', at: '2026-12-01T09:20:00+09:00', by: 'impl', note: '원인 찾음' },
    { op: 'update', id: 'C-1', at: '2026-12-01T09:30:00+09:00', by: 'impl', status: 'blocked', note: '사용자 답 기다림' },
  ]
    .map(l => JSON.stringify(l))
    .join('\n')
  const [item] = fold(text, CFG).items
  expect(item?.from).toEqual(['qa'])
  expect(item?.to).toEqual(['impl'])
  expect(item?.steps.map(s => `${s.label}/${s.by}`)).toEqual(['요청/qa', '진행/impl', '메모/impl', '막힘/impl'])
  expect(item?.status).toBe('blocked')
  expect(cleanTitle(item?.title ?? '')).toBe('버튼이 안 눌려요')
})

test('역할 별칭(설정의 옛 역할·옛 계보·계보)과 시각 표기', async () => {
  expect(['tester', 'dev', 'dev-main-23', 'scn', 'scn-main-10', 'scenarios', 'qa-main-28', 'pm', 'user'].map(n => roleOf(n, CFG.names))).toEqual(['qa', 'impl', 'impl', 'scenarios', 'scenarios', 'scenarios', 'qa', 'pm', 'user'])
  // 설정이 없으면 옛 이름은 모르는 이름 그대로, 계보 scn은 기본 계보라 scenarios
  expect(['tester', 'dev', 'scn'].map(n => roleOf(n))).toEqual(['tester', 'dev', 'scenarios'])
  expect(when('2026-12-01T10:13:21+09:00', '2026-12-01')).toBe('10:13')
  expect(when('2026-11-30T17:16:00+09:00', '2026-12-01')).toBe('어제 17:16')
  expect(when('2026-11-28T08:05:00+09:00', '2026-12-01')).toBe('11/28 08:05')
})

test('herdr: 역할마다 가장 큰 번호의 메인만 보고 서브·다른 이름은 무시한다', async () => {
  const json = JSON.stringify({
    result: {
      agents: [
        { name: 'dev-main-23', agent_status: 'working' },
        { name: 'impl-main-24', agent_status: 'idle' },
        { name: 'qa-main-28', agent_status: 'working' },
        { name: 'sub-run', agent_status: 'blocked' },
        { name: 'pm-main-3', agent_status: 'working' },
        { name: 'infra-main-12', agent_status: 'blocked' },
        { agent_status: 'working' },
      ],
    },
  })
  expect(agentStates(json, CFG)).toEqual({ impl: 'idle', qa: 'working', scenarios: 'none', infra: 'blocked' })
  // 설정이 없으면 다섯 역할 모두(pm 켜짐)
  expect(agentStates(json)).toEqual({ impl: 'idle', qa: 'working', scenarios: 'none', infra: 'blocked', pm: 'working' })
  expect(agentStates('not json')).toBeUndefined()
})

test('칸 너비·줄 나눔·단계 접기·막대 나눔', async () => {
  expect(cellWidth('qa 어제')).toBe(7)
  for (const line of wrapCells('설정 안내 문서를 오늘 바뀐 묶음(새 표 등)에 맞춰 내일 낮까지 다시 봐 주세요', 30, 2)) expect(cellWidth(line) <= 30).toBe(true)
  const steps = Array.from({ length: 10 }, (_, n) => ({ at: '', by: 'x', label: String(n) }))
  const { shown, hidden } = foldSteps(steps, 5)
  expect(shown.map(s => s.label)).toEqual(['0', '7', '8', '9'])
  expect(hidden).toBe(6)
  // 40칸 칸(카드 안 36칸): 요청과 마지막 단계 사이를 접는다. 80칸(안 76칸): 다섯 칸
  expect(stepRoom(10, 36)).toBe(3)
  expect(foldSteps(steps, stepRoom(10, 36)).shown.map(s => s.label)).toEqual(['0', '9'])
  expect(stepRoom(2, 36)).toBe(2)
  expect(stepRoom(10, 76)).toBe(6)
  expect(barCells([1, 1, 0, 0], 40)).toEqual([20, 20, 0, 0])
  expect(barCells([0, 0, 0, 0], 40)).toEqual([0, 0, 0, 0])
  expect(barCells([10, 0, 1, 0], 10).reduce((a, b) => a + b, 0)).toBe(10)
})

// ---- 화면

test('게시판 자료로 그린 탭: 시안의 칸이 위에서 아래로 나오고 퍼센트는 없다', async ($, on) => {
  const { w, clock } = world(on, BOARD_TEXT)
  await boot($, clock)
  expect(w.calls.open).toBe(1)
  expect(w.calls.register).toEqual(['board'])
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE(80, 70), surface })
    const text = textRender(await ui.drawn())
    const order = ['웹 대시보드 개발', '12/1 10:19 갱신', '진행 2 · 열림 1 · 오늘 끝남 1', '진행 중·열린 일', 'impl → infra', 'qa → impl', 'qa → infra', '✓ 최근 끝난 일', '게시판 전체 목록 · 33건', '오늘 12/1', '어제 11/30', '역할별 처리 현황']
    let at = -1
    for (const word of order) {
      const found = text.indexOf(word, at + 1)
      expect(found > at, `${word} 이(가) 순서대로 나와야 함\n${text}`).toBe(true)
      at = found
    }
    expect(text.includes('%')).toBe(false)
    expect(text.includes('사용자 앞')).toBe(false)
    expect(text.includes('인계')).toBe(false)
    expect(text).toMatch(/…\+\d+/)
    expect(text).toMatch(/◉ 메모/)
    expect(text).toMatch(/◌ 끝/)
    expect(text).toMatch(/infra .*진행 1 · 열림 1 · 끝 0/)
    expect(text).toMatch(/qa .*없음 · 끝 0/)
    await ui.unmount()
  }
})

test('to에 user가 든 열린 항목이 있을 때만 요약 줄에 "👤 사용자 앞 N"', async ($, on) => {
  const { w, clock } = world(on, BOARD_TEXT)
  await boot($, clock)
  let ui = await $.ui.mount({ ...PANE(), surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /사용자 앞/ })).toBeUndefined()
  await ui.unmount()
  append(w, { op: 'add', id: 'C-261201-09', at: '2026-12-01T10:21:00+09:00', from: 'qa', to: 'user,qa', kind: 'decision', title: '[결정 요청] 배포 시각', status: 'open', project: 'web-dashboard' })
  await clock.advance(2000)
  ui = await $.ui.mount({ ...PANE(), surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /사용자 앞 1/ }))?.text).toMatch(/👤 사용자 앞 1/)
  await ui.unmount()
  append(w, { op: 'update', id: 'C-261201-09', at: '2026-12-01T10:22:00+09:00', by: 'qa', status: 'done' })
  await clock.advance(2000)
  ui = await $.ui.mount({ ...PANE(), surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /사용자 앞/ })).toBeUndefined()
  await ui.unmount()
})

test('거르기 칩·접기·목록 넘기기는 단추(클릭·단축키)로, 같은 일을 /board 명령으로도', async ($, on) => {
  const { clock } = world(on, BOARD_TEXT)
  await boot($, clock)
  const ui = await $.ui.mount({ ...PANE(80, 50), surface: 'terminal' })
  await ui.press({ key: 'filter:open' })
  let text = textRender(await ui.drawn())
  expect(text).toMatch(/게시판 전체 목록 · 열림 1건 \(전체 33\)/)
  await ui.press({ key: 'filter:done' })
  text = textRender(await ui.drawn())
  expect(text).toMatch(/게시판 전체 목록 · 끝남 30건 \(전체 33\)/)
  await ui.press({ key: 'filter:qa' })
  text = textRender(await ui.drawn())
  expect(text).toMatch(/게시판 전체 목록 · qa \d+건 \(전체 33\)/)
  await ui.press({ key: 'filter:all' })
  // 50줄 칸에는 33건이 다 안 들어가 자체 넘기기가 생긴다
  text = textRender(await ui.drawn())
  expect(text).toMatch(/1–\d+ \/ 33(?!줄)/)
  const first = /(\d+)–(\d+) \/ (\d+)/.exec(text)
  await ui.press({ key: 'list:down' })
  text = textRender(await ui.drawn())
  const second = /(\d+)–(\d+) \/ (\d+)/.exec(text)
  expect(Number(second?.[1]) > Number(first?.[1])).toBe(true)
  await ui.press({ key: 'list:toggle' })
  text = textRender(await ui.drawn())
  expect(text).toMatch(/▸ 게시판 전체 목록/)
  expect(text.includes('오늘 12/1')).toBe(false)

  const answer = await $.command.run(cmd('done'))
  expect(answer.isTextDisplayOnly).toBe(true)
  expect(answer.context).toBeUndefined()
  text = textRender(await ui.drawn())
  expect(text).toMatch(/▾ 게시판 전체 목록 · 끝남 30건/)
  await ui.unmount()
})

test('/board down·up으로 전체 목록 창을 넘긴다(바퀴 대신 쓸 수 있는 길)', async ($, on) => {
  const { clock } = world(on, BOARD_TEXT)
  await boot($, clock)
  const ui = await $.ui.mount({ ...PANE(80, 50), surface: 'terminal' })
  const at = async () => Number(/(\d+)–(\d+) \/ (\d+)/.exec(textRender(await ui.drawn()))?.[1])
  expect(await at()).toBe(1)
  await $.command.run(cmd('down'))
  const down = await at()
  expect(down > 1).toBe(true)
  await $.command.run(cmd('up'))
  expect(await at()).toBe(1)
  await $.command.run(cmd('fold'))
  expect(textRender(await ui.drawn())).toMatch(/▸ 게시판 전체 목록/)
  await ui.unmount()
})

test('부담: 게시판은 바뀌었을 때만 다시 읽고, herdr는 5초에 한 번 이하, 칸이 안 보이면 둘 다 쉰다', async ($, on) => {
  const { w, clock } = world(on, BOARD_TEXT)
  await boot($, clock)
  const boardReads = () => w.calls.read.filter(p => p.endsWith('board.jsonl')).length
  expect(boardReads()).toBe(1)
  const herdr0 = w.calls.herdr
  await clock.advance(10_000)
  expect(boardReads()).toBe(1)
  expect(w.calls.herdr - herdr0 <= 2).toBe(true)
  append(w, { op: 'update', id: 'C-261130-12', at: '2026-12-01T10:30:00+09:00', by: 'infra', status: 'doing' })
  await clock.advance(2000)
  expect(boardReads()).toBe(2)
  w.paneShown = false
  const reads = boardReads()
  const herdr1 = w.calls.herdr
  append(w, { op: 'update', id: 'C-261130-12', at: '2026-12-01T10:31:00+09:00', by: 'infra', note: 'x' })
  await clock.advance(20_000)
  expect(boardReads()).toBe(reads)
  expect(w.calls.herdr).toBe(herdr1)
})

test('herdr가 실패하면 조용히 마지막 값을 둔다', async ($, on) => {
  const { w, clock } = world(on, BOARD_TEXT)
  w.herdr.stdout = JSON.stringify({ result: { agents: [{ name: 'impl-main-24', agent_status: 'working' }] } })
  await boot($, clock)
  let ui = await $.ui.mount({ ...PANE(), surface: 'terminal' })
  expect(textRender(await ui.drawn())).toMatch(/● impl/)
  await ui.unmount()
  w.herdr.isBroken = true
  await clock.advance(12_000)
  ui = await $.ui.mount({ ...PANE(), surface: 'terminal' })
  expect(textRender(await ui.drawn())).toMatch(/● impl/)
  await ui.unmount()
})

test('게시판이 없는 폴더에서는 탭을 띄우지 않고 명령도 등록하지 않는다', async ($, on) => {
  const { w, clock } = world(on, '', { withBoard: false })
  await boot($, clock, '/somewhere/else')
  expect(w.calls.open).toBe(0)
  expect(w.calls.register).toEqual([])
  expect(w.calls.herdr).toBe(0)
  const ui = await $.ui.mount({ ...PANE(), surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /게시판 없음/ }))?.text).toMatch(/게시판 없음/)
  await ui.unmount()
})

test('하위 폴더에서 연 세션도 위로 올라가 게시판을 찾는다', async ($, on) => {
  const { w, clock } = world(on, BOARD_TEXT)
  await boot($, clock, `${ROOT}/.research/build`)
  expect(w.calls.open).toBe(1)
})

test('좁은 칸(40칸, 실제 우측 칸 폭)에서도 요청 점과 마지막 점은 남고 목록·막대가 그려진다', async ($, on) => {
  const { clock } = world(on, BOARD_TEXT)
  await boot($, clock)
  const ui = await $.ui.mount({ ...PANE(40, 48), surface: 'terminal' })
  const text = textRender(await ui.drawn())
  expect(text).toMatch(/● 요청.*…\+8.*◉ 메모.*◌ 끝/)
  expect(text).toMatch(/● 요청.*◉ 진행.*◌ 끝/)
  expect(text).toMatch(/▾ 전체 33건/)
  expect(text).toMatch(/역할별 처리 현황/)
  expect(text).toMatch(/infra .*진행 1 · 열림 1 · 끝 0/)
  await ui.press({ key: 'filter:done' })
  expect(textRender(await ui.drawn())).toMatch(/▾ 끝남 30건/)
  await ui.unmount()
})

test('렌더 덤프(결과 파일용)', async ($, on) => {
  const { clock } = world(on, BOARD_TEXT)
  await boot($, clock)
  const ui = await $.ui.mount({ ...PANE(86, 64), surface: 'terminal' })
  const text = textRender(await ui.drawn())
  console.log(`\n=== RENDER 86x64 ===\n${text}\n=== END ===`)
  await ui.unmount()
})

test('목록 위치는 항목 기준: 날짜 구분 줄을 세지 않고, 날짜 줄만 든 창도 처리한다', async () => {
  const day = { kind: 'day' }
  const it = { kind: 'item' }
  const rows = [day, it, it, day, it]
  expect(listPosition(rows, 0, 3)).toBe('1–2 / 3')
  expect(listPosition(rows, 0, 5)).toBe('1–3 / 3')
  expect(listPosition(rows, 3, 1)).toBe('2 / 3')
  expect(listPosition(rows, 3, 2)).toBe('3–3 / 3')
  expect(listPosition(rows, 2, 2)).toBe('2–2 / 3')
  expect(listPosition([], 0, 5)).toBe('0 / 0')
})

test('목록 머리는 빗금 없이, 칸 폭에 맞춰 줄인다(오른쪽 위치 표시와 한 줄)', async () => {
  expect(listHead('all', 36, 36, 80)).toBe('게시판 전체 목록 · 36건')
  expect(listHead('all', 36, 36, 40)).toBe('전체 36건')
  expect(listHead('done', 34, 36, 80)).toBe('게시판 전체 목록 · 끝남 34건 (전체 36)')
  expect(listHead('done', 34, 36, 60)).toBe('전체 목록 · 끝남 34건')
  expect(listHead('qa', 25, 36, 40)).toBe('qa 25건')
  for (const cols of [40, 60, 72, 80]) for (const f of ['all', 'done', 'infra'] as const) {
    // "l: ▾ " + 머리 + 사이 1 + "99–99 / 99" + " k: ▲ j: ▼"
    expect(5 + cellWidth(listHead(f, 99, 99, cols)) + 1 + 10 + 10 <= cols, `${f} ${cols}`).toBe(true)
  }
})

test('게시판 자료: 목록 머리의 건수와 위치 표시의 전체 수가 같고, 끝까지 넘기면 끝 번호 = 전체 수', async ($, on) => {
  const { clock } = world(on, BOARD_TEXT)
  await boot($, clock)
  const ui = await $.ui.mount({ ...PANE(80, 50), surface: 'terminal' })
  const pos = async () => {
    const text = textRender(await ui.drawn())
    const head = /목록 · (\d+)건/.exec(text)
    const m = /(\d+)–(\d+) \/ (\d+)/.exec(text)
    return { count: Number(head?.[1]), first: Number(m?.[1]), last: Number(m?.[2]), total: Number(m?.[3]) }
  }
  let p = await pos()
  expect(p.total).toBe(p.count)
  expect(p.total).toBe(33)
  expect(p.first).toBe(1)
  for (let n = 0; n < 8; n++) await ui.press({ key: 'list:down' })
  p = await pos()
  expect(p.last).toBe(33)
  // 거르면 거른 항목 수 기준
  await ui.press({ key: 'filter:done' })
  for (let n = 0; n < 8; n++) await ui.press({ key: 'list:down' })
  const text = textRender(await ui.drawn())
  expect(text).toMatch(/게시판 전체 목록 · 끝남 30건 \(전체 33\)/)
  expect(text).toMatch(/–30 \/ 30/)
  await ui.unmount()
})

test('거르기 칩 줄 수는 엔진의 plain Button 꼴대로 센다: 칩 `N: 이름`, 고른 칩 `N: [이름]`, 단축키 없는 칩은 이름만, 칩 사이 한 칸', async () => {
  const five = filtersFor(collabConfig().roles)
  expect(chipRowsFor(75, 'all', five), '기본 다섯 역할: 칩 아홉 개가 75칸에 한 줄').toBe(1)
  expect(chipRowsFor(74, 'all', five)).toBe(2)
  expect(chipRowsFor(75, 'pm', five), '고른 칩의 [ ]는 어느 칩이든 2칸').toBe(1)
  expect(chipRowsFor(40, 'all', five), '40칸: 전체~끝남 / impl~infra / pm').toBe(3)
  expect(chipRowsFor(30, 'all', five)).toBe(3)
  const ten = filtersFor([...collabConfig().roles, 'design', 'ops', 'data', 'docs', 'sec'])
  expect(ten.filter(f => f.hotkey === undefined).map(f => f.id), '단축키는 9까지').toEqual(['design', 'ops', 'data', 'docs', 'sec'])
  expect(chipRowsFor(100, 'all', ten), '단축키 없는 칩은 `N: ` 없이 이름만').toBe(1)
  expect(chipRowsFor(99, 'all', ten)).toBe(2)
})
