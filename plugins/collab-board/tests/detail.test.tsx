import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { cellWidth, fold } from '../hooks/board'
import { parseConfig } from '../hooks/config'
import { detailLines } from '../hooks/view'
import { BOARD_TEXT, CONFIG_TEXT } from './fixtures'
import { PANE, ROOT, append, textRender, world } from './kit'

const cmd = (args: string) => ({ command: 'board', args, origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 200 } }) as const
const squash = (t: string) => t.replace(/\s+/g, '')
const ITEM = 'C-261130-13'
const item = fold(BOARD_TEXT, parseConfig(CONFIG_TEXT)).items.find(i => i.id === ITEM)

async function boot($: Engine, clock: { settle: () => Promise<void> }) {
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
}

test('상세 줄: 머리·원문 제목·메모 전부 시간 순(날짜 포함)·상태 바뀜·링크가 잘림 없이 칸 폭 안에 든다', async () => {
  expect(item).toBeDefined()
  if (item === undefined) return
  for (const cols of [40, 86]) {
    const lines = detailLines(item, cols)
    const text = lines.map(l => l.map(p => p.t).join('')).join('\n')
    for (const l of lines) expect(cellWidth(l.map(p => p.t).join('')) <= cols, l.map(p => p.t).join('')).toBe(true)
    expect(text).toMatch(/^C-261130-13 {2}진행 중/)
    expect(text).toMatch(/qa → impl · 알림/)
    expect(text).toMatch(/만든 시각 11\/30 15:31/)
    // 제목은 꼬리표째 원문 그대로
    expect(squash(text).includes(squash(item.title))).toBe(true)
    // 메모 전부, 시간 순
    let at = -1
    for (const s of item.steps.slice(1)) {
      if (s.note === undefined) continue
      const found = squash(text).indexOf(squash(s.note))
      expect(found > at, `메모가 빠지거나 순서가 틀림: ${s.note.slice(0, 30)}`).toBe(true)
      at = found
    }
    expect(text).toMatch(/11\/30 15:33 impl → 진행/)
    expect(text).toMatch(/12\/1 9:51|12\/1 09:51/)
    for (const l of item.links) expect(squash(text).includes(squash(l))).toBe(true)
  }
})

test('목록 줄·카드·최근 끝난 일 줄을 누르면 그 항목 상세로, "← 목록"이면 거르기·넘긴 자리 그대로 돌아온다', async ($, on) => {
  const { clock } = world(on, BOARD_TEXT)
  await boot($, clock)
  const ui = await $.ui.mount({ ...PANE(80, 50), surface: 'terminal' })
  await ui.press({ key: 'filter:done' })
  await ui.press({ key: 'list:down' })
  const before = textRender(await ui.drawn())
  const range = /\d+–\d+ \/ \d+/.exec(before)?.[0]
  expect(range).toBeDefined()

  const rows = (await ui.findAll({ type: 'Button' })).map(b => b.key ?? '').filter(k => k.startsWith('open:list:'))
  const pick = rows[2] ?? ''
  const id = pick.slice('open:list:'.length)
  expect(id).toMatch(/^C-\d{6}-\d+$/)
  await ui.press({ key: pick })
  let text = textRender(await ui.drawn())
  expect(text).toMatch(/← 목록/)
  expect(text.includes(`${id}  끝남`)).toBe(true)
  expect(text.includes('역할별 처리 현황')).toBe(false)
  await ui.press({ key: 'detail:back' })
  text = textRender(await ui.drawn())
  expect(text).toMatch(/4: \[끝남\]|\[끝남\]/)
  expect(text.includes(range ?? '?')).toBe(true)

  await ui.press({ key: 'open:card:C-261130-12' })
  expect(textRender(await ui.drawn())).toMatch(/C-261130-12 {2}열림/)
  await ui.press({ key: 'detail:back' })
  await ui.press({ key: 'open:card:C-261130-12:t0' })
  expect(textRender(await ui.drawn())).toMatch(/C-261130-12 {2}열림/)
  await ui.press({ key: 'detail:back' })
  await ui.press({ key: 'open:done:C-261130-11' })
  expect(textRender(await ui.drawn())).toMatch(/C-261130-11 {2}끝남/)
  await ui.unmount()
})

