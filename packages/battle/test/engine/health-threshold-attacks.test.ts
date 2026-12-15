import {
  AttackTargetOpinion,
  BaseMark,
  DamageContext,
  DamageType,
  EffectTrigger,
  Element,
  TurnContext,
  UseSkillContext,
  dealDamage,
  type Battle,
  type baseMarkId,
} from '@arcadia-eternity/battle/engine'
import { afterEach, expect, it } from 'vitest'
import { HealthThresholdAttackEffects } from '../../../../packs/base/src/effects/groups/yingfei/health-threshold-attacks.effect'
import { generatedVitalSequences } from '../../../../packs/base/src/effects/shared/health/vital-sequences.effect'
import { advanceDeferredTurn } from './deferred-scenario'
import { engineEffect, installEffectParameters, makeScenario } from './scenario'

const battles: Battle[] = []
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

function fixture() {
  const { battle, a, b, debuff } = makeScenario()
  battles.push(battle)
  for (const pet of [a.activePet, b.activePet]) {
    pet.marks.splice(0)
    pet.skills[0].effects.splice(0)
  }
  const armorId = 'mark_yinengkui' as baseMarkId
  const armor = new BaseMark(armorId, [engineEffect(generatedVitalSequences.effect_mark_reflect_damage_1_4)], {
    ...debuff.config,
    duration: 5,
  })
  const paralysis = new BaseMark('mark_tanhuan' as baseMarkId, [], debuff.config)
  const effects = HealthThresholdAttackEffects.build({
    marks: new Map([
      [armor.id, armor],
      [paralysis.id, paralysis],
    ]),
  })
  installEffectParameters(battle.configSystem, {
    ...effects,
    reflect: generatedVitalSequences.effect_mark_reflect_damage_1_4,
  })
  const use = (player = a) => {
    const pet = player.activePet
    const cast = new UseSkillContext(new TurnContext(battle), player, pet, AttackTargetOpinion.opponent, pet.skills[0])
    cast.updateActualTarget()
    return cast
  }
  return { battle, a, b, armor, effects, use }
}

it('doubles power and bypasses shields only above their respective health thresholds', () => {
  const { battle, a, b, effects, use } = fixture()
  a.activePet.skills[0].effects.push(
    engineEffect(effects.effect_skill_double_power_if_opponent_hp_above_half),
    engineEffect(effects.effect_skill_ignore_shield_if_opponent_hp_above_quarter),
  )
  const target = b.activePet
  for (const [hp, multiplier, ignoreShield] of [
    [Math.floor(target.stat.maxHp / 2) + 1, 2, true],
    [Math.floor(target.stat.maxHp / 2), 1, true],
    [Math.floor(target.stat.maxHp / 4), 1, false],
  ] as const) {
    target.currentHp = hp
    const cast = use()
    const basePower = cast.power
    battle.applyEffects(cast, EffectTrigger.AfterUseSkillCheck, cast.skill)
    expect(cast.power).toBe(basePower * multiplier)
    expect(cast.ignoreShield).toBe(ignoreShield)
  }
})

it.each([
  [50, 100],
  [51, 110],
  [70, 110],
  [71, 115],
  [100, 125],
])('applies the exclusive attack damage tier for opposing rage %i', (rage, expectedDamage) => {
  const { a, b, use, effects } = fixture()
  const cast = use()
  cast.skill.effects.push(engineEffect(effects.effect_ability_increase_attack_damage_10_15_25_percent_by_opponent_rage))
  b.currentRage = rage
  const strike = new DamageContext(cast, cast.skill, b.activePet, 100, DamageType.Special)
  dealDamage(strike)
  expect(strike.result?.modifiedDamage).toBe(expectedDamage)
  expect(a.activePet.currentHp).toBe(a.activePet.stat.maxHp)
})

it.each([
  [Element.Psychic, 55],
  [Element.Dragon, 50],
])('checks the actual strike element %s before amplifying damage', (element, expectedDamage) => {
  const { b, effects, use } = fixture()
  const cast = use()
  cast.element = element
  cast.skill.effects.push(engineEffect(effects.effect_emblem_increase_psychic_skill_damage_10_percent))
  const strike = new DamageContext(cast, cast.skill, b.activePet, 50, DamageType.Special)
  dealDamage(strike)
  expect(strike.result?.modifiedDamage).toBe(expectedDamage)
})

it('creates a five-round mark and reflects a quarter of actual incoming damage', () => {
  const { battle, a, use, effects, armor } = fixture()
  const cast = use()
  cast.skill.effects.push(engineEffect(effects.effect_skill_add_quarter_damage_reflection_to_self))
  battle.applyEffects(cast, EffectTrigger.OnHit, cast.skill)
  expect(a.activePet.marks.find(mark => mark.baseId === armor.id)?.duration).toBe(5)

  const attacker = battle.getOpponent(a)
  const attack = use(attacker)
  const hp = attacker.activePet.currentHp
  const strike = new DamageContext(attack, attack.skill, a.activePet, 43, DamageType.Special)
  dealDamage(strike)
  expect(attacker.activePet.currentHp).toBe(hp - 10)
  for (let round = 0; round < 4; round++) advanceDeferredTurn(battle)
  expect(a.activePet.marks.some(mark => mark.baseId === armor.id)).toBe(true)
  advanceDeferredTurn(battle)
  expect(a.activePet.marks.some(mark => mark.baseId === armor.id)).toBe(false)
})

it('checks the opposing health before this strike when draining rage', () => {
  const { b, use, effects } = fixture()
  const cast = use()
  cast.skill.effects.push(engineEffect(effects.effect_skill_reduce_opponent_rage_10_if_hp_below_half))
  const opponent = b.activePet
  opponent.currentHp = Math.ceil(opponent.stat.maxHp / 2)
  b.currentRage = 50
  const hit = () => dealDamage(new DamageContext(cast, cast.skill, opponent, 20, DamageType.Special))

  const damageRage = Math.floor((20 * 49) / opponent.stat.maxHp)
  hit()
  expect(b.currentRage).toBe(50 + damageRage)
  hit()
  expect(b.currentRage).toBe(40 + 2 * damageRage)
})
