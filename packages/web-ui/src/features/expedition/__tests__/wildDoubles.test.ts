import { shallowMount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { h } from 'vue'
import { expect, it } from 'vitest'
import { standardRewards, type Campaign, type ExpeditionContent, type Run } from '@arcadia-eternity/expedition'
import { Element, type PlayerMessage, type playerId, type petId, type speciesId } from '@arcadia-eternity/const'
import DoublesStatus from '@/components/battle/DoublesStatus.vue'
import Interlude from '../Interlude.vue'
import ItemIcon from '../ItemIcon.vue'

const campaign = (modifiers: Run['modifiers']) =>
  ({ run: { phase: { kind: 'road' }, wins: 12, wildDoubles: 1, modifiers } }) as Campaign
const content = { rewards: standardRewards } as ExpeditionContent

it('keeps the remaining battles and artwork of each active nectar together as others expire', async () => {
  const view = shallowMount(Interlude, {
    props: {
      campaign: campaign({ relics: {}, 'nectar.sweet': 1, 'nectar.honey': 3, 'nectar.gardenia': 9 }),
      content,
      busy: false,
    },
  })
  const active = () =>
    view
      .findAll('.modifier')
      .map(timer => [timer.get('strong').text(), timer.getComponent(ItemIcon).props('icon').asset])
  expect(active()).toEqual([
    ['香甜花蜜 · 剩余 1 场', 'items-nectar-sweet'],
    ['蜜糖花蜜 · 剩余 3 场', 'items-nectar-honey'],
    ['栀子花蜜 · 剩余 9 场', 'items-nectar-gardenia'],
  ])
  await view.setProps({ campaign: campaign({ relics: {}, 'nectar.honey': 2, 'nectar.gardenia': 8 }) })
  expect(active()).toEqual([
    ['蜜糖花蜜 · 剩余 2 场', 'items-nectar-honey'],
    ['栀子花蜜 · 剩余 8 场', 'items-nectar-gardenia'],
  ])
  await view.setProps({ campaign: campaign({ relics: {} }) })
  expect(active()).toEqual([])
  view.unmount()
})

it('shows each opening rage effect independently and keeps team relics out of the temporary effects', async () => {
  const modifiers = { relics: { battery: 2 }, 'potion.rage': 2, rally: true, fatigue: true } as const
  const view = shallowMount(Interlude, { props: { campaign: campaign(modifiers), content, busy: false } })
  const active = () =>
    view
      .findAll('.modifier small')
      .map(row => row.text())
      .sort()
  expect(active()).toEqual(['开场怒气 +30', '开场怒气 +30', '开场怒气 −15'])
  const potion = () => view.findAll('.modifier').find(row => row.text().includes('高级怒气药剂'))!
  expect(potion().getComponent(ItemIcon).props('icon').asset).toBe('items-200023')
  expect(potion().get('strong').text()).toBe('高级怒气药剂 · 剩余 2 场')
  await view.setProps({ campaign: campaign({ relics: modifiers.relics, 'potion.rage': 1 }) })
  expect(active()).toEqual(['开场怒气 +30'])
  expect(potion().get('strong').text()).toBe('高级怒气药剂 · 剩余 1 场')
  view.unmount()
})

it('labels a pending scout report separately from an opening mark', async () => {
  const view = shallowMount(Interlude, {
    props: { campaign: campaign({ relics: {}, tailwind: true, scout: 30 }), content, busy: false },
  })
  const [wind, report] = view.findAll('.modifier')
  expect(wind.get('strong').text()).toBe('顺风 · 剩余 1 场')
  expect(wind.get('small').text()).toBe('首发速度 +1 级')
  expect(wind.getComponent(ItemIcon).props('icon').asset).toBe('items-400207')
  expect(report.get('strong').text()).toBe('侦察 · 下一区域')
  expect(report.getComponent(ItemIcon).props('icon').asset).toBe('items-401023')
  const entered = campaign({ relics: {}, scout: 30 })
  entered.run!.wins = 20
  await view.setProps({ campaign: entered })
  expect(view.findAll('.modifier')).toHaveLength(1)
  expect(view.get('.modifier strong').text()).toBe('侦察 · 本区')
  view.unmount()
})

it('keeps the captured-family badge on the right opponent when it takes the front', async () => {
  const team = ['new', 'known'].map(id => ({
    id: id as petId,
    name: id,
    speciesID: id as speciesId,
    element: Element.Water,
    level: 30,
    isUnknown: false,
    marks: [],
    currentHp: 50,
    maxHp: 50,
  }))
  const player = (ids: string[]): PlayerMessage => ({
    name: '野生精灵',
    id: 'enemy' as playerId,
    team,
    teamAlives: ids.length,
    activePet: ids[0] as petId,
    activePets: ids.map(id => ({ id: id as petId, rage: 20, maxRage: 100 })),
    rage: 20,
    maxRage: 100,
  })
  const view = shallowMount(DoublesStatus, {
    props: { player: player(['new', 'known']), side: 'right' },
    global: { plugins: [createPinia()] },
    slots: {
      'portrait-badge': ({ pet }) => (pet.speciesID === 'known' ? h('span', '已捕捉') : undefined),
    },
  })
  expect(view.get('[data-fighter="new"]').text()).not.toContain('已捕捉')
  expect(view.get('[data-fighter="known"].partner').text()).toContain('已捕捉')
  await view.setProps({ player: player(['known']) })
  expect(view.findAll('.fighter')).toHaveLength(1)
  expect(view.get('.fighter:not(.partner)').text()).toContain('已捕捉')
  view.unmount()
})
