import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import type { ExpeditionContent, Journey } from '@arcadia-eternity/expedition'
import ExpeditionResult from '../ExpeditionResult.vue'
import ArchiveRunSheet from '../ArchiveRunSheet.vue'

describe('expedition result', () => {
  it.each([
    ['cleared', '远征成功'],
    ['failed', '远征结束'],
  ] as const)('opens the archived run when %s', async (kind, title) => {
    const current = {
      run: { serial: 4, story: 'test', wins: 3, peacefulStops: 1, phase: { kind } },
      profile: { history: [{ serial: 9 }, { serial: 4 }] },
    } as unknown as Journey
    const content = { world: { story: () => ({ title: '测试路线' }) } } as unknown as ExpeditionContent
    const prototype = HTMLDialogElement.prototype
    const original = Object.getOwnPropertyDescriptor(prototype, 'showModal')
    const showModal = vi.fn(function (this: HTMLDialogElement) {
      this.open = true
    })
    Object.defineProperty(prototype, 'showModal', { configurable: true, value: showModal })
    const wrapper = mount(ExpeditionResult, {
      attachTo: document.body,
      props: { current, content, busy: false },
      global: { stubs: { teleport: true, ArchiveRunSheet: true, RoadVignette: true, VictoryNews: true } },
    })
    try {
      const dialog = wrapper.get('dialog')
      expect(showModal).toHaveBeenCalledOnce()
      expect(dialog.element.open).toBe(true)
      expect(dialog.attributes('aria-label')).toBe(title)
      expect(dialog.text()).toContain('2 胜')
      expect(wrapper.getComponent(ArchiveRunSheet).props('record')).toEqual({ serial: 4 })
      await wrapper.setProps({ busy: true })
      expect(wrapper.get('button').attributes()).toHaveProperty('disabled')
      await wrapper.setProps({ busy: false })
      await dialog.get('button').trigger('click')
      expect(wrapper.emitted('returnToCamp')).toHaveLength(1)
    } finally {
      wrapper.unmount()
      if (original) Object.defineProperty(prototype, 'showModal', original)
      else Reflect.deleteProperty(prototype, 'showModal')
    }
  })
})
