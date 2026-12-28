import { shallowMount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { h } from 'vue'
import { expect, it } from 'vitest'
import type { Campaign, ExpeditionContent, Run } from '@arcadia-eternity/expedition'
import { Element, type PlayerMessage, type playerId, type petId, type speciesId } from '@arcadia-eternity/const'
import DoublesStatus from '@/components/battle/DoublesStatus.vue'
import Interlude from '../Interlude.vue'
import ItemIcon from '../ItemIcon.vue'

it('keeps the remaining battles and artwork of each active nectar together as others expire', async () => {
  const campaign = (nectars?: Run['nectars']) =>
    ({ run: { phase: { kind: 'road' }, wins: 12, wildDoubles: 1, nectars } }) as Campaign
  const view = shallowMount(Interlude, {
    props: {
      campaign: campaign({ sweet: 1, honey: 3, gardenia: 9 }),
      content: {} as ExpeditionContent,
      busy: false,
    },
  })
  const active = () =>
    view.findAll('.nectar').map(timer => [timer.text(), timer.getComponent(ItemIcon).props('icon').asset])
  expect(active()).toEqual([
    ['香甜花蜜 · 剩 1 战', 'items-nectar-sweet'],
    ['蜜糖花蜜 · 剩 3 战', 'items-nectar-honey'],
    ['栀子花蜜 · 剩 9 战', 'items-nectar-gardenia'],
  ])
  await view.setProps({ campaign: campaign({ honey: 2, gardenia: 8 }) })
  expect(active()).toEqual([
    ['蜜糖花蜜 · 剩 2 战', 'items-nectar-honey'],
    ['栀子花蜜 · 剩 8 战', 'items-nectar-gardenia'],
  ])
  await view.setProps({ campaign: campaign() })
  expect(active()).toEqual([])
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
