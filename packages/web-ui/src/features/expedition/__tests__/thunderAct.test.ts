import { computed, ref } from 'vue'
import gsap from 'gsap'
import { afterEach, expect, it, vi } from 'vitest'
import { useBattleAnimations } from '@/composition/useBattleAnimations'
import type { useBattleStore } from '@/stores/battle'
import { thunderAct } from '../thunderAct'

function stage(blue: boolean, portrait = false) {
  const scene = document.createElement('div')
  const actor = document.createElement('div')
  const target = document.createElement('div')
  if (portrait) {
    for (const sprite of [actor, target]) {
      const img = document.createElement('div')
      img.className = 'battle-pet-fallback'
      sprite.append(img)
    }
  }
  scene.append(actor, target)
  document.body.append(scene)
  const side = blue ? 'right' : 'left'
  const cast = { actor, target, side, missed: false, skill: 'skill_leishentianmingshan' } as const
  return { scene, actor, target, cast, direct: thunderAct(blue) }
}

afterEach(() => document.body.replaceChildren())

it.each([false, true])('shouts, charges and strikes once with the bolt before rebounding (blue = %s)', blue => {
  const { scene, actor, target, cast, direct } = stage(blue, blue)
  expect(direct({ ...cast, skill: 'skill_suike' })).toBeUndefined()
  expect(direct({ ...cast, side: blue ? 'left' : 'right' })).toBeUndefined()
  const tl = gsap.timeline({ paused: true })
  const hit = vi.fn()
  const clean = direct(cast)!(tl, hit)
  tl.time(0.5, false)
  expect(scene.querySelector('img[alt="我要秒杀你！"]')).toBeTruthy()
  const cry = scene.querySelector<HTMLElement>('.cry')!
  expect(gsap.getProperty(cry, 'opacity')).toBe(1)
  // The point stays next to the speaking chick for the mirrored portrait as well.
  expect(cry.classList.contains('blue')).toBe(blue)
  expect(parseFloat(cry.style.left)).toBe(blue ? 1600 - 415 - 120 : 475 + 58)
  expect(gsap.getProperty(cry.querySelector('.flare')!, 'opacity')).toBe(1)
  tl.time(1.41, false)
  expect(Number(gsap.getProperty(actor, 'y'))).toBeLessThan(0)
  tl.time(1.64, false)
  expect(hit).not.toHaveBeenCalled()
  expect(gsap.getProperty(target, 'x')).toBe(0)
  tl.time(1.7, false)
  expect(hit).toHaveBeenCalledOnce()
  expect(gsap.getProperty(scene.querySelector('.bolt')!, 'scaleY')).toBe(1)
  expect(Math.sign(Number(gsap.getProperty(actor, 'x')))).toBe(blue ? -1 : 1)
  tl.time(1.89, false)
  expect(Math.sign(Number(gsap.getProperty(target, 'x')))).toBe(blue ? -1 : 1)
  tl.progress(1, false)
  expect(hit).toHaveBeenCalledOnce()
  expect(gsap.getProperty(actor, 'rotation')).toBe(0)
  expect(gsap.getProperty(target, 'x')).toBe(0)
  tl.kill()
  clean?.()
  expect(scene.children).toHaveLength(2)
})

it('lands short of the opponent on a miss without playing a hit reaction', () => {
  const { scene, target, cast, direct } = stage(false)
  const hit = vi.fn()
  const tl = gsap.timeline({ paused: true })
  const clean = direct({ ...cast, missed: true })!(tl, hit)
  tl.time(1.84, false)
  expect(hit).toHaveBeenCalledOnce()
  expect(tl.getTweensOf(target)).toHaveLength(0)
  expect(tl.getTweensOf(scene.querySelector('.shock')!)).toHaveLength(0)
  const bolt = scene.querySelector<SVGElement>('.bolt')!
  expect(Number.parseFloat(bolt.style.left)).toBeLessThan(650 - 48)
  tl.kill()
  clean?.()
})

it('restores the shell and removes the sky when fast playback is skipped mid-somersault', async () => {
  const { scene, actor, target, cast, direct } = stage(true)
  actor.style.transformOrigin = '30% 45%'
  const effects = useBattleAnimations(
    ref(scene),
    {} as ReturnType<typeof useBattleStore>,
    computed(() => null),
    computed(() => null),
    computed(() => 1),
  )
  const playback = effects.playTimedSkill(true, direct(cast)!)
  const tl = gsap.getTweensOf(actor)[0].parent!
  expect(tl.timeScale()).toBe(2)
  tl.pause().time(1.9, false)
  expect(gsap.getProperty(actor, 'rotation')).not.toBe(0)
  playback.cancel()
  await Promise.all([playback.hit, playback.complete])
  expect(scene.children).toHaveLength(2)
  expect(actor.style.transformOrigin).toBe('30% 45%')
  expect(gsap.getProperty(actor, 'rotation')).toBe(0)
  expect(gsap.getProperty(actor, 'x')).toBe(0)
  expect(gsap.getProperty(target, 'x')).toBe(0)
  effects.cleanup()
})
