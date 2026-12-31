import { BattleMessageType } from '@arcadia-eternity/const'
import gsap from 'gsap'
import { h, render } from 'vue'
import type { SkillDirector } from '@/composition/skillAnimationWait'
import GuestEffects from './GuestEffects.vue'
import { arenaStance } from './arenaStance'
import hachi from './arena-audio/hachi.mp3'
import reply from './arena-audio/reply.mp3'
import held from './arena-audio/held.mp3'
import hiss from './arena-audio/hiss.mp3'
import swat from './arena-audio/swat.mp3'
import ding from './arena-audio/dingdong.mp3'
import bark from './arena-audio/bark.mp3'
import crisp from './arena-audio/special/crisp.mp3'
import bright from './arena-audio/special/bright.mp3'
import longCall from './arena-audio/special/long.mp3'
import soft from './arena-audio/special/soft.mp3'
import lilt from './arena-audio/special/lilt.mp3'
import firstCall from './arena-audio/special/nameruto-first.mp3'
import nameruto from './arena-audio/special/nameruto.mp3'
import inside from './arena-audio/special/inside.mp3'
import outside from './arena-audio/special/outside.mp3'
import stop from './arena-audio/special/stop.mp3'

type Play = (source: string, gain: number, rate?: number) => void
type Cast = Parameters<SkillDirector>[0]
// Durations include the original syllable tails. The animation clock also drives fast playback.
const voices = new Map([
  [hachi, { duration: 0.52, lift: 64 }],
  [reply, { duration: 0.5, lift: 100 }],
  [held, { duration: 1.13, lift: 145 }],
  [crisp, { duration: 0.51, lift: 94 }],
  [bright, { duration: 0.49, lift: 121 }],
  [longCall, { duration: 1.14, lift: 168 }],
  [lilt, { duration: 0.83, lift: 88 }],
  [soft, { duration: 0.77, lift: 55 }],
])
// Each full take uses one audio clip. The three accents land at different times.
const accents = new Map([
  [
    firstCall,
    [
      { duration: 1.03, lift: 92 },
      { duration: 1.42, lift: 154 },
      { duration: 0.64, lift: 105 },
    ],
  ],
  [
    nameruto,
    [
      { duration: 1.04, lift: 70 },
      { duration: 1.5, lift: 122 },
      { duration: 0.39, lift: 165 },
    ],
  ],
])
// Keep the roll's rhythm but change the delivery when the cat answers it.
const notes: Record<string, string[][]> = {
  mark_yidui: [
    [hachi, reply],
    [crisp, bright],
    [lilt, soft],
    [reply, bright],
  ],
  mark_shunzi: [
    [hachi, reply, held],
    [crisp, bright, longCall],
    [hachi, bright, soft],
  ],
  mark_wudui: [[held], [soft], [longCall], [lilt]],
  mark_baozi: [
    [hachi, hachi, hachi],
    [bright, bright, bright],
    [crisp, crisp, crisp],
  ],
}
const replies: Record<string, string> = {
  skill_duiduichengshuang: 'mark_yidui',
  skill_yifanfengshun: 'mark_shunzi',
  skill_wucongxiashou: 'mark_wudui',
  skill_yizhiqianjin: 'mark_baozi',
}

export function catAct(blue: boolean, play: Play, encore?: 'first' | 'second'): SkillDirector {
  const counts = new Map<string, number>()
  let phrases = 0
  return cast => {
    const { skill, side, messages } = cast
    if ((side === 'right') !== blue) {
      if (skill === 'skill_tianhuo') return act(cast, play, 'hiss', [hiss])
      if (skill === 'skill_huoliezitai') return act(cast, play, 'slap', [swat])
      return
    }
    // Read the roll from this cast only. The worker may already know the entire match.
    const roll = messages?.find(m => m.type === BattleMessageType.MarkApply && notes[m.data.baseMarkId])
    const key =
      skill === 'skill_zhitouzi' && roll?.type === BattleMessageType.MarkApply ? roll.data.baseMarkId : replies[skill]
    const takes = notes[key]
    if (takes) {
      if (encore && ++phrases === 3) return act(cast, play, 'song', [encore === 'first' ? firstCall : nameruto])
      const next = counts.get(key) ?? 0
      counts.set(key, next + 1)
      return act(cast, play, 'song', takes[next % takes.length])
    }
  }
}

