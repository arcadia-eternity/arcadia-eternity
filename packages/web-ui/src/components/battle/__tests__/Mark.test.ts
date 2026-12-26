import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { expect, it, vi } from 'vitest'
import type { MarkMessage } from '@arcadia-eternity/const'
import Mark from '../Mark.vue'

vi.mock('@/stores/gameData', () => ({ useGameDataStore: () => ({ getMark: () => undefined }) }))
vi.mock('@/stores/resource', () => ({ useResourceStore: () => ({ getMarkImage: () => '' }) }))
vi.mock('@/utils/resourceResolver', () => ({ resolveMarkIconUrl: () => '' }))
vi.mock('i18next', () => ({ default: { on: vi.fn(), t: (key: string) => key } }))

it('keeps stored damage separate from stacks and shows a reset without a stale badge', async () => {
  const mark: MarkMessage = {
    id: 'instance' as MarkMessage['id'],
    baseId: 'shield' as MarkMessage['baseId'],
    stack: 1,
    duration: -1,
    isActive: true,
    config: { persistent: true },
    counters: { storedDamage: 125 },
  }
  const wrapper = mount(Mark, {
    props: { mark },
    global: {
      stubs: {
        Tooltip: { template: '<div><slot name="trigger" /><slot /></div>' },
        ContentDescription: true,
        ResourceImage: true,
      },
    },
  })
  try {
    await nextTick()
    expect(wrapper.get('.battle-mark__stack').text()).toBe('125')
    expect(wrapper.text()).toContain('已储存伤害 125 点')
    await wrapper.setProps({ mark: { ...mark, counters: { storedDamage: 0 } } })
    expect(wrapper.find('.battle-mark__stack').exists()).toBe(false)
    expect(wrapper.text()).toContain('已储存伤害 0 点')
    await wrapper.setProps({
      mark: { ...mark, counters: undefined, config: { stackable: true, maxStacks: 6 }, stack: 3 },
    })
    expect(wrapper.get('.battle-mark__stack').text()).toBe('3')
    expect(wrapper.text()).not.toContain('已储存伤害')
  } finally {
    wrapper.unmount()
  }
})
