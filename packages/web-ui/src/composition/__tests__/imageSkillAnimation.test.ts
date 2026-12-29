import { computed, ref } from 'vue'
import gsap from 'gsap'
import { afterEach, describe, expect, it } from 'vitest'
import { Category } from '@arcadia-eternity/const'
import { useBattleAnimations } from '../useBattleAnimations'
import type { useBattleStore } from '@/stores/battle'

const cleanups: (() => void)[] = []
function scene() {
  const root = document.createElement('div')
  document.body.append(root)
  const effects = useBattleAnimations(
    ref(root),
    {} as ReturnType<typeof useBattleStore>,
    computed(() => null),
    computed(() => null),
    computed(() => 1),
  )
  cleanups.push(effects.cleanup)
  return { root, effects }
}
afterEach(() => {
  cleanups.splice(0).forEach(cleanup => cleanup())
  document.body.innerHTML = ''
})

describe('image skill playback', () => {
  it('releases the strike wait and restores the target when a combo is interrupted', async () => {
    const { root, effects } = scene()
    const sprite = document.createElement('div')
    root.append(sprite)
    effects.playStrikeRecoil(sprite, 'right', { offsetMs: 0, holdMs: 50, finisher: true })
    const recoil = effects.waitForRecoil()
    const delay = effects.waitForStrike(10000)
    gsap.getTweensOf(sprite)[0].progress(1)
    expect(gsap.getProperty(sprite, 'x')).toBe(35)
    effects.reset()
    await Promise.all([delay, recoil])
    expect(gsap.getProperty(sprite, 'x')).toBe(0)
  })

  it.each(['left', 'right'] as const)('lands an attack before finishing and removes the wave (%s)', async side => {
    const { root, effects } = scene()
    const playback = effects.playImageSkill(side, Category.Physical)
    let completed = false
    void playback.complete.then(() => {
      completed = true
    })
    expect(root.querySelector('[data-battle-effect="skill-wave"]')).not.toBeNull()
    // A delayed browser frame can cross both the hit and the entire fade.
    // Inspect the actual end of the flight before advancing the fade.
    const wave = root.querySelector('svg')!
    const flight = gsap.getTweensOf(wave).find(tween => tween.vars.x !== undefined)!
    const timeline = flight.parent!
    timeline.pause().time(flight.endTime(), false)
    await playback.hit
    expect(completed).toBe(false)
    expect(wave.isConnected).toBe(true)
    expect(wave.style.transform).toContain(side === 'left' ? '736' : '-736')
    timeline.progress(1, false)
    await playback.complete
    expect(root.children).toHaveLength(0)
  })

  it('keeps the attribute glow next to the user and releases playback on cleanup', async () => {
    const { root, effects } = scene()
    const playback = effects.playImageSkill('left', Category.Status)
    expect(root.querySelector('[data-battle-effect="skill-glow"]')).not.toBeNull()
    effects.reset()
    await Promise.all([playback.hit, playback.complete])
    expect(root.children).toHaveLength(0)
  })

  it('can cancel a wave without hanging either hit or completion', async () => {
    const { root, effects } = scene()
    const playback = effects.playImageSkill('right', Category.Special)
    playback.cancel()
    playback.cancel()
    await Promise.all([playback.hit, playback.complete])
    expect(root.children).toHaveLength(0)
  })
})
