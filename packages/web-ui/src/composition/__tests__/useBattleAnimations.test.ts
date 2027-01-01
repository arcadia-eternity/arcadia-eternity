import { computed, ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useBattleAnimations } from '../useBattleAnimations'

const cameraTo = vi.hoisted(() => vi.fn())
const effectSet = vi.hoisted(() => vi.fn())
vi.mock('gsap', () => ({
  default: {
    set: effectSet,
    timeline: () => {
      const tween = {
        to: (target: unknown, vars: unknown) => {
          cameraTo(target, vars)
          const animation = vars as { offset?: number; onUpdate?: () => void }
          if (animation.offset !== undefined) {
            ;(target as { offset: number }).offset = animation.offset
            animation.onUpdate?.()
          }
          return tween
        },
        set: (target: unknown, vars: unknown, time: number) => {
          cameraTo(target, vars, time)
          return tween
        },
        fromTo: () => tween,
        kill: vi.fn(),
      }
      return tween
    },
  },
}))
afterEach(() => {
  document.body.innerHTML = ''
  cameraTo.mockClear()
  effectSet.mockClear()
})
describe('floating effects canvas coordinates', () => {
  it.each([
    ['left', false, 200, 2],
    ['right', true, 760, 3],
  ] as const)('uses the original registration point and fade (%s, crit=%s)', (side, crit, x, scale) => {
    const root = document.createElement('div')
    const effects = useBattleAnimations(ref(root))
    effects.showDamageMessage(side, 123, 'normal', crit)
    const el = root.querySelector<HTMLElement>('[aria-label="伤害 123"]')!
    expect(parseFloat(el.style.left)).toBeCloseTo((x * 4) / 3)
    expect(parseFloat(el.style.top)).toBeCloseTo(10 + (200 * 4) / 3)
    const phases = cameraTo.mock.calls.filter(([target]) => target === el)
    expect(phases).toHaveLength(2)
    expect(phases[0][1]).toMatchObject({ scale: (scale * 4) / 3, duration: 0.5, ease: 'expo.out' })
    expect(phases[1][1]).toMatchObject({ opacity: 0, duration: 1, ease: 'expo.out' })
    effects.cleanup()
    expect(root.children).toHaveLength(0)
  })

  it.each(['standard', 'simple', 'reduced'] as const)('limits hit motion in %s mode', motion => {
    const root = document.createElement('div')
    const background = document.createElement('div')
    const effects = useBattleAnimations(
      ref(root),
      ref(background),
      undefined,
      computed(() => motion),
    )
    effects.playImpact('left', 33, 100, false, false)
    expect(cameraTo).not.toHaveBeenCalled()
    effects.playImpact('left', 34, 100, false, false)
    const frames = cameraTo.mock.calls.filter(([target]) => target === background)
    expect(frames).toHaveLength(motion === 'standard' ? 11 : 0)
    if (motion === 'standard') {
      expect(frames.map(([, vars]) => Math.round((vars.x * 3) / 4))).toEqual([-5, 5, -4, 4, -3, 3, -2, 2, -1, 1, 0])
      frames.forEach(([, vars, time], index) => {
        expect(vars.x).toBe(vars.y)
        expect(time).toBeCloseTo((index + 1) / 24)
      })
    }
    for (const value of [20, 40, 60, 80])
      effects.showDamageMessage('left', value, 'normal', value === 40 || value === 80)
    expect(root.querySelectorAll('[data-battle-effect="damage"]')).toHaveLength(4)
    expect(root.querySelector('[aria-label="伤害 80"]')?.textContent).toContain('暴击')
    expect(root.querySelector('[aria-label="伤害 40"]')?.textContent).toContain('暴击')
    expect(root.querySelector('[aria-label="伤害 20"]')?.textContent).not.toContain('暴击')
    expect(root.querySelector('[aria-label="伤害 60"]')?.textContent).not.toContain('暴击')
    if (motion === 'reduced') {
      const flight = cameraTo.mock.calls.find(([, vars]) => 'scale' in vars)
      expect(flight?.[1]).toMatchObject({ x: 0, y: 0, scale: 4 / 3 })
    }
    effects.cleanup()
  })
})

it.each([0.25, 1, 1.5])('preserves cumulative background drift and image edges under scale %s', scale => {
  const root = document.createElement('div')
  const background = document.createElement('div')
  Object.defineProperties(background, { offsetWidth: { value: 1600 }, offsetHeight: { value: 900 } })
  root.style.transform = `scale(${scale})`
  const effects = useBattleAnimations(ref(root), ref(background))
  effects.updateBackgroundAspectRatio(2400, 900)
  effects.moveBackgroundFocus('left')
  effects.moveBackgroundFocus('left')
  effects.moveBackgroundFocus('left')
  effects.moveBackgroundFocus('right')
  const drift = cameraTo.mock.calls.filter(([, vars]) => 'offset' in vars)
  expect(drift.map(([, vars]) => vars.offset)).toEqual([160, 320, 400, 240])
  expect(drift[0][1]).toMatchObject({ duration: 0.3, ease: 'power2.out' })
  effects.reset()
  cameraTo.mockClear()
  effects.moveBackgroundFocus('right')
  expect(cameraTo.mock.calls[0][1].offset).toBe(-160)
  effects.cleanup()
})
