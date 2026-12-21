import { expect, it } from 'vitest'
import { AddMarkContext, EffectContext, EffectTrigger, TurnContext, addMark } from '@arcadia-eternity/battle/engine'
import { officialMark, petBattle } from './original-pet-battle'

it.each(['skill_baiguanluo', 'skill_chaojibaiguanluo'])('%s doubles after gaining weight', id => {
  const { owner, battle, use } = petBattle('pet_xiaojie', [id])
  const pet = owner.activePet
  const setup = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, pet.skills[0])
  addMark(new AddMarkContext(setup, pet, officialMark('mark_zengzhong'), 2))
  expect(pet.stat.weight).toBe(151)
  expect(use(id).power).toBe(pet.skills[0].power * 2)
})

it.each([100, 99.5, 100.5])('checks the strict weight threshold at %s', weight => {
  const { owner, use } = petBattle('pet_daguan', ['skill_baiguanluo'])
  owner.activePet.attributeSystem.updateBaseValue('weight', weight)
  expect(use('skill_baiguanluo').power).toBe(weight > 100 ? 130 : 65)
})

it('uses current height for the punch power threshold', () => {
  const { owner, use } = petBattle('pet_changbihou', ['skill_zuobaiquan'])
  owner.activePet.attributeSystem.updateBaseValue('height', 100)
  expect(use('skill_zuobaiquan').power).toBe(55)
})

it('compares current opponent height for repeated punches', () => {
  const { opponent, use } = petBattle('pet_changbihou', ['skill_xiaxiaxiagouquan'])
  opponent.activePet.attributeSystem.updateBaseValue('height', 200)
  expect(use('skill_xiaxiaxiagouquan').multihitResult).toBe(1)
})
