import { shallowMount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { expect, it } from 'vitest'
import type { ExpeditionContent, Journey } from '@arcadia-eternity/expedition'
import MarketDock from '../MarketDock.vue'

it('keeps a gem’s usage limit alongside the stat preview when only one move is eligible', () => {
  const item = {
    id: 'aim.overload',
    title: '定向过载宝石',
    detail: '本招每战限用一次',
    category: 'gem',
    rarity: 'mythic',
    targets: () => ['lead/strike'],
    gem: {
      family: 'overload',
      preview: (_member: unknown, _move: string, add: boolean) => ({ power: add ? 120 : 60 }),
    },
  }
  const content = {
    revision: 'test',
    index: { marks: [] },
    rewards: { item: () => item, findItem: () => item, price: () => 100 },
  } as unknown as ExpeditionContent
  const current = {
    run: {
      seed: 'test',
      serial: 1,
      wins: 36,
      coins: 100,
      team: [{ id: 'lead', name: '迪兰' }],
      phase: {
        kind: 'reward',
        merchant: true,
        sequence: 0,
        offers: { free: [], shelf: [item.id], sold: [], bound: {}, choices: { [item.id]: item.targets() } },
      },
    },
  } as unknown as Journey
  const view = shallowMount(MarketDock, {
    props: { content, current },
    global: {
      plugins: [createPinia()],
      stubs: { ElTooltip: { props: ['content'], template: '<div>{{ content }}</div>' } },
    },
  })
  expect(view.text()).toContain(item.detail)
  expect(view.text()).toContain('威力 60 → 120')
  view.unmount()
})
