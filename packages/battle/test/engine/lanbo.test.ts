import { EffectTrigger, TurnContext, UseSkillContext } from '@arcadia-eternity/battle/engine'
import { expect, it } from 'vitest'
import { petBattle, strike } from './original-pet-battle'

it.each([
  ['skill_nuzhua', 50, 50, 100],
  ['skill_nuzhua', 49, 50, 110],
  ['skill_chaodian', 50, 50, 115],
] as const)('checks 威慑 and 雷电 on a real %s strike at %i vs %i rage', (skill, ownRage, opposingRage, amount) => {
  const { battle, owner, opponent } = petBattle('pet_lanbojini', [skill], 'mark_emblem_leidian')
  owner.currentRage = ownRage
  opponent.currentRage = opposingRage
  expect(strike(battle, owner.activePet, opponent.activePet, 100).modifiedDamage).toBe(amount)
})

it('doubles 雷龙斩 when either combatant has full HP', () => {
  const { owner, opponent, use } = petBattle('pet_lanbojini', ['skill_leilongzhan'])
  owner.activePet.currentHp--
  expect(use('skill_leilongzhan', owner, false).power).toBe(150)
  opponent.activePet.currentHp--
  expect(use('skill_leilongzhan', owner, false).power).toBe(75)
  owner.activePet.currentHp = owner.activePet.stat.maxHp
  expect(use('skill_leilongzhan', owner, false).power).toBe(150)
})

it('requires both combatants strictly below one quarter for 闪电迅击 priority', () => {
  const { battle, owner, opponent } = petBattle('pet_lanbojini', ['skill_shandianxunji'])
  const pet = owner.activePet
  const target = opponent.activePet
  for (const participant of [pet, target]) participant.attributeSystem.updateBaseValue('maxHp', 400)
  const skill = pet.skills[0]!
  const priority = () => {
    const cast = new UseSkillContext(new TurnContext(battle), owner, pet, skill.target, skill)
    battle.applyEffects(cast, EffectTrigger.BeforeSort, skill)
    return cast.priority
  }
  pet.currentHp = 99
  target.currentHp = 100
  expect(priority()).toBe(0)
  target.currentHp = 99
  expect(priority()).toBe(1)
  pet.currentHp = 100
  expect(priority()).toBe(0)
})

it('雷光屏障 reflects 25% of HP lost, up to 145 per strike', () => {
  const { battle, owner, opponent, use } = petBattle('pet_lanbojini', ['skill_leiguangpingzhang'])
  const defender = owner.activePet
  const attacker = opponent.activePet
  defender.attributeSystem.updateBaseValue('maxHp', 1000)
  defender.currentHp = defender.stat.maxHp
  use('skill_leiguangpingzhang')
  expect(defender.marks.some(mark => mark.baseId === 'mark_fantan' && mark.isActive)).toBe(true)
  for (const [amount, reflected] of [
    [43, 10],
    [640, 145],
  ] as const) {
    const hp = attacker.currentHp
    strike(battle, attacker, defender, amount)
    expect(attacker.currentHp).toBe(hp - reflected)
  }
})
