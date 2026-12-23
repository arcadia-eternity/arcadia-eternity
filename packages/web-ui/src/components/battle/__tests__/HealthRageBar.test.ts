import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { afterEach, expect, it, vi } from 'vitest'
import HealthRageBar from '../HealthRageBar.vue'

afterEach(() => vi.unstubAllGlobals())

function mockAnimationFrames() {
  let time = 0
  let id = 0
  const callbacks = new Map<number, FrameRequestCallback>()
  vi.stubGlobal('performance', { now: () => time })
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callbacks.set(++id, callback)
    return id
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => callbacks.delete(id))
  return async (ms: number) => {
    time += ms
    const pending = [...callbacks.values()]
    callbacks.clear()
    pending.forEach(callback => callback(time))
    await nextTick()
  }
}

const hp = '[role="meter"][aria-label="生命值"]'
const rage = '[role="meter"][aria-label="怒气"]'

it.each([
  [140, '1', 'rgb(119, 226, 12)', 'rgb(248, 121, 7)'],
  [100, '1', 'rgb(119, 226, 12)', 'rgb(248, 121, 7)'],
  [50, '20', 'rgb(255, 255, 0)', 'rgb(252, 61, 4)'],
  [1, '39', 'rgb(255, 0, 0)', 'rgb(255, 0, 0)'],
  [0, '40', undefined, undefined],
])('maps a meter at %s%% to frame %s and its fill colors', (value, frame, hpColor, rageColor) => {
  const bar = mount(HealthRageBar, { props: { current: value, max: 100, rage: value } })
  for (const [selector, color] of [
    [hp, hpColor],
    [rage, rageColor],
  ] as const) {
    const visual = bar.get(`${selector} .battle-bars__visual`)
    expect(visual.attributes('data-frame')).toBe(frame)
    if (color) expect(visual.get('stop[offset="1"]').attributes('stop-color')).toBe(color)
    else expect(visual.find('.battle-bars__fill').exists()).toBe(false)
  }
  if (frame === '1') expect(bar.get(`${hp} .battle-bars__fill`).attributes('transform')).toBe('scale(0.9629822 1)')
  bar.unmount()
})

it('moves HP smoothly in both directions at the 24 fps pace while numbers update immediately', async () => {
  const advance = mockAnimationFrames()
  const bar = mount(HealthRageBar, { props: { current: 100, max: 100 } })
  const visual = bar.get(`${hp} .battle-bars__visual`)
  const scale = () => Number(/scale\(([\d.]+)/.exec(bar.get(`${hp} .battle-bars__fill`).attributes('transform')!)![1])
  await bar.setProps({ current: 0 })
  expect(bar.get(hp).attributes('aria-valuenow')).toBe('0')
  expect(bar.find(`${hp} .battle-bars__value [aria-label="0"]`).exists()).toBe(true)
  await advance(1000 / 48)
  expect(scale()).toBeCloseTo(0.9629822 - (0.9629822 - 0.007675171) / 76, 6)
  await advance(1000 / 48)
  expect(visual.attributes('data-frame')).toBe('2')
  await advance(1000 / 120)
  expect(scale()).toBeCloseTo(0.9629822 - ((0.9629822 - 0.007675171) * 1.2) / 38, 6)
  await advance(1583)
  expect(visual.attributes('data-frame')).toBe('40')
  expect(bar.find('.battle-bars__trail').exists()).toBe(false)
  await bar.setProps({ current: 50 })
  await advance(42)
  expect(visual.attributes('data-frame')).toBe('39')
  await advance(792)
  expect(visual.attributes('data-frame')).toBe('20')
  bar.unmount()
})

it('queues rage targets until each frame is reached', async () => {
  const advance = mockAnimationFrames()
  const bar = mount(HealthRageBar, { props: { current: 100, max: 100, rage: 100 } })
  const visual = bar.get(`${rage} .battle-bars__visual`)
  await bar.setProps({ rage: 50 })
  await bar.setProps({ rage: 100 })
  expect(bar.get(rage).attributes('aria-valuenow')).toBe('100')
  await advance(792)
  expect(visual.attributes('data-frame')).toBe('20')
  await advance(792)
  expect(visual.attributes('data-frame')).toBe('1')
  bar.unmount()
})

it.each(['simple', 'reduced'])('jumps immediately with shell motion set to %s', async motion => {
  const shell = document.createElement('div')
  shell.className = 'battle-shell'
  shell.dataset.motion = motion
  const bar = mount(HealthRageBar, { attachTo: shell, props: { current: 100, max: 100 } })
  await bar.setProps({ current: 50 })
  expect(bar.get(`${hp} .battle-bars__visual`).attributes('data-frame')).toBe('20')
  bar.unmount()
})

it('clears pending rage targets when the shell switches to reduced motion', async () => {
  const advance = mockAnimationFrames()
  const shell = document.createElement('div')
  shell.className = 'battle-shell'
  shell.dataset.motion = 'standard'
  const bar = mount(HealthRageBar, { attachTo: shell, props: { current: 100, max: 100, rage: 100 } })
  const visual = bar.get(`${rage} .battle-bars__visual`)
  await bar.setProps({ rage: 50 })
  await bar.setProps({ rage: 0 })
  await advance(42)
  expect(visual.attributes('data-frame')).toBe('2')
  shell.dataset.motion = 'reduced'
  await new Promise<void>(resolve => setTimeout(resolve, 0))
  expect(visual.attributes('data-frame')).toBe('40')
  shell.dataset.motion = 'standard'
  await new Promise<void>(resolve => setTimeout(resolve, 0))
  await advance(1000)
  expect(visual.attributes('data-frame')).toBe('40')
  bar.unmount()
})

it('jumps immediately with the reduced-motion media query', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
  const bar = mount(HealthRageBar, { props: { current: 100, max: 100 } })
  await bar.setProps({ current: 0, rage: 50 })
  expect(bar.get(`${hp} .battle-bars__visual`).attributes('data-frame')).toBe('40')
  expect(bar.get(`${rage} .battle-bars__visual`).attributes('data-frame')).toBe('20')
  bar.unmount()
})

