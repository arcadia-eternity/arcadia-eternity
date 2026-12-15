import { afterEach, expect, it } from 'vitest'
import {
  AttackTargetOpinion,
  BaseMark,
  DamageContext,
  DamageType,
  defineNativeEffect,
  EffectTrigger,
  effectAuthoring,
  parameterAddress,
  StackStrategy,
  TurnContext,
  UseSkillContext,
  type Battle,
  type baseMarkId,
  type effectId,
} from '@arcadia-eternity/battle/engine'
import { SpecialDefenseChargeEffects } from '../../../../packs/base/src/effects/groups/ruike/special-defense-charge.effect'
import { engineEffect, makeScenario } from './scenario'

const DEFENSE_CHARGE = 'mark_shuimang'
const battles: Battle[] = []

afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

function scenario() {
  const { a, b, battle, debuff } = makeScenario()
  battles.push(battle)
  const marks = new Map(
    [
      DEFENSE_CHARGE,
      'mark_shuiwen',
      'mark_yuwu',
      'mark_mingzhongxiajiang_5_rounds',
      'mark_mihuo',
      'mark_nishui',
      'mark_bingdong',
    ].map(id => [
      id,
      new BaseMark(
        id as baseMarkId,
        [],
        id === DEFENSE_CHARGE
          ? {
              ...debuff.config,
              duration: -1,
              persistent: true,
              maxStacks: 2,
              stackable: true,
              stackStrategy: StackStrategy.stack,
            }
          : debuff.config,
      ),
    ]),
  )
  const definitions = SpecialDefenseChargeEffects.build({ marks })
  for (const effect of Object.values(definitions)) effectAuthoring.effectParameters(effect).install(battle.configSystem)
  marks.get(DEFENSE_CHARGE)!.effects.push(engineEffect(definitions.effect_mark_raise_spd_by_25_per_stack))
  const skill = a.activePet.skills[0]
  skill.effects.splice(0)
  const opponentSkill = b.activePet.skills[0]
  opponentSkill.effects.splice(0)

  function activate(id: keyof typeof definitions, trigger = EffectTrigger.OnHit) {
    const turn = new TurnContext(battle)
    const use = new UseSkillContext(turn, a, a.activePet, AttackTargetOpinion.opponent, skill)
    turn.appledContexts.push(use)
    use.updateActualTarget()
    skill.effects.splice(0, skill.effects.length, engineEffect(definitions[id]))
    battle.applyEffects(use, trigger, skill)
    return use
  }
  const count = () => a.activePet.marks.find(mark => mark.baseId === DEFENSE_CHARGE && mark.isActive)?.stack ?? 0
  const has = (id: string) => b.activePet.marks.some(mark => mark.baseId === id && mark.isActive)
  return { a, b, battle, skill, opponentSkill, activate, count, has }
}

it.each([1, 2, 3])('caps an initial grant of %i charges at the mark limit', amount => {
  const { battle, skill, activate, count } = scenario()
  const effect = 'effect_skill_gain_special_defense_charge'
  const key = parameterAddress(effect, 'parameters', 'stack')
  expect(battle.configSystem.getConfigKeysByTag('skill_effect_stack')).toContain(key)
  battle.configSystem.set(key, amount, skill)
  activate(effect)
  expect(count()).toBe(Math.min(amount, 2))
})

it('uses the reduced charge cost for eligibility and payment while preserving the remaining charge', () => {
  const { activate, battle, count, has, skill } = scenario()
  const spend = 'effect_skill_spend_2_defense_charges_to_inflict_drowning'
  battle.configSystem.set(parameterAddress(spend, 'parameters', 'cost'), 1, skill)
  activate('effect_skill_gain_special_defense_charge')
  activate('effect_skill_gain_special_defense_charge')
  activate(spend)
  expect(count()).toBe(1)
  expect(has('mark_nishui')).toBe(true)
  activate(spend)
  expect(count()).toBe(0)
})

it.each(['veto', 'partial', 'refund'] as const)('uses the committed charge payment after a %s hook', mode => {
  const { a, activate, count, has } = scenario()
  activate('effect_skill_gain_special_defense_charge')
  activate('effect_skill_gain_special_defense_charge')
  const charge = a.activePet.marks.find(mark => mark.baseId === DEFENSE_CHARGE)!
  charge.effects.push(
    defineNativeEffect({
      id: 'fixture/charge-payment' as effectId,
      triggers: [EffectTrigger.OnBeforeConsumeStack, EffectTrigger.OnConsumeStack],
      apply(ctx) {
        if (ctx.parent.mark !== charge) return
        if (ctx.trigger === EffectTrigger.OnBeforeConsumeStack) {
          if (mode === 'veto') ctx.parent.available = false
          if (mode === 'partial') ctx.parent.setActualAmount(1)
        } else if (mode === 'refund') charge.stack += 1
      },
    }),
  )
  activate('effect_skill_spend_2_defense_charges_to_inflict_drowning')
  expect(count()).toBe(mode === 'refund' ? 1 : 2)
  expect(has('mark_nishui')).toBe(mode === 'refund')
})

it('caps defense charges at two and requires both charges to apply the status', () => {
  const { a, activate, count, has } = scenario()
  const initialDefense = a.activePet.stat.spd
  activate('effect_skill_gain_special_defense_charge')
  activate('effect_skill_spend_2_defense_charges_to_inflict_drowning')
  expect(count()).toBe(1)
  expect(a.activePet.stat.spd).toBe(initialDefense + 25)
  expect(has('mark_nishui')).toBe(false)

  activate('effect_skill_gain_special_defense_charge')
  activate('effect_skill_gain_special_defense_charge')
  expect(count()).toBe(2)
  expect(a.activePet.stat.spd).toBe(initialDefense + 50)
  activate('effect_skill_spend_2_defense_charges_to_inflict_drowning')
  expect(count()).toBe(0)
  expect(a.activePet.stat.spd).toBe(initialDefense)
  expect(has('mark_nishui')).toBe(true)
})

it('selects the one-stack floor and two-stack multiplier independently', () => {
  const { a, b, battle, activate, skill } = scenario()
  const result = (id: Parameters<typeof activate>[0]) => {
    const use = activate(id, EffectTrigger.TurnStart)
    const hit = new DamageContext(use, a.activePet, b.activePet, 50, DamageType.Special)
    battle.applyEffects(hit, EffectTrigger.OnBeforeCalculateDamage, skill)
    return { floor: hit.minThreshold, percent: hit.modified[0] }
  }
  const floor = 'effect_skill_min_damage_90_with_one_defense_charge'
  const multiplier = 'effect_skill_increase_damage_50_percent_with_2_defense_charges'
  expect(result(floor)).toEqual({ floor: 0, percent: 0 })
  activate('effect_skill_gain_special_defense_charge')
  expect(result(floor)).toEqual({ floor: 90, percent: 0 })
  expect(result(multiplier)).toEqual({ floor: 0, percent: 0 })
  activate('effect_skill_gain_special_defense_charge')
  expect(result(floor)).toEqual({ floor: 0, percent: 0 })
  expect(result(multiplier)).toEqual({ floor: 0, percent: 50 })
})
