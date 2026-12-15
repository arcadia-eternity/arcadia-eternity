import {
  AttackTargetOpinion,
  BaseMark,
  BaseSkill,
  Category,
  Element,
  BattleStartPhase,
  SkillPhase,
  TurnContext,
  UseSkillContext,
  type Battle,
  type baseMarkId,
  type baseSkillId,
} from '@arcadia-eternity/battle/engine'
import { afterEach, expect, it, vi } from 'vitest'
import { DiceOutcomeEffects } from '../../../../packs/base/src/effects/groups/babo/dice-outcomes.effect'
import { engineEffect, installEffectParameters, makeScenario } from './scenario'

const battles: Battle[] = []
afterEach(async () => {
  vi.restoreAllMocks()
  for (const battle of battles.splice(0)) await battle.cleanup()
})

const outcomes = ['mark_yidui', 'mark_shunzi', 'mark_wudui', 'mark_baozi']

function setup() {
  const marks = new Map(
    [...outcomes, 'mark_xuanzhuan', 'mark_tengfei'].map(id => {
      const mark = new BaseMark(id as baseMarkId, [])
      if (!outcomes.includes(id)) return [id, mark] as const
      return [id, new BaseMark(mark.id, [], { ...mark.config, mutexGroup: 'dice-outcome' })] as const
    }),
  )
  const effects = DiceOutcomeEffects.build({ marks })
  marks.get('mark_xuanzhuan')!.effects.push(engineEffect(effects.effect_mark_add_owner_def_35_on_created))
  marks.get('mark_tengfei')!.effects.push(engineEffect(effects.effect_mark_add_owner_spa_35_on_created))
  const ability = new BaseMark('fixture/accuracy-after-misses' as baseMarkId, [
    engineEffect(effects.effect_ability_count_own_accuracy_misses_up_to_three),
    engineEffect(effects.effect_ability_set_sure_hit_after_three_accuracy_misses),
    engineEffect(effects.effect_emblem_add_rage_self_10_on_accuracy_miss),
  ])
  const baseSkill = new BaseSkill(
    'fixture/test-roll' as baseSkillId,
    Category.Status,
    Element.Normal,
    0,
    0,
    5,
    0,
    AttackTargetOpinion.opponent,
  )
  const { battle, a } = makeScenario(264, undefined, false, ability, undefined, undefined, baseSkill)
  installEffectParameters(battle.configSystem, effects)
  battles.push(battle)
  expect(battle.phaseManager.run(new BattleStartPhase(battle)).success).toBe(true)
  const pet = a.activePet
  const skill = pet.skills[0]
  function use(id: keyof typeof effects, willHit?: boolean, startingRage = 10) {
    skill.effects.splice(0, skill.effects.length, engineEffect(effects[id]))
    a.currentRage = startingRage
    const cast = new UseSkillContext(new TurnContext(battle), a, pet, skill.target, skill)
    if (willHit !== undefined) cast.hitOverrides.push({ willHit, priority: 1000 })
    expect(battle.phaseManager.run(new SkillPhase(cast)).success).toBe(true)
    return cast
  }
  function currentOutcomes() {
    return pet.marks.filter(mark => mark.isActive && outcomes.includes(mark.baseId)).map(mark => mark.baseId)
  }
  return { battle, a, pet, use, currentOutcomes }
}

it('replaces the last outcome on a successful first hit and leaves it intact on a miss', () => {
  const { battle, use, currentOutcomes } = setup()
  const roll = vi.spyOn(battle, 'randomInt').mockReturnValue(91 as ReturnType<Battle['randomInt']>)
  use('effect_skill_replace_dice_outcome_with_pair_or_straight', true)
  expect(roll).toHaveBeenCalledWith(1, 114)
  expect(currentOutcomes()).toEqual(['mark_shunzi'])
  expect(use('effect_skill_add_hit_with_dice_straight', true).multihitResult).toBe(2)
  use('effect_skill_replace_dice_outcome_with_triple', false)
  expect(currentOutcomes()).toEqual(['mark_shunzi'])
  use('effect_skill_replace_dice_outcome_with_triple', true)
  expect(currentOutcomes()).toEqual(['mark_baozi'])
  expect(use('effect_skill_add_hit_with_dice_straight', true).multihitResult).toBe(1)
  expect(use('effect_skill_double_crit_rate_with_dice_triple', true).critRate).toBe(14)
})

it('grants rage on each miss and guarantees accuracy only after the third miss', () => {
  const { a, use } = setup()
  for (let misses = 1; misses <= 3; misses++) {
    expect(use('effect_skill_replace_dice_outcome_with_triple').hitResult).toBe(false)
    expect(a.currentRage).toBe(15)
  }
  expect(use('effect_skill_replace_dice_outcome_with_triple').hitResult).toBe(true)
  expect(a.currentRage).toBe(5)
})

it('binds the flat stat bonus to its mark and does not stack it through repeated casts', () => {
  const { battle, pet, use } = setup()
  vi.spyOn(battle, 'randomInt').mockReturnValue(1 as ReturnType<Battle['randomInt']>)
  const defense = pet.stat.def
  use('effect_skill_replace_dice_outcome_with_pair_or_straight', true)
  use('effect_skill_add_flat_defense_mark_with_dice_pair', false)
  expect(pet.stat.def).toBe(defense)
  use('effect_skill_add_flat_defense_mark_with_dice_pair', true)
  expect(pet.stat.def).toBe(defense + 35)
  use('effect_skill_add_flat_defense_mark_with_dice_pair', true)
  expect(pet.stat.def).toBe(defense + 35)
})