it('keeps mirrored artwork separate from the readable SVG numbers and exposes both meters', () => {
  const bar = mount(HealthRageBar, {
    props: {
      current: 447,
      max: 499,
      rage: 54,
      maxRage: 120,
      reverse: true,
      currentHpModifierInfo: {
        attributeName: 'currentHp',
        baseValue: 447,
        isModified: true,
        currentValue: 123,
        modifiers: [],
      },
    },
  })
  expect(bar.classes()).toContain('battle-bars--reverse')
  expect(bar.get(hp).attributes()).toMatchObject({
    'aria-valuemin': '0',
    'aria-valuenow': '447',
    'aria-valuemax': '499',
  })
  expect(bar.get(rage).attributes()).toMatchObject({
    'aria-valuemin': '0',
    'aria-valuenow': '54',
    'aria-valuemax': '120',
  })
  expect(bar.find(`${hp} .battle-bars__value [aria-label="123"]`).exists()).toBe(true)
  for (const meter of bar.findAll('[role="meter"]')) {
    expect(meter.get('.battle-bars__value').element.closest('.battle-bars__visual')).toBeNull()
    expect(meter.find('.battle-bars__value svg').exists()).toBe(true)
  }
  bar.unmount()
})

it('segments only boss HP and keeps the shared meter animation when the panel changes', async () => {
  const advance = mockAnimationFrames()
  const bar = mount(HealthRageBar, { props: { current: 100, max: 100, reverse: true, bossSegments: 5 } })
  expect(bar.findAll(`${hp} .battle-bars__divider`)).toHaveLength(4)
  expect(bar.findAll(`${rage} .battle-bars__divider`)).toHaveLength(0)
  await bar.setProps({ current: 50 })
  await advance(42)
  expect(bar.get(`${hp} .battle-bars__visual`).attributes('data-frame')).toBe('2')
  await bar.setProps({ bossSegments: undefined })
  expect(bar.find('.battle-bars__divider').exists()).toBe(false)
  await advance(800)
  expect(bar.get(`${hp} .battle-bars__visual`).attributes('data-frame')).toBe('20')
  bar.unmount()
})

it('keeps the boss panel without dividers for single-phase leaders', () => {
  const bar = mount(HealthRageBar, { props: { current: 80, max: 100, reverse: true, bossSegments: 1 } })
  expect(bar.classes()).toContain('battle-bars--boss')
  expect(bar.find('.battle-bars__divider').exists()).toBe(false)
  bar.unmount()
})

it('uses the short unsegmented player bar only in boss battles', async () => {
  const bar = mount(HealthRageBar, { props: { current: 80, max: 100, bossSegments: 5 } })
  expect(bar.classes()).toContain('battle-bars--fighter')
  expect(bar.find('.battle-bars__divider').exists()).toBe(false)
  await bar.setProps({ bossSegments: undefined })
  expect(bar.classes()).not.toContain('battle-bars--fighter')
  bar.unmount()
})

it('fits the SPT recess and preserves the HP bevel as health falls', async () => {
  const advance = mockAnimationFrames()
  const bar = mount(HealthRageBar, { props: { current: 100, max: 100, reverse: true, bossSegments: 1 } })
  const visual = bar.get(`${hp} .battle-bars__visual`)
  expect(visual.attributes('viewBox')).toBe('0 0 660 18')
  const fill = visual.get('.battle-bars__fill')
  expect(fill.attributes('d')).toBe('M0 0H660l-10 18H0Z')
  expect(fill.attributes('transform')).toBeUndefined()
  await bar.setProps({ current: 50 })
  await advance(900)
  expect(fill.attributes('d')).toMatch(/^M0 0H33\d(\.\d+)?l-10 18H0Z$/)
  await bar.setProps({ bossSegments: undefined })
  expect(visual.attributes('viewBox')).toBe('0 0 306 18')
  bar.unmount()
})

