import { expect, it } from 'vitest'
import {
  BattleMessageType,
  EffectTrigger,
  TurnContext,
  defineNativeEffect,
  executeTurnOperation,
  type effectId,
} from '@arcadia-eternity/battle/engine'
import { petBattle, waitTurn } from './original-pet-battle'

function fixture(targetFirst: boolean) {
  const castId = 'skill_guanghuizhiying'
  const { battle, owner, opponent } = petBattle('pet_guangyite', [castId])
  const target = opponent.activePet
  const cast = owner.activePet.skills[0]
  const response = target.skills[0]
  for (const pet of [owner.activePet, target]) {
    pet.attributeSystem.updateBaseValue('maxHp', 10000)
    pet.currentHp = 10000
  }
  function setSpeed(targetFirst: boolean) {
    owner.activePet.attributeSystem.updateBaseValue('spe', targetFirst ? 100 : 200)
    target.attributeSystem.updateBaseValue('spe', targetFirst ? 200 : 100)
  }
  setSpeed(targetFirst)
  cast.priority = response.priority = 0
  let hit = true
  cast.effects.push(
    defineNativeEffect({
      id: 'fixture/guanghuizhiying/cast-outcome' as effectId,
      triggers: [EffectTrigger.BeforeUseSkillCheck],
      when: context => context.parent.skill === cast && !hit,
      apply: context => context.parent.setSureMiss(),
    }),
  )
  const users: string[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.SkillUse) users.push(message.data.user)
  })
  function round(castHits: boolean) {
    hit = castHits
    users.length = 0
    for (const player of [owner, opponent]) {
      const skill = player.activePet.skills[0]
      player.currentRage = player.maxRage
      player.selection = { type: 'use-skill', player: player.id, skill: skill.id, target: skill.target }
    }
    executeTurnOperation(new TurnContext(battle), battle)
    return [...users]
  }
  const findMark = () => target.marks.find(mark => mark.baseId === 'mark_guanghuizhiying')
  return { battle, round, setSpeed, findMark, response, actorId: owner.activePet.id, targetId: target.id }
}

it.each([false, true])(
  '光辉之影 leaves R0 order intact (target first %s), reduces priority in R1, and clears for R2',
  targetFirst => {
    const { round, setSpeed, findMark, response, actorId, targetId } = fixture(targetFirst)
    expect(round(true)).toEqual(targetFirst ? [targetId, actorId] : [actorId, targetId])
    expect(findMark()?.config.durationClock).toEqual({ kind: 'globalRound', start: 'nextRound' })
    expect(findMark()?.duration).toBe(1)
    setSpeed(true)
    expect(response.priority).toBe(-1)
    expect(round(false)).toEqual([actorId, targetId])
    expect(findMark()).toBeUndefined()
    expect(response.priority).toBe(0)
    expect(round(false)).toEqual([targetId, actorId])
  },
)

it('光辉之影 expires in R1 even when both players wait', () => {
  const { battle, round, findMark, response, actorId, targetId } = fixture(true)
  expect(round(true)).toEqual([targetId, actorId])
  expect(response.priority).toBe(-1)
  waitTurn(battle)
  expect(findMark()).toBeUndefined()
  expect(response.priority).toBe(0)
  expect(round(false)).toEqual([targetId, actorId])
})

it('光辉之影 refreshes through R1 and expires at the end of R2 with both players waiting', () => {
  const { battle, round, findMark, response, actorId, targetId } = fixture(true)
  expect(round(true)).toEqual([targetId, actorId])
  const initial = findMark()!
  expect(round(true)).toEqual([actorId, targetId])
  expect(findMark()).toBe(initial)
  expect(initial.duration).toBe(1)
  expect(response.priority).toBe(-1)
  waitTurn(battle)
  expect(findMark()).toBeUndefined()
  expect(response.priority).toBe(0)
  expect(round(false)).toEqual([targetId, actorId])
})
