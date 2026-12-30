import gsap from 'gsap'
import { h, render } from 'vue'
import type { SkillDirector } from '@/composition/skillAnimationWait'
import TraineeEffects from './TraineeEffects.vue'
import bounce from './bounce.mp3'
import kick from './trainee-kick.mp3'
import shoulderCue from './trainee-shoulder.mp3'
import { arenaStance } from './arenaStance'

export function traineeAct(blue: boolean, play: (source: string, gain: number, rate?: number) => void): SkillDirector {
  return ({ side, skill, actor, target, missed }) => {
    const dribble = skill === 'skill_leiguangqiu'
    if ((side === 'right') !== blue || (!dribble && skill !== 'skill_quanlichongzhuang')) return

    return (tl, hit) => {
      const home = arenaStance(actor)
      const foe = arenaStance(target)
      const sign = blue ? -1 : 1
      const foot = blue ? 1600 - home.x : home.x
      const distance = 1600 - home.x - foe.x
      const contact = distance - foe.halfWidth + 12
      const chest = -foe.height * 0.42
      const origin = actor.style.transformOrigin
      const scene = actor.closest<HTMLElement>('.battle-shell[data-motion="standard"] .battle-scene')
      const framing = scene?.style.transform ?? ''
      const host = document.createElement('div')
      host.style.cssText = `position:absolute;left:${foot}px;top:${home.floor}px;transform:scaleX(${sign});z-index:12`
      actor.parentElement!.append(host)
      render(h(TraineeEffects, { blue, dribble }), host)
      const part = gsap.utils.selector(host)
      const normal = { scaleX: 1, scaleY: 1, rotation: 0, x: 0, y: 0 }
      tl.set(actor, { transformOrigin: `${foot}px ${home.floor}px` })
      if (scene) {
        // Leave the portrait layout's individual CSS scale and translate intact.
        const camera = { zoom: 0 }
        const follow = () => {
          const pan = sign * camera.zoom * (dribble ? 325 : -240)
          scene.style.transform = `translate(${pan}px,${-camera.zoom * 75}px) scale(${1 + camera.zoom})`
        }
        tl.to(
          camera,
          { zoom: dribble ? 0.22 : 0.4, duration: dribble ? 0.31 : 0.57, ease: 'power2.inOut', onUpdate: follow },
          0,
        ).to(
          camera,
          { zoom: 0, duration: dribble ? 0.38 : 0.52, ease: 'power2.inOut', onUpdate: follow },
          dribble ? 1.58 : 1.65,
        )
      }
      function pose(
        at: number,
        duration: number,
        x: number,
        y: number,
        angle: number,
        sx: number,
        sy: number,
        ease = 'power2.out',
      ) {
        tl.to(actor, { duration, x: x * sign, y, rotation: angle * sign, scaleX: sx, scaleY: sy, ease }, at)
      }
      function dust(at: number, x: number) {
        tl.fromTo(
          part('.dust'),
          { opacity: 1, scale: 0.36, x },
          { scale: 1.24, opacity: 0, duration: 0.22, ease: 'power1.out', immediateRender: false },
          at,
        )
      }
      function rush(start: number, duration: number, x: number, y: number, endY = y) {
        const rotation = (Math.atan2(endY - y, contact - x) * 180) / Math.PI
        tl.fromTo(
          part('.streak'),
          { opacity: 1, x, y, rotation, scaleX: 0.06 },
          { x: contact, y: endY, scaleX: 1.15, duration, ease: 'power2.in', immediateRender: false },
          start,
        ).to(part('.streak'), { scaleX: 0.1, opacity: 0, duration: 0.12 }, start + duration)
      }

      if (dribble) {
        const ball = part('.ball')
        const shade = part('.shade')
        const reach = home.halfWidth + 34
        const wing = -home.height * 0.43
        tl.fromTo(ball, { scale: 0, x: reach, y: wing - 28 }, { scale: 1, duration: 0.14, ease: 'back.out(2)' }, 0).set(
          shade,
          { x: reach, scale: 0.55, opacity: 0.23 },
          0,
        )
        // Cross in front, slip behind the shell, then pound the ball straight
        // down on the same side. X stays continuous through floor contact.
        function pound(at: number, x: number, catchX: number, catchY: number, flight: number, strength: number) {
          const down = 0.145
          const up = at + 0.04
          tl.to([ball, shade], { x, duration: down, ease: 'power1.in' }, at - down)
            .to(ball, { y: -38, scaleY: 1.12, scaleX: 0.93, duration: down, ease: 'power1.in' }, at - down)
            .to(shade, { opacity: 0.52, scale: 1.1, duration: down }, at - down)
            .call(() => play(bounce, strength), [], at)
            .to(ball, { scaleY: 0.7, scaleX: 1.24, y: -27, duration: 0.04 }, at)
            .to(ball, { scaleY: 1, scaleX: 1, duration: 0.065 }, up)
            .to([ball, shade], { x: catchX, duration: flight, ease: 'none' }, up)
            .to(ball, { y: catchY, duration: flight, ease: 'power1.out' }, up)
            .to(shade, { opacity: 0.22, scale: 0.6, duration: flight }, up)
          dust(at, x)
        }
        pose(0, 0.16, 16, 0, 9, 0.97, 1.08)
        pose(0.16, 0.15, 26, 0, 15, 1.18, 0.74, 'power1.in')
        pose(0.31, 0.22, -24, -12, -14, 0.96, 1.06)
        pose(0.56, 0.15, -36, 0, -18, 1.18, 0.72, 'power1.in')
        pose(0.71, 0.18, 19, -5, 12, 0.98, 1.03)
        pose(0.89, 0.15, 35, 0, 21, 1.24, 0.63, 'power1.in')
        pound(0.31, 4, -reach - 28, wing - 38, 0.21, 0.84)
        tl.set(host, { zIndex: 8 }, 0.55).set(host, { zIndex: 12 }, 0.88)
        pound(0.71, -8, reach + 25, wing - 6, 0.14, 0.64)
        const crown = -home.height * 1.1 - 49
        pound(1.04, reach + 15, 8, crown, 0.31, 1)
        tl.to(part('.ball svg'), { rotation: -320, duration: 0.56, ease: 'none' }, 0)
          .to(part('.ball svg'), { rotation: 165, duration: 0.48, ease: 'none' }, 0.56)
          .to(part('.ball svg'), { rotation: -585, duration: 0.63, ease: 'none' }, 1.04)
        // Spin on the eggshell, then flick the ball into the opponent.
        pose(1.04, 0.25, 0, -21, -3, 0.94, 1.1)
        pose(1.31, 0.14, 0, -10, 0, 1, 1.13)
        pose(1.52, 0.1, -17, 0, -12, 1.16, 0.79)
        pose(1.62, 0.1, 49, -22, 16, 0.98, 1.16)
        pose(1.78, 0.24, 0, 0, 0, 1, 1)
        tl.to(ball, { x: -20, y: crown + 50, duration: 0.1, ease: 'power1.in' }, 1.52)
          .to(ball, { x: 82, y: crown - 14, duration: 0.1 }, 1.62)
          .to(
            ball,
            {
              x: contact,
              y: missed ? -foe.height - 64 : chest,
              scaleX: 1.35,
              scaleY: 0.92,
              duration: 0.23,
              ease: 'power2.in',
            },
            1.72,
          )
          .to(shade, { opacity: 0, duration: 0.13 }, 1.52)
          .to(
            ball,
            {
              opacity: 0,
              x: missed ? distance + 370 : contact - 105,
              y: -foe.height - 150,
              scale: 0.4,
              duration: 0.23,
            },
            1.95,
          )
        if (!missed) rush(1.72, 0.23, 82, crown - 14, chest)
      } else {
        // Align the last word with the shoulder impact at 1.53s.
        tl.call(() => play(shoulderCue, 0.8, tl.timeScale()), [], 0.12)
        const end = contact - home.halfWidth * 0.76
        const near = end - 164
        const shoulder = -home.height * 0.5
        pose(0, 0.17, -42, 0, -16, 1.16, 0.76)
        dust(0.17, -35)
        pose(0.17, 0.23, near - 66, -36, 17, 0.92, 1.08, 'power2.in')
        pose(0.4, 0.08, near - 20, -20, 0, 0.08, 1)
        pose(0.48, 0.09, near, 0, -11, -1.15, 0.82)
        dust(0.55, near)
        for (const beat of [0.61, 0.88]) {
          pose(beat, 0.075, near + 30, -7, 15, -1.04, 1.09)
          pose(beat + 0.12, 0.12, near, 0, -10, -1.09, 0.93)
          tl.fromTo(
            part('.swing'),
            { opacity: 1, x: near + home.halfWidth, y: shoulder, scale: 0.6, rotation: 28 },
            {
              x: near + home.halfWidth + 40,
              scale: 1.18,
              opacity: 0,
              rotation: -16,
              duration: 0.22,
              immediateRender: false,
            },
            beat,
          )
        }
        tl.fromTo(
          part('.puzzle'),
          { opacity: 1, x: distance + 15, y: -foe.height - 108, scale: 0 },
          { scale: 1, duration: 0.17, ease: 'back.out(3)', immediateRender: false },
          1.02,
        ).to(part('.puzzle'), { scale: 0, opacity: 0, duration: 0.075 }, 1.46)
        pose(1.21, 0.16, near - 62, 0, -20, -1.17, 0.74, 'power1.in')
        tl.set(host, { zIndex: 8 }, 1.39)
        dust(1.39, near - 55)
        if (!missed) rush(1.39, 0.14, near - 55, shoulder)
        pose(1.39, 0.14, missed ? near + 28 : end, -7, 23, -0.98, 1.12, 'power2.in')
        tl.set(host, { zIndex: 12 }, 1.53)
        pose(1.65, 0.16, near, -38, -16, -0.89, 1.1)
        pose(1.81, 0.08, near * 0.7, -51, 0, 0.1, 1)
        pose(1.89, 0.21, 0, 0, 9, 1.17, 0.79, 'power1.in')
        dust(2.09, 0)
        pose(2.1, 0.18, 0, 0, 0, 1, 1)
      }

      const impact = dribble ? 1.95 : 1.53
      tl.call(hit, [], impact)
      if (!missed) {
        if (dribble) tl.call(() => play(kick, 0.9), [], impact)
        const force = dribble ? 30 : 94
        tl.fromTo(
          part('.impact'),
          { opacity: 1, scale: 0.28, x: contact, y: chest },
          { scale: dribble ? 0.72 : 1.12, rotation: 12, duration: 0.075, immediateRender: false },
          impact,
        )
          .to(part('.impact'), { opacity: 0, scale: 1.28, duration: 0.15 }, impact + 0.115)
          .set(host, { zIndex: 4 }, impact + 0.075)
          .to(target, { x: sign * force, y: -force * 0.42, duration: 0.12, ease: 'power2.out' }, impact + 0.06)
          .to(target, { x: 0, y: 0, duration: 0.23, ease: 'power1.in' }, impact + 0.18)
      }
      return () => {
        render(null, host)
        host.remove()
        gsap.set(actor, normal)
        actor.style.transformOrigin = origin
        if (scene) scene.style.transform = framing
        if (!missed) gsap.set(target, { x: 0, y: 0 })
      }
    }
  }
}
