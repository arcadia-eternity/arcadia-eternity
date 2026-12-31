import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { journeyKey, newProfile, type ExpeditionContent, type Journey, type Member } from '@arcadia-eternity/expedition'
import ExpeditionResult from '../ExpeditionResult.vue'
import ArchiveRunSheet from '../ArchiveRunSheet.vue'
import ArchiveRecords from '../ArchiveRecords.vue'
import { streak } from '../statistics'

describe('expedition result', () => {
  it.each([
    ['cleared', '远征成功', true],
    ['cleared', '远征成功', false],
    ['failed', '远征结束', false],
  ] as const)('opens the archived run when %s (%s, first clear %s)', async (kind, title, first) => {
    const current = {
      run: {
        serial: 4,
        seed: 'second',
        story: 'test',
        wins: 3,
        peacefulStops: 1,
        phase: { kind },
        report: { income: 0, tickets: {}, growth: [], hatched: [], newRibbons: first ? ['dilan'] : undefined },
      },
      profile: {
        history: [
          { serial: 9, seed: 'second' },
          { serial: 4, seed: 'first' },
          { serial: 4, seed: 'second' },
        ],
      },
    } as unknown as Journey
    const content = {
      find: (family: string) => ({ starter: 'pet_' + family }),
      world: { story: () => ({ title: '测试路线' }), name: () => '迪兰' },
    } as unknown as ExpeditionContent
    const prototype = HTMLDialogElement.prototype
    const original = Object.getOwnPropertyDescriptor(prototype, 'showModal')
    const showModal = vi.fn(function (this: HTMLDialogElement) {
      this.open = true
    })
    Object.defineProperty(prototype, 'showModal', { configurable: true, value: showModal })
    const wrapper = mount(ExpeditionResult, {
      attachTo: document.body,
      props: { current, content, busy: false },
      global: {
        plugins: [createPinia()],
        stubs: { teleport: true, ArchiveRunSheet: true, RoadVignette: true, VictoryNews: true, PetIcon: true },
      },
    })
    try {
      const dialog = wrapper.get('dialog')
      expect(showModal).toHaveBeenCalledOnce()
      expect(dialog.element.open).toBe(true)
      expect(dialog.attributes('aria-label')).toBe(title)
      expect(dialog.text()).toContain('2 胜')
      expect(dialog.find('.first-clears').exists()).toBe(first)
      if (first) {
        expect(dialog.get('.first-clears').text()).toContain('迪兰')
        expect(dialog.findAll('.first-clears .clear-ribbon')).toHaveLength(1)
      }
      expect(wrapper.getComponent(ArchiveRunSheet).props('record')).toEqual({ serial: 4, seed: 'second' })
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

  it('selects either branch in the archive and never counts equal attempt numbers as consecutive', async () => {
    const profile = newProfile('branches')
    const content = { world: { story: () => ({ title: '测试路线' }) } } as unknown as ExpeditionContent
    const record = (seed: string, serial: number) => ({
      seed,
      serial,
      cleared: true,
      wins: 60,
      story: 'test',
      team: [{ hp: 1 } as Member],
      path: [],
      starters: [],
      relics: {},
    })
    profile.history = [record('third', 2), record('second-a', 1), record('second-b', 1), record('first', 0)]
    expect(streak(profile.history)).toBe(2)
    const wrapper = mount(ArchiveRecords, {
      props: { profile, content, initial: journeyKey(profile.history[2]) },
      global: { stubs: { ArchiveRunSheet: true } },
    })
    try {
      const chosen = () => wrapper.getComponent(ArchiveRunSheet).props('record').seed
      expect(chosen()).toBe('second-b')
      await wrapper.findAll('button')[1].trigger('click')
      expect(chosen()).toBe('second-a')
      expect(wrapper.findAll('[aria-pressed="true"]')).toHaveLength(1)
      await wrapper.findAll('button')[2].trigger('click')
      expect(chosen()).toBe('second-b')
    } finally {
      wrapper.unmount()
    }
  })
})