export function courtyardAct(blue: boolean, play: Play, takeGrill: () => void): SkillDirector {
  const lastRound = new Set<Cast['side']>()
  return cast => {
    if (cast.skill !== 'skill_tianhuo' && cast.skill !== 'skill_changmingbuzhi') return
    const turn = cast.messages?.find(m => m.type === BattleMessageType.SkillUse)?.turn
    if (turn === 4) lastRound.add(cast.side)
    const short = (cast.side === 'right') === blue
    const call = cast.skill === 'skill_tianhuo' ? hiss : short ? inside : outside
    const perform = act(cast, play, 'hiss', [call], call === hiss ? '哈——！' : short ? '老吴——' : '老——吴——')
    if (lastRound.size < 2) return perform
    return (tl, hit) => {
      const cleanup = perform(tl, hit)
      tl.call(() => {
        takeGrill()
        play(stop, 0.8, tl.timeScale())
      }).to({}, { duration: 1.7 })
      return cleanup
    }
  }
}

export function relayAct(blue: boolean, play: Play): SkillDirector {
  let announced = false
  return cast => {
    if ((cast.side === 'right') !== blue) return
    if (cast.skill === 'skill_yaoling') return act(cast, play, 'call', [ding])
    if (announced || !['skill_shengbo', 'skill_quanlichongzhuang'].includes(cast.skill)) return
    announced = true
    return act(cast, play, 'call', [bark])
  }
}

