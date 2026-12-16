import {
  AttackTargetOpinion,
  BaseMark,
  BaseSkill,
  BattleStartPhase,
  Category,
  DamageType,
  EffectTrigger,
  Element,
  SkillPhase,
  StackStrategy,
  SwitchPetContext,
  SwitchPetPhase,
  TurnContext,
  UseSkillContext,
  type Battle,
  type baseMarkId,
  type baseSkillId,
} from '@arcadia-eternity/battle/engine'
import { afterEach, expect, it } from 'vitest'
import { SandstormEffects } from '../../../../packs/base/src/effects/groups/shajie/sandstorm.effect'
import { petBattle, strike, waitTurn } from './original-pet-battle'
import { engineEffect, installEffectParameters, makeScenario } from './scenario'

const battles: Battle[] = []
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

function setup() {
  const marks = new Map(
    ['mark_shazhishouhe', 'mark_shihua', 'mark_qiangliliuxie', 'mark_haipa'].map(id => {
      const mark = new BaseMark(id as baseMarkId, [])
      return [id, mark] as const
    }),
  )
  const sand = new BaseMark('mark_shabao' as baseMarkId, [], {
    ...marks.get('mark_shihua')!.config,
    maxStacks: 100,
    defaultStacks: 0,
    stackable: true,
    stackStrategy: StackStrategy.stack,
    keepOnSwitchOut: true,
  })
  marks.set(sand.id, sand)
  const e = SandstormEffects.build({ marks })
  sand.effects.push(
    engineEffect(e.effect_mark_gain_opponent_hp_units_digit_stacks_at_turn_end),
    engineEffect(e.effect_mark_raise_spa_by_1_per_stack),
  )
  const passive = new BaseMark('fixture/sandstorm' as baseMarkId, [
    engineEffect(e.effect_ability_add_empty_sandstorm_on_lead),
    engineEffect(e.effect_emblem_gain_5_sandstorm_stacks_on_desert_skill_use),
  ])
  const desertSkill = new BaseSkill(
    'fixture/desert-skill' as baseSkillId,
    Category.Special,
    Element.Desert,
    5,
    95,
    0,
    0,
    AttackTargetOpinion.opponent,
  )
  const { battle, a, b } = makeScenario(392, undefined, false, passive, undefined, undefined, desertSkill)
  installEffectParameters(battle.configSystem, e)
  battles.push(battle)
  const { activePet: pet } = a
  const target = b.activePet
  const spa = pet.stat.spa
  expect(battle.phaseManager.run(new BattleStartPhase(battle)).success).toBe(true)
  const skill = pet.skills[0]
  function castAt(effect: keyof typeof e, hp: number) {
    target.currentHp = hp
    skill.effects.splice(0, skill.effects.length, engineEffect(e[effect]))
    const cast = new UseSkillContext(new TurnContext(battle), a, pet, skill.target, skill)
    cast.updateActualTarget()
    return cast
  }
  function use(effect: keyof typeof e, hp: number, hit?: boolean) {
    const cast = castAt(effect, hp)
    if (hit !== undefined) cast.hitOverrides.push({ willHit: hit, priority: 1000 })
    expect(battle.phaseManager.run(new SkillPhase(cast)).success).toBe(true)
    return cast
  }
  return { battle, a, pet, target, skill, spa, use, castAt }
}

it('starts sandstorm at zero and caps the combined desert-skill and turn-end special attack gain at 100', () => {
  const { battle, pet, spa, use, target } = setup()
  const mark = pet.marks.find(mark => mark.baseId === 'mark_shabao')!
  expect(mark.stack).toBe(0)
  expect(pet.stat.spa).toBe(spa)
  use('effect_skill_add_mark_self_shazhishouhe', 109, false)
  expect(mark.stack).toBe(5)
  expect(pet.stat.spa).toBe(spa + 5)
  target.currentHp = 109
  const end = () => battle.applyEffects(new TurnContext(battle), EffectTrigger.TurnEnd, mark)
  end()
  expect(pet.stat.spa).toBe(spa + 14)
  target.currentHp = 100
  end()
  expect(mark.stack).toBe(14)
  target.currentHp = 109
  for (let turn = 0; turn < 10; turn++) end()
  expect(mark.stack).toBe(100)
  use('effect_skill_add_mark_self_shazhishouhe', 109, false)
  expect(pet.stat.spa).toBe(spa + 100)
})

