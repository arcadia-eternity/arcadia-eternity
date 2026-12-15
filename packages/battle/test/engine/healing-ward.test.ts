import {
  BaseMark,
  DamageContext,
  DamageType,
  EffectContext,
  EffectTrigger,
  HealContext,
  StackStrategy,
  TurnContext,
  UseSkillContext,
  dealDamage,
  heal,
  type Battle,
  type baseMarkId,
} from '@arcadia-eternity/battle/engine'
import { afterEach, expect, it } from 'vitest'
import { HealingWardEffects } from '../../../../packs/base/src/effects/groups/teluyi/healing-ward.effect'
import { engineEffect, installEffectParameters, makeScenario } from './scenario'

const wardId = 'mark_senlinzhufu'
const capId = 'mark_senlinhuhuan'
const battles: Battle[] = []

afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

function setup(equipEmblem = false) {
  const { a, b, battle, debuff } = makeScenario()
  battles.push(battle)
  const config = { ...debuff.config, duration: -1, persistent: true, stackStrategy: StackStrategy.refresh }
  const ward = new BaseMark(wardId as baseMarkId, [], config)
  const cap = new BaseMark(capId as baseMarkId, [], config)
  const effects = HealingWardEffects.build({
    marks: new Map([
      [wardId, ward],
      [capId, cap],
    ]),
  })
  installEffectParameters(battle.configSystem, effects)
  ward.effects.push(engineEffect(effects.effect_mark_increase_healing_received_25_percent))
  cap.effects.push(
    engineEffect(effects.effect_mark_cap_attack_damage_at_100),
    engineEffect(effects.effect_mark_remove_self_after_taking_attack_damage),
  )
  const target = a.activePet
  target.attributeSystem.updateBaseValue('maxHp', 2000)
  target.currentHp = 2000
  const traits = [engineEffect(effects.effect_ability_reduce_attack_damage_taken_10_percent_if_healing_ward)]
  if (equipEmblem) traits.push(engineEffect(effects.effect_emblem_increase_healing_received_5_percent_if_healing_ward))
  const trait = new BaseMark('fixture/ward-trait' as baseMarkId, traits, config).createInstance()
  trait.setOwner(target, battle.emitter)
  target.marks.push(trait)
  const strike = (amount: number, type = DamageType.Physical) => {
    const caster = b.activePet
    const skill = caster.skills[0]
    const cast = new UseSkillContext(new TurnContext(battle), b, caster, skill.target, skill)
    const hit = new DamageContext(cast, skill, target, amount, type)
    dealDamage(hit)
    return hit.result?.hpLoss
  }
  const cast = (index: number) => {
    const skill = target.skills[0]
    const effect = [
      effects.effect_skill_apply_healing_ward,
      effects.effect_skill_apply_next_attack_damage_cap_100,
      effects.effect_skill_start_6_percent_recovery_for_five_rounds_if_healing_ward,
    ][index]
    skill.effects.splice(0, skill.effects.length, engineEffect(effect))
    const context = new UseSkillContext(new TurnContext(battle), a, target, skill.target, skill)
    context.updateActualTarget()
    battle.applyEffects(context, EffectTrigger.OnHit, skill)
  }
  const recover = (amount: number) => {
    const before = target.currentHp
    const skill = target.skills[0]
    const parent = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, skill)
    heal(new HealContext(parent, skill, target, amount))
    return target.currentHp - before
  }
  const endRound = (round: number) => {
    const before = target.currentHp
    battle.currentTurn = round
    battle.applyEffects(new TurnContext(battle), EffectTrigger.TurnEnd, target.skills[0])
    return target.currentHp - before
  }
  return { strike, cast, recover, endRound, target }
}

it.each([
  [false, 125],
  [true, 130],
])('applies the ward healing increase and conditional emblem (%s)', (equipEmblem, restoration) => {
  const fixture = setup(equipEmblem)
  expect(fixture.strike(300)).toBe(300)
  expect(fixture.recover(100)).toBe(100)
  fixture.cast(0)
  expect(fixture.strike(100)).toBe(90)
  expect(fixture.recover(100)).toBe(restoration)
})

it('caps the next direct strike and consumes the cap even on a small strike', () => {
  const fixture = setup()
  fixture.cast(1)
  expect(fixture.strike(151)).toBe(100)
  expect(fixture.strike(151)).toBe(151)
  fixture.cast(1)
  expect(fixture.strike(60)).toBe(60)
  expect(fixture.strike(151)).toBe(151)
})

it('heals at five round ends after activation without a new visible mark', () => {
  const fixture = setup()
  fixture.strike(900)
  fixture.cast(2)
  expect(fixture.endRound(1)).toBe(0)
  fixture.cast(0)
  fixture.cast(2)
  expect(fixture.target.marks.filter(mark => mark.isActive).map(mark => mark.baseId)).toEqual([
    'fixture/ward-trait',
    wardId,
  ])
  for (let round = 1; round <= 5; round++) expect(fixture.endRound(round)).toBe(150)
  expect(fixture.endRound(6)).toBe(0)
})
