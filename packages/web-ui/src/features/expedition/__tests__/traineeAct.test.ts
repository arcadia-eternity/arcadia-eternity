import { computed, ref } from 'vue'
import gsap from 'gsap'
import { afterEach, expect, it, vi } from 'vitest'
import type { useBattleStore } from '@/stores/battle'
import { useBattleAnimations } from '@/composition/useBattleAnimations'
import { traineeAct } from '../traineeAct'

function stage(blue = false) {
  const shell = document.createElement('div')
  shell.className = 'battle-shell'
  shell.dataset.motion = 'standard'
  const scene = document.createElement('div')
  scene.className = 'battle-scene'
  const actor = document.createElement('div')
  const target = document.createElement('div')
  scene.append(actor, target)
  shell.append(scene)
  document.body.append(shell)
  const bounce = vi.fn()
  const direct = traineeAct(blue, bounce)
  const side = blue ? 'right' : 'left'
  const cast = { actor, target, side, missed: false } as const
  return { scene, actor, target, direct, bounce, cast }
}

afterEach(() => document.body.replaceChildren())

it.each([false, true])('crosses the floor three times before hitting, with blue = %s', blue => {
  const { direct, cast, scene, bounce, target } = stage(blue)
  const skill = 'skill_leiguangqiu'
  expect(direct({ ...cast, skill, side: blue ? 'left' : 'right' })).toBeUndefined()
  expect(direct({ ...cast, skill: 'skill_shengbo' })).toBeUndefined()
  const hit = vi.fn()
  const tl = gsap.timeline({ paused: true })
  const clean = direct({ ...cast, skill })!(tl, hit)
  tl.time(1.45, false)
  expect(bounce).toHaveBeenCalledTimes(3)
  expect(hit).not.toHaveBeenCalled()
  expect(scene.querySelector('[aria-label="篮球"]')).toBeTruthy()
  tl.time(2.14, false)
  expect(hit).toHaveBeenCalledOnce()
  expect(Math.sign(Number(gsap.getProperty(target, 'x')))).toBe(blue ? -1 : 1)
  tl.kill()
  clean?.()
  expect(scene.children).toHaveLength(2)
  expect(gsap.getProperty(target, 'x')).toBe(0)
  expect(scene.style.transform).toBe('')
})

it('turns away before the shoulder check and restores both fighters if skipped during the feint', async () => {
  const { scene, actor, target, direct, cast } = stage()
  const effects = useBattleAnimations(
    ref(scene),
    {} as ReturnType<typeof useBattleStore>,
    computed(() => null),
    computed(() => null),
    computed(() => 1),
  )
  const action = direct({ ...cast, skill: 'skill_quanlichongzhuang' })!
  const playback = effects.playTimedSkill(true, action)
  const tl = gsap.getTweensOf(actor)[0].parent!
  expect(tl.timeScale()).toBe(2)
  tl.time(1.24, false)
  expect(Number(gsap.getProperty(actor, 'scaleX'))).toBeLessThan(0)
  expect(gsap.getProperty(target, 'x')).toBe(0)
  expect(scene.style.transform).not.toBe('')
  playback.cancel()
  await Promise.all([playback.hit, playback.complete])
  expect(scene.children).toHaveLength(2)
  expect(scene.style.transform).toBe('')
  expect(gsap.getProperty(actor, 'scaleX')).toBe(1)
  expect(gsap.getProperty(actor, 'x')).toBe(0)
  effects.cleanup()
})

it('cues a miss without showing a false impact or knocking the opponent back', () => {
  const { scene, target, direct, cast } = stage(true)
  const hit = vi.fn()
  const tl = gsap.timeline({ paused: true })
  const clean = direct({ ...cast, missed: true, skill: 'skill_quanlichongzhuang' })!(tl, hit)
  tl.time(1.71, false)
  expect(hit).toHaveBeenCalledOnce()
  expect(tl.getTweensOf(target)).toHaveLength(0)
  expect(tl.getTweensOf(scene.querySelector('.impact')!)).toHaveLength(0)
  tl.kill()
  clean?.()
})
