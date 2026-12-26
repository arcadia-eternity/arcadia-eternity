import { shallowMount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { Gender } from '@arcadia-eternity/const'
import type { ExpeditionContent, Journey } from '@arcadia-eternity/expedition'
import RoadDock from '../RoadDock.vue'

vi.mock('@/stores/gameData', () => ({
  useGameDataStore: () => ({ getSpecies: () => undefined, getNature: () => undefined }),
}))
vi.mock('@arcadia-eternity/expedition', async original => ({
  ...(await original<typeof import('@arcadia-eternity/expedition')>()),
  roadWindow: (_: unknown, { run }: Journey) => {
    const revealEnemies = !!run.relics?.scanner
    return {
      revealEnemies,
      forecast: {},
      offers: [
        {
          key: 'pair',
          region: '水脉氏族',
          stop: { kind: 'wild', region: 'water', location: '漩涡谷地', roster: ['甲', '乙'], level: 30 },
          ...(revealEnemies && {
            scan: [{ stat: 'hp', value: 4, improves: false }],
            secondScan: [{ stat: 'hp', value: 31, improves: true }],
          }),
        },
        {
          key: 'trainer',
          region: '草目氏族',
          stop: { kind: 'trainer', region: 'grass', location: '朽木桥', roster: ['丙', '丁'], level: 30 },
        },
      ],
    }
  },
}))

it('previews both wild opponents and both living openers without leaking opponents before a scan', async () => {
  const team = ['一', '二', '三', '四'].map((id, i) => ({ id, name: id, gender: Gender.Male, hp: i === 1 ? 0 : 1 }))
  const current = { run: { serial: 1, wins: 10, team } } as unknown as Journey
  const content = { world: { name: (id: string) => id } } as ExpeditionContent
  const view = shallowMount(RoadDock, { props: { content, current }, global: { stubs: { ExpeditionParty: false } } })
  const [pair, trainer] = view.findAll('.route-cards button')
  const leads = () => view.findAll('.party-strip button').map(button => button.text().includes('首发'))
  expect(pair.text()).toContain('双打')
  expect(trainer.text()).not.toContain('双打')
  await pair.trigger('click')
  expect(view.get('.path-details').text()).toContain('双打')
  expect(view.text()).not.toMatch(/[甲乙丙丁]|Lv\./)
  expect(view.findAll('.path-opponent')).toHaveLength(0)
  expect(leads()).toEqual([true, false, true, false])

  await view.setProps({ current: { ...current, run: { ...current.run, relics: { scanner: 1 } } } })
  expect(view.findAll('.path-opponent').map(node => node.attributes('species'))).toEqual(['甲', '乙'])
  expect(view.findAll('.scan').map(node => node.text())).toEqual(['甲体力4', '乙体力31↑'])
  await trainer.trigger('click')
  expect(leads()).toEqual([true, false, false, false])
  expect(view.findAll('.path-opponent')).toHaveLength(1)
  expect(view.findAll('.scan')).toHaveLength(0)
  view.unmount()
})
