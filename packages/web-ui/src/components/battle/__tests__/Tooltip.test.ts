import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import Tooltip from '../../SeerTooltip.vue'
import { battleTooltipsDisabledKey } from '@/symbol/battleTooltip'

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
)
afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('battle detail portal', () => {
  it('observes resizing and scrolling only while a detail is open', async () => {
    const observe = vi.spyOn(ResizeObserver.prototype, 'observe')
    const disconnect = vi.spyOn(ResizeObserver.prototype, 'disconnect')
    const target: EventTarget = window
    const listen = vi.spyOn(target, 'addEventListener')
    const remove = vi.spyOn(target, 'removeEventListener')
    const wrapper = mount(Tooltip, { props: { portal: true } })
    try {
      expect(observe).not.toHaveBeenCalled()
      expect(listen.mock.calls.some(([event]) => event === 'scroll')).toBe(false)
      await wrapper.setProps({ show: true })
      expect(observe).toHaveBeenCalledWith(document.body.querySelector('[role="tooltip"]'))
      const scroll = listen.mock.calls.find(([event]) => event === 'scroll')
      expect(scroll).toBeDefined()
      await wrapper.setProps({ show: false })
      expect(disconnect).toHaveBeenCalledOnce()
      expect(remove.mock.calls).toContainEqual(scroll)
      await wrapper.setProps({ show: true })
    } finally {
      wrapper.unmount()
    }
    expect(disconnect).toHaveBeenCalledTimes(2)
  })

  it('makes a fading detail inert as soon as an overlay closes it', async () => {
    const disabled = ref(false)
    const wrapper = mount(Tooltip, {
      attachTo: document.body,
      props: { portal: true, show: true, interactive: true },
      global: { provide: { [battleTooltipsDisabledKey as symbol]: disabled }, stubs: { transition: false } },
      slots: { trigger: '<button>精灵</button>', default: '精灵详情' },
    })
    try {
      const detail = document.body.querySelector('[role="tooltip"]')!
      disabled.value = true
      await nextTick()
      expect(document.body.contains(detail)).toBe(true)
      expect(detail.hasAttribute('inert')).toBe(true)
      expect(detail.classList.contains('fade-leave-active')).toBe(true)
    } finally {
      wrapper.unmount()
    }
  })

  it('closes existing portal details and suppresses new ones while a battle overlay is active', async () => {
    const disabled = ref(false)
    const wrapper = mount(Tooltip, {
      attachTo: document.body,
      props: { portal: true, interactive: true },
      global: { provide: { [battleTooltipsDisabledKey as symbol]: disabled } },
      slots: { trigger: '<button>精灵</button>', default: '精灵详情' },
    })
    try {
      await wrapper.get('.relative.inline-block').trigger('pointerenter')
      expect(document.body.querySelector('[role="tooltip"]')).not.toBeNull()

      disabled.value = true
      await nextTick()
      expect(document.body.querySelector('[role="tooltip"]')).toBeNull()
      expect(wrapper.emitted('update:show')).toEqual([[false]])

      await wrapper.get('.relative.inline-block').trigger('pointerenter')
      await wrapper.setProps({ show: true })
      expect(document.body.querySelector('[role="tooltip"]')).toBeNull()

      disabled.value = false
      await nextTick()
      expect(document.body.querySelector('[role="tooltip"]')).toBeNull()
      await wrapper.get('.relative.inline-block').trigger('pointerenter')
      expect(document.body.querySelector('[role="tooltip"]')).not.toBeNull()
    } finally {
      wrapper.unmount()
    }
  })

  it('renders outside a scrolling card strip and keeps details within the viewport', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(200)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return {
        x: 0,
        y: 0,
        left: 0,
        top: 5,
        right: 100,
        bottom: 55,
        width: 100,
        height: 50,
        toJSON() {},
      }
    })
    const wrapper = mount(Tooltip, {
      attachTo: document.body,
      props: { portal: true, position: 'top' },
      slots: { trigger: '<button>详情</button>', default: '完整技能说明' },
    })
    await wrapper.get('.relative.inline-block').trigger('pointerenter')
    await nextTick()
    await nextTick()
    const detail = document.body.querySelector('.fixed') as HTMLElement
    expect(wrapper.element.contains(detail)).toBe(false)
    expect(document.body.contains(detail)).toBe(true)
    expect(detail.style.left).toBe('8px')
    expect(detail.style.top).toBe('8px')
    expect(detail.textContent).toContain('完整技能说明')
    wrapper.unmount()
  })
  it.each(['left', 'right'] as const)('places side details on the %s of their scaled anchor', async position => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(80)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return {
        left: 500,
        right: 540,
        top: 100,
        bottom: 140,
        width: 40,
        height: 40,
        x: 500,
        y: 100,
        toJSON() {},
      }
    })
    const wrapper = mount(Tooltip, {
      attachTo: document.body,
      props: { portal: true, position },
      slots: { trigger: '<button>精灵</button>', default: '精灵详情' },
    })
    await wrapper.get('.relative.inline-block').trigger('pointerenter')
    await nextTick()
    await nextTick()
    const detail = document.body.querySelector('.fixed') as HTMLElement
    expect(detail.style.left).toBe(position === 'left' ? '392px' : '548px')
    expect(detail.style.top).toBe('80px')
    wrapper.unmount()
  })
  it('dismisses a manually opened detail with Escape and updates its control', async () => {
    const wrapper = mount(Tooltip, {
      props: { show: true, trigger: 'click' },
      slots: { trigger: '<button>详情</button>' },
    })
    await wrapper.get('button').trigger('keydown', { key: 'Escape' })
    expect(wrapper.emitted('update:show')).toEqual([[false]])
    wrapper.unmount()
  })
})
