import {
  BattleMessageType,
  CleanStageStrategy,
  executeTurnOperation,
  TurnContext,
} from '@arcadia-eternity/battle/engine'
import { expect, it } from 'vitest'
import { duringNextTurn, petBattle, strike } from './original-pet-battle'

const species = 'pet_kaduosi'
const attack = 'skill_erduanfengren'
const forecast = 'skill_yuzhiweilai'
const forecastMark = 'mark_yuzhiweilai_lianji'

it('reduces consecutive Double Wind Blade from two strikes to one and resets on a different skill', () => {
  const { opponent, use } = petBattle(species, [attack, forecast])
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 10000)
  target.currentHp = 10000

  expect(use(attack).multihitResult).toBe(2)
  expect(use(attack).multihitResult).toBe(1)
  use(forecast)
  expect(use(attack).multihitResult).toBe(2)
})

it('casts Double Wind Blade twice in the Forecast round, with two sure hits per cast and one rage cost', () => {
  const { battle, owner, opponent, use } = petBattle(species, [attack, forecast])
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 10000)
  target.currentHp = 10000
  use(forecast)
  expect(use(attack).multihitResult).toBe(2)

  const skill = owner.activePet.skills.find(candidate => candidate.baseId === attack)!
  skill.accuracy = 0
  const events: Array<string | number> = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.SkillUse) events.push(message.data.rage)
    if (message.type === BattleMessageType.Damage && message.data.source === skill.id) events.push('hit')
    if (message.type === BattleMessageType.SkillUseEnd) events.push('end')
    if (message.type === BattleMessageType.RageChange && message.data.reason === 'skill') events.push('pay')
  })
  owner.currentRage = skill.rage
  owner.selection = {
    type: 'use-skill',
    player: owner.id,
    skill: skill.id,
    target: skill.target,
  }
  opponent.selection = { type: 'do-nothing', player: opponent.id }
  executeTurnOperation(new TurnContext(battle), battle)

  expect(events).toEqual([skill.rage, 'pay', 'hit', 'hit', 'end', 0, 'hit', 'hit', 'end'])
  expect(use(attack).multihitResult).toBe(1)
})

it.each([
  ['skill_xiansufengya', 'spe'],
  ['skill_fengqie', 'def'],
  ['skill_xuanzhuanfengya', 'spd'],
  ['skill_pogongfengqie', 'atk'],
  ['skill_wajiefengren', 'spa'],
])('counts the second %s cast before damage and carries its streak into the next round', (skill, stat) => {
  const { battle, opponent, use } = petBattle(species, [skill, forecast])
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 10000)
  target.currentHp = 10000
  const stagesOnDamage: number[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.Damage)
      stagesOnDamage.push(
        [...target.getClearableStatStageMarks(CleanStageStrategy.negative)].find(mark => mark.statType === stat)
          ?.level ?? 0,
      )
  })
  use(forecast)
  duringNextTurn(battle, () => use(skill))
  use(skill)
  use(skill)
  expect(stagesOnDamage).toEqual([0, -1, -1, -2])
})

it('skips the extra cast when the first cast defeats the target', () => {
  const { battle, opponent, use } = petBattle(species, [attack, forecast])
  use(forecast)
  opponent.activePet.currentHp = 1
  const casts: string[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.SkillUse) casts.push(message.data.baseSkill)
  })
  duringNextTurn(battle, () => use(attack))
  expect(opponent.activePet.isAlive).toBe(false)
  expect(casts).toEqual([attack])
})

it('restores one quarter max HP on the first lethal strike while Forecast is present', () => {
  const { battle, owner, opponent, use } = petBattle(species, [forecast])
  const target = owner.activePet
  target.attributeSystem.updateBaseValue('maxHp', 400)
  target.currentHp = 1
  use(forecast)
  expect(target.marks.some(mark => mark.baseId === forecastMark && mark.isActive)).toBe(true)
  strike(battle, opponent.activePet, target, 400)
  expect(target.marks.find(mark => mark.baseId === forecastMark)?.duration).toBe(2)
  expect(target.currentHp).toBe(100)
  expect(target.isAlive).toBe(true)
  strike(battle, opponent.activePet, target, 400)
  expect(target.currentHp).toBe(0)
  expect(target.isAlive).toBe(false)
})
