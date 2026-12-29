import gsap from 'gsap'
import { computed, ref } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { useBattleAnimations } from '@/composition/useBattleAnimations'
import type { useBattleStore } from '@/stores/battle'
import { playTransformation } from '../playTransformation'

function stage() {
  const actor = document.createElement('div')
  const pose = document.createElement('div')
  actor.append(pose)
  document.body.append(actor)
  const effects = useBattleAnimations(
    ref(actor),
    {} as ReturnType<typeof useBattleStore>,
    computed(() => null),
    computed(() => null),
    computed(() => 1),
  )
  const timeline = () => gsap.getTweensOf(pose)[0].parent!
  return { actor, pose, effects, timeline }
}

afterEach(() => document.body.replaceChildren())

it('covers the old sprite before swapping and cleans up even if the reveal is skipped', async () => {
  const { actor, pose, effects, timeline } = stage()
  const swap = vi.fn(async () => {
    expect(pose.style.opacity).toBe('0')
  })
  const finished = playTransformation(actor, 'left', 'standard', true, effects.playTimedSkill, swap)
  const light = actor.querySelector('[data-battle-effect="transform"]')!
  expect(light.isConnected).toBe(true)
  expect(timeline().timeScale()).toBe(2)
  expect(swap).not.toHaveBeenCalled()
  timeline().progress(1, false)
  await flushPromises()
  expect(swap).toHaveBeenCalledOnce()
  timeline().pause().time(0.1, false)
  effects.reset()
  await finished
  expect(actor.childElementCount).toBe(1)
  expect(pose.style.opacity).toBe('')
  expect(pose.style.filter).toBe('')
  effects.cleanup()
})

it('leaves no silhouette after cancellation before the new player is ready', async () => {
  const { actor, pose, effects, timeline } = stage()
  pose.style.filter = 'contrast(1.2)'
  const controller = new AbortController()
  const finished = playTransformation(actor, 'right', 'simple', false, effects.playTimedSkill, async () => {
    controller.signal.throwIfAborted()
  })
  timeline().pause().time(0.45, false)
  controller.abort()
  effects.reset()
  await expect(finished).rejects.toMatchObject({ name: 'AbortError' })
  expect(actor.childElementCount).toBe(1)
  expect(pose.style.opacity).toBe('')
  expect(pose.style.filter).toBe('contrast(1.2)')
  effects.cleanup()
})

it('retains the handoff without a flash when motion is reduced', async () => {
  const { actor, effects } = stage()
  const swap = vi.fn(async () => {})
  const play = vi.fn(effects.playTimedSkill)
  await playTransformation(actor, 'right', 'reduced', false, play, swap)
  expect(swap).toHaveBeenCalledOnce()
  expect(play).not.toHaveBeenCalled()
  effects.cleanup()
})
