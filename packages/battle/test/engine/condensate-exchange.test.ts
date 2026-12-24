import { CondensateExchangeEffects } from '../../../../packs/base/src/effects/groups/moke/condensate-exchange.effect'
import { afterEach, expect, it } from 'vitest'
import {
  AttackTargetOpinion,
  BaseMark,
  DamageContext,
  DamageType,
  EffectTrigger,
  StackStrategy,
  TurnContext,
  UseSkillContext,
  dealDamage,
  effectAuthoring,
  type Battle,
  type baseMarkId,
} from '@arcadia-eternity/battle/engine'
import { engineEffect, makeScenario } from './scenario'

const battles: Battle[] = []
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

function fixture() {
  const f = makeScenario()
  battles.push(f.battle)
  const a = f.a.activePet
  const b = f.b.activePet
  const skill = a.skills[0]
  skill.effects.splice(0)
  const config = {
    ...f.debuff.config,
    duration: -1,
    persistent: true,
    maxStacks: 3,
    stackable: true,
    stackStrategy: StackStrategy.stack,
  }
  const vapor = new BaseMark('mark_shuizhengqi' as baseMarkId, [], config)
  const condensate = new BaseMark('mark_zhengliushui' as baseMarkId, [], config)
  const timedAccuracy = new BaseMark('mark_mingzhongxiajiang_5_rounds' as baseMarkId, [], f.debuff.config)
  const effects = CondensateExchangeEffects.build({
    marks: new Map([vapor, condensate, timedAccuracy].map(mark => [mark.id, mark])),
  })
  for (const effect of Object.values(effects)) effectAuthoring.effectParameters(effect).install(f.battle.configSystem)
  const amount = (pet: typeof a, type: BaseMark) => pet.marks.find(mark => mark.baseId === type.id)?.stack ?? 0
  const use = (name: keyof typeof effects, trigger = EffectTrigger.OnHit, target = b) => {
    skill.effects.splice(0, skill.effects.length, engineEffect(effects[name]))
    const cast = new UseSkillContext(new TurnContext(f.battle), f.a, a, AttackTargetOpinion.opponent, skill)
    cast.setActualTarget(target)
    f.battle.applyEffects(cast, trigger, skill)
    return cast
  }
  return { ...f, a, b, skill, effects, use, amount, vapor, condensate }
}

it('generates both capped resources only at positive multiples of three', () => {
  const f = fixture()
  const mark = new BaseMark('fixture/periodic-charges' as baseMarkId, [
    engineEffect(f.effects.effect_ability_add_vapor_to_opponent_every_3_turns),
    engineEffect(f.effects.effect_emblem_add_condensate_to_self_every_3_turns),
  ]).createInstance()
  mark.setOwner(f.a, f.battle.emitter)
  f.a.marks.push(mark)
  for (const [turn, stacks] of [
    [0, 0],
    [2, 0],
    [3, 1],
    [4, 1],
    [6, 2],
    [9, 3],
    [12, 3],
  ]) {
    f.battle.currentTurn = turn
    f.battle.applyEffects(new TurnContext(f.battle), EffectTrigger.TurnEnd, mark)
    expect(f.amount(f.b, f.vapor)).toBe(stacks)
    expect(f.amount(f.a, f.condensate)).toBe(stacks)
  }
})

it('adjusts the cost and grant of one exchange independently before stacking', () => {
  const { battle, a, b, skill, effects, use, amount, vapor, condensate } = fixture()
  const { actions, compileEffect, defineEffect, ops, skillParameters, targets } = effectAuthoring
  const exchange = 'effect_skill_exchange_2_hit_target_vapor_for_condensate'
  use('effect_skill_add_2_vapor_to_hit_target')
  skill.effects.splice(0, skill.effects.length, engineEffect(effects[exchange]))
  const cost = { tag: 'skill_effect_consume_stack', markId: vapor.id }
  const grant = { tag: 'skill_effect_stack', markId: condensate.id }
  expect(skillParameters(skill, { ...cost, markId: condensate.id })).toEqual([])
  expect(skillParameters(skill, { ...grant, markId: vapor.id })).toEqual([])
  const moves = targets.selfSkills.where(move => skillParameters(move, cost).some(entry => entry.defaultValue === 2))
  const boost = compileEffect(
    defineEffect({
      id: 'fixture/efficient-exchange',
      triggers: [EffectTrigger.TurnStart],
      apply: actions.sequence(
        moves.apply(ops.addTaggedParameterModifier(cost, 'delta', -1)),
        moves.apply(ops.addTaggedParameterModifier(grant, 'delta', 1)),
      ),
    }),
  )
  const mark = new BaseMark('fixture/efficient-exchange' as baseMarkId, [boost]).createInstance()
  mark.setOwner(a, battle.emitter)
  a.marks.push(mark)
  battle.applyEffects(new TurnContext(battle), EffectTrigger.TurnStart, mark)
  use(exchange)
  expect(amount(b, vapor)).toBe(1)
  expect(amount(a, condensate)).toBe(3)
  mark.isSuppressed = true
  use(exchange)
  expect(amount(b, vapor)).toBe(1)
  mark.isSuppressed = false
  use(exchange)
  expect(amount(b, vapor)).toBe(0)
  expect(amount(a, condensate)).toBe(3)
})