it.each([
  [true, '0 0 256 12', 'M0 0H256l-8 12H0Z'],
  [false, '0 0 254 10', 'M0 0H248l6 10H0Z'],
] as const)('fits rage to the encounter panel (reverse=%s)', (reverse, box, shape) => {
  const bar = mount(HealthRageBar, { props: { current: 100, max: 100, rage: 100, reverse, bossSegments: 5 } })
  const visual = bar.get(`${rage} .battle-bars__visual`)
  expect(visual.attributes('viewBox')).toBe(box)
  expect(visual.get('path').attributes('d')).toBe(shape)
  if (!reverse) expect(bar.get(`${hp} .battle-bars__fill`).attributes('d')).toBe('M0 0H239l7 11H0Z')
  bar.unmount()
})

it('shows full HP and ice on one scale and preserves fixed authoritative ticks', async () => {
  const bar = mount(HealthRageBar, { props: { current: 100, max: 100, shields: [{ amount: 100 }] } })
  expect(bar.get('.shield').attributes('d')).toBe('M0 0H306l-10 18H0Z')
  const fill = bar.get(hp + ' .battle-bars__fill')
  expect(fill.attributes('d')).toBe('M0 0H153l-10 18H0Z')
  expect(fill.attributes('clip-path')).toBe(bar.get('.shield').attributes('clip-path'))
  await bar.setProps({ reverse: true, bossSegments: 5, boundaries: [{ id: 2, hp: 31, broken: false, stop: false }] })
  expect(bar.findAll('.battle-bars__divider')).toHaveLength(1)
  expect(bar.get('.battle-bars__divider').attributes('style')).toContain('right: 31%')
  bar.unmount()
})

it('paints shields outside-in with parallel bevels, including the mirrored boss overlay', async () => {
  const shields = [
    { amount: 25, color: '#ee9933' },
    { amount: 25, color: '#935be8' },
  ]
  const bar = mount(HealthRageBar, { props: { current: 50, max: 100, shields, reverse: true } })
  const paths = () => bar.findAll('.shield').map(p => p.attributes('d'))
  expect(paths()).toEqual(['M0 0H306l-10 18H0Z', 'M0 0H229.5l-10 18H0Z'])
  expect(bar.findAll('linearGradient[id*="-shield-"]')[0].findAll('stop')[2].attributes('stop-color')).toBe('#ee9933')
  await bar.setProps({ bossSegments: 5 })
  expect(paths()).toEqual(['M0 0H330l-3 5H0Z', 'M0 0H165l-3 5H0Z'])
  bar.unmount()
})

it('removes broken ticks immediately and keeps them absent after healing and remounting', async () => {
  const points = [80, 60, 40, 20].map(hp => ({ id: hp, hp, broken: false, stop: hp === 60 }))
  const props = { current: 100, max: 100, reverse: true, bossSegments: 5, boundaries: points }
  const bar = mount(HealthRageBar, { props })
  const ticks = () => bar.findAll('[data-boundary]').map(el => el.attributes('data-boundary'))
  expect(ticks()).toEqual(['80', '60', '40', '20'])
  const boundaries = points.map(p => ({ ...p, broken: p.hp >= 60 }))
  await bar.setProps({ current: 50, boundaries })
  expect(ticks()).toEqual(['40', '20'])
  await bar.setProps({ current: 100 })
  expect(ticks()).toEqual(['40', '20'])
  expect(bar.get('[data-boundary="40"]').attributes('style')).toContain('right: 40%')
  bar.unmount()
  const restored = mount(HealthRageBar, { props: { ...props, boundaries } })
  expect(restored.findAll('.battle-bars__divider')).toHaveLength(2)
  await restored.setProps({ boundaries: points.map(p => ({ ...p, broken: true })) })
  expect(restored.find('.battle-bars__divider').exists()).toBe(false)
  restored.unmount()
})

it('settles both meters at the latest value when the browser stops delivering frames', async () => {
  vi.useFakeTimers()
  const advance = mockAnimationFrames()
  const bar = mount(HealthRageBar, { props: { current: 100, max: 100, rage: 0 } })
  try {
    await bar.setProps({ current: 50, rage: 50 })
    await bar.setProps({ current: 0, rage: 100 })
    await vi.advanceTimersByTimeAsync(500)
    await advance(100)
    expect(bar.get(hp + ' .battle-bars__visual').attributes('data-frame')).toBe('40')
    expect(bar.get(rage + ' .battle-bars__visual').attributes('data-frame')).toBe('1')
  } finally {
    bar.unmount()
    vi.useRealTimers()
  }
})
