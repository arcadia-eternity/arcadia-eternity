import { BattleMessageType, executeTurnOperation, TurnContext } from '@arcadia-eternity/battle/engine'
import { expect, it } from 'vitest'
import { petBattle, strike } from './original-pet-battle'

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

it('adds one hit to Forecast’s next round only', () => {
  const { battle, owner, opponent, use } = petBattle(species, [attack, forecast])
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 10000)
  target.currentHp = 10000
  use(forecast)
  expect(use(attack).multihitResult).toBe(2)

  const skill = owner.activePet.skills.find(candidate => candidate.baseId === attack)!
  skill.accuracy = 0
  let hits = 0
  battle.registerListener(message => {
    if (message.type === BattleMessageType.Damage && message.data.source === skill.id) hits++
  })
  owner.currentRage = owner.maxRage
  owner.selection = {
    type: 'use-skill',
    player: owner.id,
    skill: skill.id,
    target: skill.target,
  }
  opponent.selection = { type: 'do-nothing', player: opponent.id }
  executeTurnOperation(new TurnContext(battle), battle)

  expect(hits).toBe(3)
  expect(use(attack).multihitResult).toBe(1)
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