test('/board <번호>로 열고 /board back으로 돌아오며, 없는 번호는 한 줄 안내', async ($, on) => {
  const { clock } = world(on, BOARD_TEXT)
  await boot($, clock)
  const ui = await $.ui.mount({ ...PANE(80, 50), surface: 'terminal' })
  const answer = await $.command.run(cmd('c-261130-13'))
  expect(answer.isTextDisplayOnly).toBe(true)
  expect(answer.context).toBeUndefined()
  expect(textRender(await ui.drawn())).toMatch(/C-261130-13 {2}진행 중/)
  await $.command.run(cmd('back'))
  expect(textRender(await ui.drawn())).toMatch(/역할별 처리 현황/)
  await $.command.run(cmd('C-999999-01'))
  expect(textRender(await ui.drawn())).toMatch(/C-999999-01 항목이 게시판에 없어요/)
  // 거르기 명령은 상세를 닫고 목록으로
  await $.command.run(cmd('qa'))
  expect(textRender(await ui.drawn())).toMatch(/\[qa\]/)
  await ui.unmount()
})

test('상세가 칸보다 길면 칸 안에서 넘긴다(▼ 단추·/board down), 넘친 줄 없이 칸 높이에 맞춘다', async ($, on) => {
  const { clock } = world(on, BOARD_TEXT)
  await boot($, clock)
  const ui = await $.ui.mount({ ...PANE(40, 20), surface: 'terminal' })
  await ui.press({ key: 'open:list:C-261130-13' })
  let text = textRender(await ui.drawn())
  expect(text.split('\n').length <= 20).toBe(true)
  const first = /(\d+)–(\d+) \/ (\d+)줄/.exec(text)
  expect(first?.[1]).toBe('1')
  await ui.press({ key: 'detail:down' })
  text = textRender(await ui.drawn())
  expect(Number(/(\d+)–(\d+) \/ (\d+)줄/.exec(text)?.[1]) > 1).toBe(true)
  await $.command.run(cmd('up'))
  expect(/(\d+)–(\d+) \/ (\d+)줄/.exec(textRender(await ui.drawn()))?.[1]).toBe('1')
  await $.command.run(cmd('down'))
  await $.command.run(cmd('down'))
  await $.command.run(cmd('down'))
  await $.command.run(cmd('down'))
  await $.command.run(cmd('down'))
  text = textRender(await ui.drawn())
  const last = /(\d+)–(\d+) \/ (\d+)줄/.exec(text)
  expect(last?.[2]).toBe(last?.[3])
  await ui.unmount()
})

test('게시판에 메모가 붙으면 열려 있는 상세 화면에 반영된다', async ($, on) => {
  const { w, clock } = world(on, BOARD_TEXT)
  await boot($, clock)
  const ui = await $.ui.mount({ ...PANE(80, 70), surface: 'terminal' })
  await $.command.run(cmd('C-261130-12'))
  expect(textRender(await ui.drawn())).toMatch(/C-261130-12 {2}열림/)
  append(w, { op: 'update', id: 'C-261130-12', at: '2026-12-01T10:40:00+09:00', by: 'infra', status: 'doing', note: '새 메모: 안내 다시 보는 중', links: ['docs/ops/x.md'] })
  await clock.advance(2000)
  const text = textRender(await ui.drawn())
  expect(text).toMatch(/C-261130-12 {2}진행 중/)
  expect(text).toMatch(/12\/1 10:40 infra → 진행/)
  expect(text).toMatch(/새 메모: 안내 다시 보는 중/)
  expect(text).toMatch(/docs\/ops\/x\.md/)
  await ui.unmount()
})
