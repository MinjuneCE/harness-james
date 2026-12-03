// pane-collab 프로젝트 설정(.loop/collab/config.json)을 읽는 쪽: 역할·계보·옛 이름·옛 줄 규칙.
import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { fold } from '../hooks/board'
import { collabConfig, parseConfig } from '../hooks/config'
import { wordsFor } from '../hooks/register'
import { filtersFor } from '../hooks/view'
import { BOARD_TEXT } from './fixtures'
import { CONFIG, PANE, ROOT, textRender, world } from './kit'

const cmd = (args: string) => ({ command: 'board', args, origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 200 } }) as const

async function boot($: Engine, clock: { settle: () => Promise<void> }) {
  await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
  await clock.settle()
}
const roleRows = (text: string) => text.slice(text.indexOf('역할별 처리 현황')).split('\n').slice(1).map(l => /^\S+\s+(\S+)/.exec(l)?.[1] ?? '')

test('설정이 없으면 기본값: 다섯 역할 모두 켜짐, 계보 scn은 scenarios, 옛 이름은 없음', async () => {
  const c = collabConfig()
  expect(c.roles).toEqual(['impl', 'qa', 'scenarios', 'infra', 'pm'])
  expect(c.lineages).toEqual({ impl: 'impl', qa: 'qa', scn: 'scenarios', infra: 'infra', pm: 'pm' })
  expect(c.names.scn).toBe('scenarios')
  expect(c.legacy).toEqual({})
  expect(c.error).toBeUndefined()
})

test('설정 덧씌우기: 역할 끄기·더하기, 계보, 옛 이름. 타입이 틀린 항목과 예약 이름은 건너뛴다', async () => {
  const c = collabConfig({
    _설명: 'x',
    roles: { pm: false, design: true, user: true, Bad: true, qa: 'off' },
    lineages: { dsg: 'design', zz: 'nobody' },
    oldLineages: { dev: 'impl', qa: 'infra' },
    roleAliases: { tester: 'qa', impl: 'qa', all: 'qa' },
  })
  expect(c.roles).toEqual(['impl', 'qa', 'scenarios', 'infra', 'design'])
  expect(c.lineages.dsg).toBe('design')
  expect(c.lineages.zz).toBeUndefined()
  expect(c.lineages.dev).toBe('impl')
  expect(c.lineages.qa).toBe('qa')
  expect([c.names.tester, c.names.impl, c.names.all, c.names.dsg]).toEqual(['qa', 'impl', undefined, 'design'])
  const broken = parseConfig('{ not json')
  expect(broken.roles).toEqual(collabConfig().roles)
  expect(typeof broken.error).toBe('string')
  expect(parseConfig('[]').error).toBe('not a JSON object')
})

test('옛 줄(project 칸 없음)은 설정 legacyProjects로 나눈다: ids → commonKinds → ranges → common', async () => {
  const lines = [
    { op: 'add', id: 'C-261101-01', at: '2026-11-01T09:00:00+09:00', from: 'qa', to: 'impl', kind: 'defect', title: 'a' },
    { op: 'add', id: 'C-261113-03', at: '2026-11-13T09:00:00+09:00', from: 'qa', to: 'impl', kind: 'defect', title: 'b' },
    { op: 'add', id: 'C-261115-01', at: '2026-11-15T09:00:00+09:00', from: 'qa', to: 'impl', kind: 'handover', title: 'c' },
    { op: 'add', id: 'C-261115-02', at: '2026-11-15T09:00:00+09:00', from: 'qa', to: 'impl', kind: 'defect', title: 'd' },
    { op: 'add', id: 'C-261120-01', at: '2026-11-20T09:00:00+09:00', from: 'qa', to: 'impl', kind: 'defect', title: 'e' },
  ]
    .map(l => JSON.stringify(l))
    .join('\n')
  const c = collabConfig({
    legacyProjects: {
      commonKinds: ['handover'],
      ranges: [
        { through: 'C-261110-99', project: 'billing' },
        { through: 'C-261119-99', project: 'profile-page' },
        { through: 'nope', project: 'x' },
      ],
      ids: { 'C-261113-03': 'billing', bad: 'x' },
    },
  })
  expect(c.legacy.ranges?.length).toBe(2)
  expect(fold(lines, c).items.map(i => i.project)).toEqual(['billing', 'billing', 'common', 'profile-page', 'common'])
  expect(fold(lines).items.every(i => i.project === 'common')).toBe(true)
})

test('거르기 칩·/board 낱말은 켜진 역할에서: 단축키는 9까지, 계보 이름(scn)으로도 거른다', async () => {
  const many = collabConfig({ roles: { a1: true, a2: true, a3: true, 'a-very-long-role-name': true } })
  const chips = filtersFor(many.roles)
  expect(chips.map(f => f.hotkey ?? '-')).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '-', '-', '-', '-'])
  expect(chips[chips.length - 1]?.label).toBe('a-very-lo…')
  const words = wordsFor(collabConfig({ roles: { pm: false } }))
  expect([words.scn, words.scenarios, words.pm, words['전체']]).toEqual(['scenarios', 'scenarios', undefined, 'all'])
})

test('설정 파일이 없는 작업 공간: 역할별 처리 현황에 다섯 역할, /board scn이 scenarios로 거른다', async ($, on) => {
  const { clock } = world(on, BOARD_TEXT, { config: null })
  await boot($, clock)
  const ui = await $.ui.mount({ ...PANE(80, 70), surface: 'terminal' })
  let text = textRender(await ui.drawn())
  expect(roleRows(text)).toEqual(['impl', 'qa', 'scenarios', 'infra', 'pm'])
  await $.command.run(cmd('scn'))
  text = textRender(await ui.drawn())
  expect(text).toMatch(/\[scenarios\]/)
  expect(text).toMatch(/게시판 전체 목록 · scenarios 0건 \(전체 33\)/)
  await ui.unmount()
})

test('설정이 바뀌면 다시 읽어 역할을 빼고, 깨진 설정은 기본값으로 돈다', async ($, on) => {
  const { w, clock } = world(on, BOARD_TEXT)
  await boot($, clock)
  let ui = await $.ui.mount({ ...PANE(80, 70), surface: 'terminal' })
  expect(roleRows(textRender(await ui.drawn()))).toEqual(['impl', 'qa', 'scenarios', 'infra'])
  await ui.unmount()
  w.files.set(CONFIG, { text: JSON.stringify({ roles: { pm: false, scenarios: false } }), mtimeMs: 5 })
  await clock.advance(2000)
  ui = await $.ui.mount({ ...PANE(80, 70), surface: 'terminal' })
  expect(roleRows(textRender(await ui.drawn()))).toEqual(['impl', 'qa', 'infra'])
  await ui.unmount()
  w.files.set(CONFIG, { text: '{ broken', mtimeMs: 6 })
  await clock.advance(2000)
  ui = await $.ui.mount({ ...PANE(80, 70), surface: 'terminal' })
  const text = textRender(await ui.drawn())
  expect(roleRows(text)).toEqual(['impl', 'qa', 'scenarios', 'infra', 'pm'])
  expect(text).toMatch(/게시판 전체 목록 · 33건/)
  await ui.unmount()
})
