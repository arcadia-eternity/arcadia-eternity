import { addMark, AddMarkContext, EffectContext, EffectTrigger, TurnContext } from '@arcadia-eternity/battle/engine'
import { DamageType } from '@arcadia-eternity/const'
import { expect, it } from 'vitest'
import { officialMark, petBattle, strike } from './original-pet-battle'

it.each([
  ['pet_diyite', 'skill_dihebo', 135, 100],
  ['pet_chaoyite', 'skill_chaonengchongji', 100, 135],
  ['pet_heben', 'skill_duohun', 100, 135],
  ['pet_heben', 'skill_chaonengchongji', 100, 135],
  ['pet_chaoyite', 'skill_duohun', 100, 135],
  ['pet_dilan', 'skill_chaonengchongji', 100, 135],
  ['pet_dilan', 'skill_duohun', 100, 135],
  ['pet_dilan', 'skill_dihebo', 135, 100],
  ['pet_diyite', 'skill_paida', 100, 100],
])('%s 使用 %s 时地震和异空间按技能属性增伤', (species, skill, ground, space) => {
  const { battle, owner, opponent, use } = petBattle(
    species,
    [skill],
    undefined,
    undefined,
    [],
    [{ species: 'pet_chaoyite', skills: ['skill_shenqikongjian'] }],
  )
  const attacker = owner.activePet
  const target = opponent.activePet
  const hit = (type = DamageType.Physical) => {
    target.currentHp = target.stat.maxHp
    return strike(battle, attacker, target, 100, type).hpLoss
  }
  const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, attacker.skills[0]!)
  addMark(new AddMarkContext(event, battle, officialMark('mark_global_dizhen')))
  expect(hit()).toBe(ground)
  expect(hit(DamageType.Effect)).toBe(100)
  use('skill_shenqikongjian', opponent)
  expect(hit(DamageType.Special)).toBe(space)
  expect(hit(DamageType.Effect)).toBe(100)
})

it.each([
  ['pet_niya', 'skill_bingqiu', 135],
  ['pet_dilan', 'skill_bingqiu', 135],
  ['pet_niya', 'skill_dihebo', 100],
])('%s 使用 %s 时暴风雪按技能属性增伤', (species, skill, expected) => {
  const { battle, owner, opponent } = petBattle(species, [skill])
  const attacker = owner.activePet
  const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, attacker.skills[0]!)
  addMark(new AddMarkContext(event, battle, officialMark('mark_global_baofengxue')))
  expect(strike(battle, attacker, opponent.activePet, 100, DamageType.Special).hpLoss).toBe(expected)
})