function act(
  cast: Cast,
  play: Play,
  kind: 'song' | 'hiss' | 'slap' | 'call',
  clips: string[],
  line?: string,
): NonNullable<ReturnType<SkillDirector>> {
  return (tl, hit) => {
    const { actor, target, side, missed } = cast
    const home = arenaStance(actor)
    const foe = arenaStance(target)
    const sign = side === 'left' ? 1 : -1
    const x = sign === 1 ? home.x : 1600 - home.x
    const distance = 1600 - home.x - foe.x
    const origin = actor.style.transformOrigin
    const host = document.createElement('div')
    host.style.cssText = `position:absolute;pointer-events:none;left:${x}px;top:${home.floor}px;transform:scaleX(${sign});z-index:12`
    actor.parentElement!.append(host)
    render(h(GuestEffects, { kind, line, reverse: sign < 0 }), host)
    const part = gsap.utils.selector(host)
    const rest = { scaleX: 1, scaleY: 1, x: 0, y: 0, rotation: 0 }
    tl.set(actor, { transformOrigin: `${x}px ${home.floor}px` })
    const voice = (index: number, time: number) => {
      tl.call(() => play(clips[index], kind === 'song' ? 0.65 : 0.92, tl.timeScale()), [], time)
    }
    if (kind === 'song') {
      const symbols = part('.note')
      tl.set(symbols, { opacity: 0 })
      let finish = 0.1
      const beats = accents.get(clips[0]) ?? clips.map(clip => voices.get(clip)!)
      beats.forEach(({ duration, lift }, i) => {
        const t = finish
        finish += duration
        if (i < clips.length) voice(i, t)
        tl.to(actor, { scaleY: 0.82, scaleX: 1.14, duration: 0.085 }, t - 0.09)
          .to(actor, { scaleY: 1.09, scaleX: 0.94, y: -lift * 0.18, duration: 0.07 }, t)
          .to(actor, { ...rest, duration: 0.08 }, t + 0.07)
          .fromTo(
            symbols[i],
            { x: home.halfWidth, y: -home.height * 0.7, scale: 0.3, rotation: -18 },
            {
              opacity: 1,
              x: home.halfWidth + 66 + i * 62,
              y: -home.height - lift,
              scale: 1,
              rotation: 16,
              duration: 0.23,
              ease: 'back.out(2)',
            },
            t,
          )
          .to(symbols[i], { y: '-=36', opacity: 0, duration: 0.22 }, finish - 0.22)
      })
      tl.call(hit, [], finish - 0.12)
    } else if (kind === 'slap') {
      const end = distance - foe.halfWidth - (missed ? 180 : 0)
      const y = foe.floor - home.floor - foe.height * 0.52
      tl.set(part('.slashes'), { opacity: 0 })
        .to(actor, { scaleY: 0.65, scaleX: 1.23, x: -sign * 34, duration: 0.2 }, 0)
        .to(actor, { ...rest, x: sign * (end - home.halfWidth), y: -42, duration: 0.27, ease: 'power2.in' }, 0.2)
        .fromTo(
          part('.paw'),
          { x: home.halfWidth, y: -home.height, scale: 0, rotation: -70 },
          { x: end - 55, y: y - 111, rotation: -18, scale: 1.2, duration: 0.22 },
          0.2,
        )
        .to(part('.paw'), { x: end + 20, y, rotation: 57, duration: 0.09, ease: 'power2.in' }, 0.42)
        .call(hit, [], 0.51)
        .to(part('.paw'), { scale: 0, opacity: 0, duration: 0.18 }, 0.59)
        .to(actor, { ...rest, duration: 0.38, ease: 'power2.out' }, 0.61)
      if (!missed) {
        voice(0, 0.23)
        tl.fromTo(
          part('.slashes'),
          { x: end - 60, y: y - 65, opacity: 1 },
          { x: end + 82, y: y + 42, opacity: 0, duration: 0.25, immediateRender: false },
          0.51,
        )
          .to(target, { x: sign * 68, y: -25, duration: 0.1 }, 0.51)
          .to(target, { x: 0, y: 0, duration: 0.21 }, 0.61)
      }
    } else {
      const angry = kind === 'hiss'
      // Leave room for the sustained last syllable before the skill impact.
      const hold = clips[0] === bark ? 0.55 : clips[0] === outside ? 0.44 : 0
      const fx = part(angry ? '.snarl' : '.call')
      const y = angry ? -home.height - 80 : -home.height * 0.65
      if (clips.length) voice(0, 0.08)
      tl.to(actor, { scaleX: 1.17, scaleY: 0.76, duration: 0.12 }, 0)
        .to(actor, { scaleX: 0.94, scaleY: 1.13, rotation: sign * 9, duration: 0.15 }, 0.12)
        .to(actor, { ...rest, duration: 0.29, ease: 'back.out(2)' }, 0.58 + hold)
        .fromTo(
          fx,
          { x: angry ? 0 : home.halfWidth, y, scale: 0.05, opacity: 0 },
          { scale: 1, opacity: 1, duration: 0.19, ease: 'back.out(2)' },
          0.09,
        )
        .call(hit, [], angry ? 0.61 : 0.96 + hold)
        .to(fx, { scale: 0.6, opacity: 0, duration: 0.17 }, (angry ? 0.72 : 0.95) + hold)
      if (angry) {
        part('.ear').forEach(ear =>
          tl.fromTo(ear, { rotation: -40, svgOrigin: '48 -19' }, { rotation: 6, duration: 0.16 }, 0.23),
        )
        tl.to(fx, { x: 5, repeat: 7, yoyo: true, duration: 0.044 }, 0.31)
      } else tl.to(fx, { x: '+=78', duration: 0.6 + hold }, 0.29)
    }
    return () => {
      render(null, host)
      host.remove()
      gsap.set(actor, rest)
      actor.style.transformOrigin = origin
      if (kind === 'slap' && !missed) gsap.set(target, { x: 0, y: 0 })
    }
  }
}
