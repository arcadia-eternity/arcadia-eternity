import { BattleMessageType, type BattleMessage } from '@arcadia-eternity/const'
import gsap from 'gsap'
import { expect, it, vi } from 'vitest'
import type { SkillDirector } from '@/composition/skillAnimationWait'
import { catAct, relayAct } from '../guestActs'
import hachi from '../arena-audio/hachi.mp3'
import reply from '../arena-audio/reply.mp3'
import held from '../arena-audio/held.mp3'
import deep from '../arena-audio/deep.mp3'
import mambo from '../arena-audio/mambo.mp3'
import hiss from '../arena-audio/hiss.mp3'
import swat from '../arena-audio/swat.mp3'
import ding from '../arena-audio/dingdong.mp3'
import bark from '../arena-audio/bark.mp3'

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
  ['mark_yidui', 'skill_duiduichengshuang', [hachi, hachi]],
  ['mark_shunzi', 'skill_yifanfengshun', [hachi, reply, held]],
  ['mark_wudui', 'skill_wucongxiashou', [hachi, mambo]],
  ['mark_baozi', 'skill_yizhiqianjin', [deep, deep, deep]],
] as const)('sings the observed %s roll and repeats it on the matching move', (baseMarkId, skill, notes) => {
  const { run, play } = stage()
  const direct = catAct(true, play)
  run(direct, 'skill_zhitouzi', 'right', false, [
    { type: BattleMessageType.MarkApply, data: { baseMarkId } } as BattleMessage,
  ])
  run(direct, skill, 'right')
  expect(play.mock.calls.map(([src]) => src)).toEqual([...notes, ...notes])
  expect(play.mock.calls.every(([, , rate]) => rate === 2)).toBe(true)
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
