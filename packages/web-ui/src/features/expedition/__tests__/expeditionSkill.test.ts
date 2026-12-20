import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { expect, it, vi } from 'vitest'
import i18next from 'i18next'
import I18NextVue from 'i18next-vue'
import type { ExpeditionContent, Member } from '@arcadia-eternity/expedition'
import ExpeditionSkill from '../ExpeditionSkill.vue'

it('shows the referenced effect on hover in expedition skill descriptions', async () => {
  setActivePinia(createPinia())
  await i18next.init({
    lng: 'zh-CN',
    resources: {
      'zh-CN': {
        skill: { strike: { description: '附加<mark>burn</mark>' } },
        mark: { burn: { name: '烧伤', description: '每回合损失体力' } },
      },
    },
  })
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  const wrapper = mount(ExpeditionSkill, {
    global: { plugins: [[I18NextVue, { i18next }]], stubs: { ElementIcon: true } },
    props: {
      move: 'strike',
      member: { gems: {} } as Member,
      content: {
        index: { getSkill: () => ({ element: 'Fire', category: 'Physical' }) },
        rewards: {},
      } as unknown as ExpeditionContent,
    },
  })
  try {
    const effect = wrapper.get('[data-description-kind]')
    expect(effect.text()).toBe('烧伤')
    effect.element.parentElement!.dispatchEvent(new Event('pointerenter'))
    await flushPromises()
    expect(document.querySelector('[role="tooltip"]')?.textContent).toContain('每回合损失体力')
  } finally {
    wrapper.unmount()
    vi.unstubAllGlobals()
  }
})