it.each([
  ['effect_skill_double_power_if_target_hp_even', 'power', [0, 2, 4, 6, 8]],
  ['effect_skill_double_power_if_target_hp_units_digit_1_3_or_5', 'power', [1, 3, 5]],
  ['effect_skill_sure_crit_if_target_hp_units_digit_7_or_9', 'crit', [7, 9]],
  ['effect_skill_sure_crit_if_target_hp_units_digit_4_6_or_8', 'crit', [4, 6, 8]],
  ['effect_skill_sure_hit_if_target_hp_units_digit_0_2_or_4', 'hit', [0, 2, 4]],
] as const)('%s checks all ten target HP digits before damage', (effect, kind, digits) => {
  const { battle, castAt, skill } = setup()
  for (let digit = 0; digit < 10; digit++) {
    const cast = castAt(effect, 100 + digit)
    battle.applyEffects(cast, EffectTrigger.AfterUseSkillCheck, skill)
    const triggered =
      kind === 'power'
        ? cast.power === 2 * skill.power
        : kind === 'crit'
          ? cast.critOverrides.some(entry => entry.willCrit)
          : cast.hitOverrides.some(entry => entry.willHit)
    expect(triggered, `target HP ends in ${digit}`).toBe(digits.some(value => value === digit))
  }
})

it('checks the target for fear and strong bleeding and skips them on a miss', () => {
  const { pet, target, use } = setup()
  pet.currentHp = 103
  const marked = (id: string) => target.marks.some(mark => mark.isActive && mark.baseId === id)
  use('effect_skill_inflict_fear_if_target_hp_units_digit_zero', 101, true)
  expect(marked('mark_haipa')).toBe(false)
  use('effect_skill_inflict_fear_if_target_hp_units_digit_zero', 100, false)
  expect(marked('mark_haipa')).toBe(false)
  use('effect_skill_inflict_fear_if_target_hp_units_digit_zero', 100, true)
  expect(marked('mark_haipa')).toBe(true)
  use('effect_skill_inflict_strong_bleeding_if_target_hp_units_digit_above_5', 105, true)
  expect(marked('mark_qiangliliuxie')).toBe(false)
  use('effect_skill_inflict_strong_bleeding_if_target_hp_units_digit_above_5', 106, true)
  expect(marked('mark_qiangliliuxie')).toBe(true)
})

it('保时捷在实战中通过沙影累积沙暴 以沙之守鹤反弹三回合物攻', () => {
  const { owner, opponent, battle, use } = petBattle(
    'pet_baoshijie',
    ['skill_shazhishouhe', 'skill_shayinzhixi'],
    'mark_emblem_shaying',
    undefined,
    [{ species: 'pet_dilan', skills: ['skill_paida'] }],
  )
  const pet = owner.activePet
  const foe = opponent.activePet
  const spa = pet.stat.spa
  const sand = () => pet.marks.find(mark => mark.baseId === 'mark_shabao')
  expect(sand()?.stack).toBe(0)
  use('skill_shazhishouhe')
  expect(sand()?.stack).toBe(5)
  expect(pet.stat.spa).toBe(spa + 5)
  const guard = () => pet.marks.find(mark => mark.baseId === 'mark_shazhishouhe')
  expect(guard()?.duration).toBe(3)
  const hp = foe.currentHp
  const first = strike(battle, foe, pet, 41)
  expect(foe.currentHp).toBe(hp - Math.floor(first.hpLoss / 2))
  const reflectedHp = foe.currentHp
  strike(battle, foe, pet, 41, DamageType.Special)
  expect(foe.currentHp).toBe(reflectedHp)
  foe.currentHp = 109
  waitTurn(battle)
  expect(sand()?.stack).toBe(14)
  waitTurn(battle)
  waitTurn(battle)
  expect(guard()).toBeUndefined()
  const switchTo = (index: number) =>
    battle.phaseManager.run(
      new SwitchPetPhase(new SwitchPetContext(new TurnContext(battle), owner, owner.team[index]!)),
    )
  const beforeSwitch = sand()!.stack
  expect(switchTo(1).success).toBe(true)
  waitTurn(battle)
  expect(sand()?.stack).toBe(beforeSwitch)
  expect(switchTo(0).success).toBe(true)
  expect(sand()?.stack).toBe(beforeSwitch)
  expect(pet.stat.spa).toBe(spa + beforeSwitch)
})
