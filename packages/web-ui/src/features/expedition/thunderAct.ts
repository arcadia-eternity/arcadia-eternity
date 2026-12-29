import gsap from 'gsap'
import { h, render } from 'vue'
import type { SkillDirector } from '@/composition/skillAnimationWait'
import ThunderEffects from './ThunderEffects.vue'
import { arenaStance } from './arenaStance'

export function thunderAct(blue: boolean): SkillDirector {
  return ({ side, skill, actor, target, missed }) => {
    if ((side === 'right') !== blue || skill !== 'skill_leishentianmingshan') return

    return (tl, hit) => {
      const home = arenaStance(actor)
      const foe = arenaStance(target)
      const sign = blue ? -1 : 1
      const foot = blue ? 1600 - home.x : home.x
      const distance = 1600 - home.x - foe.x
      const strike = missed ? distance - foe.halfWidth - 162 : distance
      const landing = strike - home.halfWidth - (missed ? 35 : foe.halfWidth)
      const jump = home.height > 200 ? 96 : 176
      const origin = actor.style.transformOrigin
      const pivot = (height: number) => `${foot}px ${home.floor - height}px`
      const host = document.createElement('div')
      actor.parentElement!.append(host)
      render(
        h(ThunderEffects, {
          blue,
          foot,
          floor: home.floor,
          height: home.height,
          halfWidth: home.halfWidth,
          strike,
          landing,
          jump,
        }),
        host,
      )
      const part = gsap.utils.selector(host)
      const rest = { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 }
      const impact = 1.68

      // Announce the knockout. The first attempt produces a tiny spark.
      tl.set(actor, { transformOrigin: pivot(0) })
        .to(actor, { scaleX: 1.17, scaleY: 0.73, rotation: -10 * sign, duration: 0.14 }, 0)
        .to(actor, { scaleX: 0.89, scaleY: 1.17, rotation: 9 * sign, duration: 0.11 }, 0.14)
        .to(actor, { ...rest, duration: 0.21, ease: 'back.out(2)' }, 0.25)
        .fromTo(part('.cry'), { scale: 0.12 }, { opacity: 1, scale: 1, ease: 'back.out(2)', duration: 0.16 }, 0.14)
        .set(part('.burst'), { opacity: 0 }, 0.38)
        .set(part('.flare'), { opacity: 1 }, 0.38)
        .to(part('.spark'), { opacity: 1, y: -26, duration: 0.09 }, 0.46)
        .to(part('.spark'), { opacity: 0, y: -46, duration: 0.13 }, 0.55)
        .set(part('.burst'), { opacity: 1 }, 0.72)
        .set(part('.flare'), { opacity: 0 }, 0.72)
        .to(part('.cry'), { opacity: 0, scale: 0.72, duration: 0.13 }, 1.15)

      // Wind up at the feet, then carry the corona with the jumping chick.
      tl.to(part('.sky'), { opacity: 1, duration: 0.5 }, 0.71)
        .to(actor, { rotation: -11 * sign, scaleY: 0.68, scaleX: 1.19, duration: 0.32 }, 0.79)
        .fromTo(part('.corona'), { scale: 0.3 }, { opacity: 1, scale: 1, duration: 0.25 }, 0.86)
        .to(part('.corona svg'), { rotation: 205, duration: 0.76, ease: 'power1.in' }, 0.86)
        .to(actor, { scaleY: 1.09, scaleX: 0.93, rotation: 0, duration: 0.1 }, 1.11)
        .to([actor, ...part('.corona')], { y: -jump, duration: 0.28, ease: 'power2.out' }, 1.11)
        .to(actor, { rotation: 21 * sign, scaleX: 1.13, scaleY: 0.88, duration: 0.1 }, 1.39)
        .to(actor, { x: sign * landing, y: -7, duration: 0.18, ease: 'power2.in' }, impact - 0.18)
        .to(part('.corona'), { x: landing, y: -7, scale: 0.8, duration: 0.18, ease: 'power2.in' }, impact - 0.18)
        .fromTo(
          part('.trail'),
          { scaleX: 0 },
          { opacity: 1, scaleX: 1, duration: 0.18, ease: 'power2.in' },
          impact - 0.18,
        )
        .fromTo(part('.bolt'), { scaleY: 0 }, { scaleY: 1, opacity: 1, duration: 0.12, ease: 'none' }, impact - 0.12)
        .call(hit, [], impact)
        .to(part('.trail, .corona'), { opacity: 0, duration: 0.13 }, impact)
        .to(part('.bolt'), { opacity: 0, scaleX: 0.18, duration: 0.23 }, impact + 0.09)
        .to(part('.sky'), { opacity: 0, duration: 0.44 }, impact + 0.12)
      if (!missed) {
        tl.fromTo(part('.shock'), { scale: 0.2 }, { opacity: 1, scale: 1, duration: 0.1 }, impact)
          .to(part('.shock'), { opacity: 0, scale: 1.42, duration: 0.17 }, impact + 0.1)
          .to(target, { x: 66 * sign, y: -21, duration: 0.12, ease: 'power2.out' }, impact + 0.04)
          .to(target, { x: 0, y: 0, duration: 0.24, ease: 'power1.in' }, impact + 0.16)
      }

      // The chick gets more air time than its opponent. Rotate around its
      // belly for the somersault, then land on the original foot anchor.
      tl.to(actor, { scaleX: 1, scaleY: 1, rotation: 0, duration: 0.08 }, impact)
        .set(actor, { transformOrigin: pivot(home.height / 2) }, 1.76)
        .to(actor, { x: 0, rotation: -360 * sign, duration: 0.49, ease: 'power1.out' }, 1.76)
        .to(actor, { y: -jump, duration: 0.2, ease: 'power2.out' }, 1.76)
        .to(actor, { y: 0, duration: 0.29, ease: 'power1.in' }, 1.96)
        .set(actor, { transformOrigin: pivot(0), rotation: 0 }, 2.25)
        .to(actor, { scaleX: 1.3, scaleY: 0.58, duration: 0.06 }, 2.25)
        .to(actor, { ...rest, duration: 0.32, ease: 'back.out(3)' }, 2.31)

      return () => {
        render(null, host)
        host.remove()
        gsap.set(actor, rest)
        actor.style.transformOrigin = origin
        if (!missed) gsap.set(target, { x: 0, y: 0 })
      }
    }
  }
}
