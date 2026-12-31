import { BattleMessageType, type BattleMessage } from '@arcadia-eternity/const'
import gsap from 'gsap'
import { expect, it, vi } from 'vitest'
import type { SkillDirector } from '@/composition/skillAnimationWait'
import { catAct, courtyardAct, relayAct } from '../guestActs'
import hachi from '../arena-audio/hachi.mp3'
import reply from '../arena-audio/reply.mp3'
import held from '../arena-audio/held.mp3'
import hiss from '../arena-audio/hiss.mp3'
import swat from '../arena-audio/swat.mp3'
import ding from '../arena-audio/dingdong.mp3'
import bark from '../arena-audio/bark.mp3'
import crisp from '../arena-audio/special/crisp.mp3'
import bright from '../arena-audio/special/bright.mp3'
import longCall from '../arena-audio/special/long.mp3'
import soft from '../arena-audio/special/soft.mp3'
import stop from '../arena-audio/special/stop.mp3'
import inside from '../arena-audio/special/inside.mp3'
import outside from '../arena-audio/special/outside.mp3'
import lilt from '../arena-audio/special/lilt.mp3'
import firstCall from '../arena-audio/special/nameruto-first.mp3'
import nameruto from '../arena-audio/special/nameruto.mp3'

function stage() {
  const actor = document.createElement('div')
  const target = document.createElement('div')
  const scene = document.createElement('div')
  scene.append(actor, target)
  const play = vi.fn()
  function run(
    direct: SkillDirector,
    skill: string,
    side: 'left' | 'right',
    missed = false,
    messages?: BattleMessage[],
  ) {
    const hit = vi.fn()
    const tl = gsap.timeline({ paused: true }).timeScale(2)
    const clean = direct({ actor, target, side, missed, skill, messages })!(tl, hit)
    tl.progress(1, false)
    expect(hit).toHaveBeenCalledOnce()
    tl.kill()
    clean?.()
    expect(scene.children).toHaveLength(2)
    expect(gsap.getProperty(actor, 'x')).toBe(0)
    expect(gsap.getProperty(target, 'x')).toBe(0)
  }
  return { play, run }
}

it.each([
  ['mark_yidui', 'skill_duiduichengshuang', [hachi, reply], [crisp, bright]],
  ['mark_shunzi', 'skill_yifanfengshun', [hachi, reply, held], [crisp, bright, longCall]],
  ['mark_wudui', 'skill_wucongxiashou', [held], [soft]],
  ['mark_baozi', 'skill_yizhiqianjin', [hachi, hachi, hachi], [bright, bright, bright]],
] as const)('answers the observed %s roll with a different take', (baseMarkId, skill, roll, answer) => {
  const { run, play } = stage()
  const direct = catAct(true, play)
  run(direct, 'skill_zhitouzi', 'right', false, [
    { type: BattleMessageType.MarkApply, data: { baseMarkId } } as BattleMessage,
  ])
  run(direct, skill, 'right')
  expect(play.mock.calls.map(([src]) => src)).toEqual([...roll, ...answer])
  expect(play.mock.calls.every(([, , rate]) => rate === 2)).toBe(true)
})

it.each([
  ['first', firstCall],
  ['second', nameruto],
] as const)('plays the %s sung take exactly once on the third call', (take, clip) => {
  const { run, play } = stage()
  const direct = catAct(false, play, take)
  for (let i = 0; i < 5; i++) run(direct, 'skill_duiduichengshuang', 'left')
  expect(play.mock.calls.map(([src]) => src)).toEqual([hachi, reply, crisp, bright, clip, lilt, soft, reply, bright])
})

it('takes the grill away only after both cats finish hissing in round four', () => {
  const { run, play } = stage()
  const take = vi.fn()
  const direct = courtyardAct(true, play, take)
  run(direct, 'skill_changmingbuzhi', 'left')
  run(direct, 'skill_changmingbuzhi', 'right')
  const messages = [{ type: BattleMessageType.SkillUse, turn: 4 } as BattleMessage]
  run(direct, 'skill_tianhuo', 'left', false, messages)
  expect(take).not.toHaveBeenCalled()
  run(direct, 'skill_tianhuo', 'right', false, messages)
  expect(take).toHaveBeenCalledOnce()
  expect(play.mock.calls.map(([src]) => src)).toEqual([outside, inside, hiss, hiss, stop])
})

it.each([true, false])('hisses on the charging side and only slaps on contact (blue %s)', blue => {
  const { run, play } = stage()
  const direct = catAct(blue, play)
  const side = blue ? 'left' : 'right'
  run(direct, 'skill_tianhuo', side)
  run(direct, 'skill_huoliezitai', side, true)
  run(direct, 'skill_huoliezitai', side)
  expect(play.mock.calls.map(([src]) => src)).toEqual([hiss, swat])
})

it('announces the chicken and the reserve once per entrance', () => {
  const { run, play } = stage()
  const direct = relayAct(false, play)
  run(direct, 'skill_yaoling', 'left')
  run(direct, 'skill_shengbo', 'left')
  expect(
    direct({
      side: 'left',
      skill: 'skill_shengbo',
      actor: document.createElement('div'),
      target: document.createElement('div'),
      missed: false,
    }),
  ).toBeUndefined()
  expect(play.mock.calls.map(([src]) => src)).toEqual([ding, bark])
})

it('holds the sound wave through the long vowel before releasing the hit', () => {
  const actor = document.createElement('div')
  const target = document.createElement('div')
  document.createElement('div').append(actor, target)
  const play = vi.fn()
  const hit = vi.fn()
  const tl = gsap.timeline({ paused: true })
  const action = relayAct(true, play)({ actor, target, side: 'right', skill: 'skill_shengbo', missed: false })!
  const clean = action(tl, hit)
  tl.time(1.4, false)
  expect(play).toHaveBeenCalledWith(bark, expect.any(Number), 1)
  expect(hit).not.toHaveBeenCalled()
  tl.time(1.55, false)
  expect(hit).toHaveBeenCalledOnce()
  tl.kill()
  clean?.()
})
