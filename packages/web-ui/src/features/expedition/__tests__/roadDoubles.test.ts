import { shallowMount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { Gender } from '@arcadia-eternity/const'
import { standardRewards, type ExpeditionContent, type Journey } from '@arcadia-eternity/expedition'
import RoadDock from '../RoadDock.vue'
import BattleLineup from '../BattleLineup.vue'

vi.mock('@/stores/gameData', () => ({
  useGameDataStore: () => ({ getSpecies: () => undefined, getNature: () => undefined }),
}))
vi.mock('@arcadia-eternity/expedition', async original => ({
  ...(await original<typeof import('@arcadia-eternity/expedition')>()),
  roadWindow: (_: unknown, { run }: Journey) => {
    const revealEnemies = standardRewards.benefits(run).scan
    return {
      revealEnemies,
      forecast: {},
      offers: [
        {
          key: 'pair',
          region: '水脉氏族',
          stop: { kind: 'wild', region: 'water', location: '漩涡谷地', roster: ['甲', '乙'], level: 30 },
          ...(revealEnemies && {
            scan: [{ stat: 'hp', value: 4, best: undefined, improves: false }],
            secondScan: [
              { stat: 'hp', value: 31, best: 0, improves: true },
              { stat: 'atk', value: 20, best: 20, improves: false },
            ],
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
  const current = { run: { serial: 1, wins: 10, team, modifiers: { relics: {} } } } as unknown as Journey
  const content = { world: { name: (id: string) => id } } as ExpeditionContent
  const view = shallowMount(RoadDock, {
    props: { content, current },
    global: { stubs: { ExpeditionParty: false, RoutePreview: false } },
  })
  const [pair, trainer] = view.findAll('.route-cards button')
  const leads = () => view.findAll('.party-strip button').map(button => button.text().includes('首发'))
  expect(pair.text()).toContain('双打')
  expect(trainer.text()).not.toContain('双打')
  await pair.trigger('click')
  expect(view.get('.path-details').text()).toContain('双打')
  expect(view.text()).not.toMatch(/[甲乙丙丁]|Lv\./)
  expect(view.findAll('.path-opponent')).toHaveLength(0)
  expect(leads()).toEqual([true, false, true, false])

  await view.setProps({ current: { ...current, run: standardRewards.grantRelic(current.run, 'scanner') } })
  expect(view.findAll('.path-opponent').map(node => node.attributes('species'))).toEqual(['甲', '乙'])
  expect(view.findAll('.scan').map(node => node.text())).toEqual(['甲未收藏体力4', '乙体力31↑物攻20'])
  expect(view.findAll('.scan .improved').map(node => node.text())).toEqual(['体力31↑'])
  expect(view.get('.scan .improved').attributes('title')).toBe('收藏最高 0')
  await trainer.trigger('click')
  expect(leads()).toEqual([true, false, false, false])
  expect(view.findAll('.path-opponent')).toHaveLength(1)
  expect(view.findAll('.scan')).toHaveLength(0)
  view.unmount()
})

it('keeps the required opener in front while choosing its doubles partner', async () => {
  const team = ['迪兰', '休咻', '伊鲁达'].map(name => ({ name, id: name, level: 40, hp: 1 }))
  const view = shallowMount(BattleLineup, {
    props: {
      run: { team } as unknown as Journey['run'],
      lineup: { fixedLead: '伊鲁达', starters: 2, limit: 2 },
      backLabel: '返回',
    },
    global: { stubs: { PartyPosition: false, SeerSelect: false } },
  })
  const rows = view.findAll('li')
  expect(rows[0].text()).toMatch(/伊鲁达.*固定首发/)
  expect(rows[0].find('select').exists()).toBe(false)
  expect(rows[2].findAll('option').map(o => o.text())).toEqual(['第 2 位', '第 3 位'])
  await rows[2].get('select').setValue('1')
  await view.get('.go').trigger('click')
  expect(view.emitted('confirm')).toEqual([[['伊鲁达', '休咻']]])
  expect(team.map(m => m.name)).toEqual(['迪兰', '休咻', '伊鲁达'])
})
