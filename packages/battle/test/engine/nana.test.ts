import { afterEach, expect, it, vi } from 'vitest'
import {
  dealDamage,
  addMark,
  AddMarkContext,
  EffectContext,
  EffectTrigger,
  DamageContext,
  TurnContext,
  UseSkillContext,
  type Battle,
  type Pet,
} from '@arcadia-eternity/battle/engine'
import { DamageType } from '@arcadia-eternity/const'
import { officialMark, petBattle, waitTurn } from './original-pet-battle'

afterEach(() => vi.restoreAllMocks())

function strike(battle: Battle, attacker: Pet, target: Pet, crit: boolean) {
  const skill = attacker.skills[0]!
  const cast = new UseSkillContext(new TurnContext(battle), attacker.owner!, attacker, skill.target, skill)
  const damage = new DamageContext(cast, skill, target, 100, DamageType.Physical, crit)
  dealDamage(damage)
  return damage.result!.hpLoss
}

function hasMark(pet: Pet, id: string) {
  return pet.marks.some(mark => mark.isActive && mark.baseId === id)
}

it('applies ice fangs only on a hit and increases critical damage and ice touch power while fangs remain', () => {
  const { owner, opponent, battle, use } = petBattle('pet_lifunajia', [
    'skill_cigubingya',
    'skill_hanbingzhichu',
    'skill_ruihuabingjing',
    'skill_qiannianbingjing',
  ])
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 10000)
  target.currentHp = 10000
  const rng = vi.spyOn(battle, 'random').mockReturnValue(0.5)
  use('skill_cigubingya', owner, false)
  expect(hasMark(target, 'mark_cigubingya')).toBe(false)
  expect(use('skill_hanbingzhichu').power).toBe(75)
  expect(strike(battle, owner.activePet, target, true)).toBe(100)
  const attack = owner.activePet.stat.atk
  use('skill_ruihuabingjing')
  expect(owner.activePet.stat.atk).toBe(attack)
  use('skill_cigubingya')
  expect(hasMark(target, 'mark_cigubingya')).toBe(true)
  expect(use('skill_hanbingzhichu').power).toBe(125)
  expect(strike(battle, owner.activePet, target, false)).toBe(100)
  expect(strike(battle, owner.activePet, target, true)).toBe(125)
  use('skill_ruihuabingjing')
  expect(owner.activePet.stat.atk).toBeGreaterThan(attack)
  use('skill_qiannianbingjing')
  expect(hasMark(target, 'mark_bingdong')).toBe(false)
  rng.mockReturnValue(0.1)
  use('skill_qiannianbingjing')
  expect(hasMark(target, 'mark_bingdong')).toBe(true)
})

it('equips metamorphosis and illusion on Nana and modifies only special skills', () => {
  const { owner, opponent, battle, use } = petBattle(
    'pet_nana',
    ['skill_hanbingzhichu', 'skill_cigubingya'],
    'mark_emblem_tuibian',
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.99)
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 10000)
  opponent.activePet.currentHp = 10000
  expect(hasMark(owner.activePet, 'mark_ability_huanhua')).toBe(true)
  expect(hasMark(owner.activePet, 'mark_emblem_tuibian')).toBe(true)
  const physical = use('skill_cigubingya', owner, null)
  const special = use('skill_hanbingzhichu', owner, null)
  expect(physical.hitResult).toBe(false)
  expect(special.hitResult).toBe(true)
  expect(special.critRate - physical.critRate).toBe(25)
})

it('heals one quarter and retaliates against critical hits for exactly five rounds', () => {
  const { owner, opponent, battle, use } = petBattle('pet_lifunajia', ['skill_binglingjing', 'skill_binglingzhici'])
  const defender = owner.activePet
  const attacker = opponent.activePet
  defender.attributeSystem.updateBaseValue('maxHp', 10000)
  defender.currentHp = 1000
  attacker.attributeSystem.updateBaseValue('maxHp', 10000)
  attacker.currentHp = 10000
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  const initialCritRate = use('skill_binglingzhici').critRate
  use('skill_binglingjing')
  expect(defender.currentHp).toBe(3500)
  strike(battle, attacker, defender, false)
  expect(hasMark(attacker, 'mark_dongshang')).toBe(false)
  strike(battle, attacker, defender, true)
  expect(hasMark(attacker, 'mark_dongshang')).toBe(true)
  expect(use('skill_binglingzhici').critRate).toBe(initialCritRate + 25)
  for (let round = 0; round < 4; round++) waitTurn(battle)
  expect(hasMark(defender, 'mark_binglingjing')).toBe(true)
  waitTurn(battle)
  expect(hasMark(defender, 'mark_binglingjing')).toBe(false)
})

it('uses the strict 100 HP critical threshold and lowers speed only on a critical entanglement', () => {
  const { opponent, battle, use } = petBattle('pet_lifunajia', ['skill_zhimingsheying', 'skill_zhimingchanrao'])
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 10000)
  target.attributeSystem.updateBaseValue('def', 10000)
  target.attributeSystem.updateBaseValue('spd', 10000)
  const rng = vi.spyOn(battle, 'random').mockReturnValue(0.5)
  target.currentHp = 100
  expect(use('skill_zhimingsheying').crit).toBe(false)
  target.currentHp = 99
  expect(use('skill_zhimingsheying').crit).toBe(true)
  target.currentHp = 10000
  const speed = target.stat.spe
  use('skill_zhimingchanrao')
  expect(target.stat.spe).toBe(speed)
  rng.mockReturnValue(0.1)
  use('skill_zhimingchanrao')
  expect(target.stat.spe).toBeLessThan(speed)
})

it('cleanses poison with ice armor and protects against exceptional marks for five rounds', () => {
  const { owner, battle, use } = petBattle('pet_lifunajia', ['skill_hanbinghuti'])
  const pet = owner.activePet
  const setup = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, pet.skills[0]!)
  const applyMark = (id: string) => addMark(new AddMarkContext(setup, pet, officialMark(id)))
  applyMark('mark_zhongdu')
  expect(hasMark(pet, 'mark_zhongdu')).toBe(true)
  use('skill_hanbinghuti')
  expect(hasMark(pet, 'mark_zhongdu')).toBe(false)
  expect(hasMark(pet, 'mark_mianyiyichang')).toBe(true)
  applyMark('mark_haipa')
  expect(hasMark(pet, 'mark_haipa')).toBe(false)
  for (let round = 0; round < 5; round++) waitTurn(battle)
  expect(hasMark(pet, 'mark_mianyiyichang')).toBe(false)
  applyMark('mark_haipa')
  expect(hasMark(pet, 'mark_haipa')).toBe(true)
})

it.each([
  { species: 'pet_dada', eligible: true },
  { species: 'pet_dilan', eligible: false },
])('frostbites the eligible element with the climax against $species', ({ species, eligible }) => {
  const { opponent, battle, use } = petBattle(
    'pet_lifunajia',
    ['skill_qianshemeiyingzhao'],
    undefined,
    undefined,
    [],
    [{ species, skills: ['skill_zhuangji'] }],
  )
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 10000)
  opponent.activePet.currentHp = 10000
  vi.spyOn(battle, 'random').mockReturnValue(0.99)
  expect(use('skill_qianshemeiyingzhao', undefined, null).hitResult).toBe(true)
  expect(hasMark(opponent.activePet, 'mark_dongshang')).toBe(eligible)
})
