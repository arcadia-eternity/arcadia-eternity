import { shallowMount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { markRaw } from 'vue'
import { expect, it } from 'vitest'
import {
  marketWindow,
  moveMember,
  registerRewards,
  standardEconomy,
  standardRewards,
  type ExpeditionContent,
  type Journey,
} from '@arcadia-eternity/expedition'
import Interlude from '../Interlude.vue'
import MarketDock from '../MarketDock.vue'
import RoadDock from '../RoadDock.vue'

it('shows the same recipient after reordering and counts a skip only when leaving for an event', async () => {
  const rewards = registerRewards({
    ...standardEconomy,
    relics: [],
    items: [
      {
        id: 'training.level',
        category: 'training',
        title: '训练',
        rarity: 'common',
        bind: { mode: 'single', group: target => target, accepts: () => true },
        targets: run => run.team.map(member => member.id),
        apply: state => state,
      },
    ],
  })
  const content = markRaw({
    revision: 'test',
    index: { marks: [] },
    companions: { benefits: () => ({}) },
    rewards,
  } as unknown as ExpeditionContent)
  const campaign = markRaw({
    run: {
      seed: 'first',
      serial: 1,
      wins: 1,
      coins: 400,
      modifiers: { relics: {} },
      lead: 'first',
      team: [
        { id: 'first', name: '迪兰' },
        { id: 'second', name: '休咻' },
      ],
      phase: { kind: 'reward', round: 0, sequence: 0 },
    },
  } as unknown as Journey)
  const view = shallowMount(Interlude, {
    props: { content, campaign, busy: false },
    global: {
      plugins: [createPinia()],
      stubs: { MarketDock: false, RewardCard: false, ElTooltip: { template: '<div><slot /></div>' } },
    },
  })
  const target = () => view.get('[data-source="free"] small').text()
  const road = () => view.getComponent(RoadDock)
  const next = () => view.emitted<[Journey]>('change')!.at(-1)![0]
  const name = target()
  expect(['迪兰', '休咻']).toContain(name)
  for (let i = 0; i < 2; i++) {
    const preview = road().props('current')
    road().vm.$emit('change', { ...preview, run: moveMember(preview.run, preview.run.lead, 1) })
    expect(next().run.statistics?.choices).toBeUndefined()
    expect(next().run.coins).toBe(400)
    await view.setProps({ campaign: markRaw(structuredClone(next())) })
    expect(target()).toBe(name)
  }
  road().vm.$emit('leaveSupply')
  expect(next().run.phase.kind).toBe('road')
  expect(next().run.statistics?.choices).toEqual({ 'training.level': { shown: 1, picked: 0 } })
  view.unmount()
})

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
      preview: (_member: unknown, _move: string, add: boolean) => ({ power: add ? 120 : 60, rage: add ? 29 : 37 }),
    },
  }
  const content = {
    revision: 'test',
    index: { marks: [] },
    rewards: { item: () => item, findItem: () => item, price: () => 100, benefits: standardRewards.benefits },
  } as unknown as ExpeditionContent
  const current = {
    run: {
      seed: 'test',
      serial: 1,
      wins: 36,
      coins: 100,
      modifiers: { relics: { 'infinite-ring': 1 } },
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
    props: { content, market: marketWindow(content, current) },
    global: {
      plugins: [createPinia()],
      stubs: { ElTooltip: { props: ['content'], template: '<div>{{ content }}</div>' } },
    },
  })
  expect(view.text()).toContain(item.detail)
  expect(view.text()).toContain('威力 60 → 120')
  expect(view.text()).toContain('怒耗 28 → 22')
  view.unmount()
})