it('requires full payment and spends power stacks only at the confirmed hit stage', () => {
  const f = fixture()
  f.use('effect_skill_add_vapor_to_hit_target')
  f.use('effect_skill_exchange_2_hit_target_vapor_for_condensate')
  expect(f.amount(f.b, f.vapor)).toBe(1)
  expect(f.amount(f.a, f.condensate)).toBe(0)
  f.use('effect_skill_add_vapor_to_hit_target')
  f.use('effect_skill_exchange_2_hit_target_vapor_for_condensate')
  expect(f.amount(f.b, f.vapor)).toBe(0)
  expect(f.amount(f.a, f.condensate)).toBe(2)

  const miss = f.use('effect_skill_spend_2_condensate_for_75_power', EffectTrigger.OnMiss)
  expect(miss.power).toBe(f.skill.power)
  expect(f.amount(f.a, f.condensate)).toBe(2)
  const hit = f.use('effect_skill_spend_2_condensate_for_75_power', EffectTrigger.BeforeHit)
  expect(hit.power).toBe(f.skill.power + 75)
  expect(f.amount(f.a, f.condensate)).toBe(0)
})

it('reads the struck target stack for flat damage without consuming it', () => {
  const f = fixture()
  f.use('effect_skill_add_2_vapor_to_hit_target')
  const cast = f.use('effect_skill_add_25_damage_per_target_vapor', EffectTrigger.BeforeHit)
  const strike = new DamageContext(cast, cast.skill, f.b, 40, DamageType.Physical)
  dealDamage(strike)
  expect(strike.result?.modifiedDamage).toBe(90)
  expect(f.amount(f.b, f.vapor)).toBe(2)
})

it('takes vapor from the actual skill target for exchange and from the opposing active pet for the defense boost', () => {
  const f = fixture()
  f.use('effect_skill_add_2_vapor_to_hit_target', EffectTrigger.OnHit, f.a)
  expect(f.amount(f.a, f.vapor)).toBe(2)
  expect(f.amount(f.b, f.vapor)).toBe(0)

  f.use('effect_skill_spend_opponent_vapor_for_def_1_stage', EffectTrigger.BeforeHit, f.a)
  expect(f.amount(f.a, f.vapor)).toBe(2)
  f.use('effect_skill_exchange_2_hit_target_vapor_for_condensate', EffectTrigger.OnHit, f.a)
  expect(f.amount(f.a, f.vapor)).toBe(0)
  expect(f.amount(f.a, f.condensate)).toBe(2)
})

it.each([1, 2, 3])('increases only incoming strike damage at %i vapor stacks', stacks => {
  const f = fixture()
  const vapor = new BaseMark(
    f.vapor.id,
    [engineEffect(f.effects.effect_mark_increase_incoming_damage_5_percent_per_vapor)],
    f.vapor.config,
  ).createInstance()
  vapor.setOwner(f.b, f.battle.emitter)
  f.b.marks.push(vapor)
  vapor.stack = stacks
  const strike = (attacker: typeof f.a, target: typeof f.b) => {
    const skill = attacker.skills[0]
    skill.effects.splice(0)
    const cast = new UseSkillContext(
      new TurnContext(f.battle),
      attacker.owner!,
      attacker,
      AttackTargetOpinion.opponent,
      skill,
    )
    cast.setActualTarget(target)
    const damage = new DamageContext(cast, skill, target, 40, DamageType.Physical)
    dealDamage(damage)
    return damage.result?.modifiedDamage
  }
  expect(strike(f.b, f.a)).toBe(40)
  expect(strike(f.a, f.b)).toBe(40 + 2 * stacks)
})
