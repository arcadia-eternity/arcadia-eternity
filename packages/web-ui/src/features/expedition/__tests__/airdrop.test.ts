import { shallowMount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { expect, it, vi } from 'vitest'
import type { ExpeditionContent, Journey } from '@arcadia-eternity/expedition'
import RoadDock from '../RoadDock.vue'

vi.mock('../labels', () => ({ skillName: (id: string) => id }))
vi.mock('@/stores/gameData', () => ({ useGameDataStore: () => ({ getSpecies: () => undefined }) }))
vi.mock('@arcadia-eternity/expedition', async original => ({
  ...(await original<typeof import('@arcadia-eternity/expedition')>()),
  newlyLearnedMoves: () => ['new'],
  roadWindow: (_: unknown, current: Journey) => ({
    moveOptions: () => ({ equip: true, replace: [] }),
    forecast: {},
    offers: [],
    choose: (key: string) => key,
    event:
      current.run.wins === 2 ? { id: 'airdrop', options: [{ key: 'stock', label: '补充普通胶囊 ×2' }] } : undefined,
    actions: {
      canExecute: (key: string) => key === 'stock',
      execute: vi.fn(),
      checkpoint: { state: { run: { ...current.run, wins: 3, visit: { id: 'airdrop' } } } },
    },
  }),
}))

it('waits for a playable road before claiming the parcel once and shows the delivered amount', async () => {
  const wrapper = shallowMount(RoadDock, {
    props: {
      content: { world: {} } as ExpeditionContent,
      current: { run: { serial: 1, wins: 2, team: [] } } as unknown as Journey,
      busy: true,
      supplyOpen: true,
      recalling: true,
    },
  })
  await nextTick()
  await wrapper.setProps({ busy: false })
  await wrapper.setProps({ supplyOpen: false })
  await wrapper.setProps({ busy: true, recalling: false })
  expect(wrapper.emitted('change')).toBeUndefined()
  await wrapper.setProps({ busy: false })
  await wrapper.setProps({ busy: true })
  await wrapper.setProps({ busy: false })
  expect(wrapper.emitted('change')).toHaveLength(1)
  await wrapper.setProps({ current: wrapper.emitted<[Journey]>('change')![0][0] })
  expect(wrapper.text()).toContain('补充普通胶囊 ×2')
  wrapper.unmount()
})

it('leaves the parcel for manual pickup when a new move is available', async () => {
  const proto = HTMLDialogElement.prototype
  const original = Object.getOwnPropertyDescriptor(proto, 'showModal')
  Object.defineProperty(proto, 'showModal', { configurable: true, value: vi.fn() })
  try {
    const wrapper = shallowMount(RoadDock, {
      props: {
        content: { world: {} } as ExpeditionContent,
        current: { run: { serial: 1, wins: 2, team: [{ id: 'one', name: '伊特', skills: [] }] } } as unknown as Journey,
      },
    })
    await nextTick()
    expect(wrapper.emitted('change')).toBeUndefined()
    expect(wrapper.text()).toContain('伊特 学会新技能')
    expect(wrapper.find('dialog').exists()).toBe(true)
    wrapper.unmount()
  } finally {
    if (original) Object.defineProperty(proto, 'showModal', original)
    else Reflect.deleteProperty(proto, 'showModal')
  }
})
