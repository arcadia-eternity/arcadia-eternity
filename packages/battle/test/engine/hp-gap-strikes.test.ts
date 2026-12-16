import { HpGapStrikeEffects } from '../../../../packs/base/src/effects/groups/masha/hp-gap-strikes.effect'
import { afterEach, expect, it } from 'vitest'
import {
  AttackTargetOpinion,
  BaseMark,
  EffectTrigger,
  TurnContext,
  UseSkillContext,
  type Battle,
  type baseMarkId,
} from '@arcadia-eternity/battle/engine'
import { engineEffect, installEffectParameters, makeScenario } from './scenario'

const battles: Battle[] = []

afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

const rules = [
  { id: 'effect_skill_double_power_if_hp_gap_at_most_20', gap: 20, kind: 'power' },
  { id: 'effect_skill_double_power_if_hp_gap_at_most_130', gap: 130, kind: 'power' },
  { id: 'effect_skill_sure_crit_if_hp_gap_at_most_90', gap: 90, kind: 'crit' },
  { id: 'effect_skill_sure_crit_if_hp_gap_at_most_110', gap: 110, kind: 'crit' },
] as const

it.each(rules)('$id accepts both exact boundaries and rejects the next point', ({ id, gap, kind }) => {
  const { a, b, battle, debuff } = makeScenario()
  battles.push(battle)
  const marks = new Map(
    ['mark_nishui', 'mark_meihuo', 'mark_shuidun', 'mark_zhiyuzhiquan'].map(id => [
      id,
      new BaseMark(id as baseMarkId, [], debuff.config),
    ]),
  )
  const effects = HpGapStrikeEffects.build({ marks })
  installEffectParameters(battle.configSystem, effects)
  const skill = a.activePet.skills[0]
  skill.effects.splice(0, skill.effects.length, engineEffect(effects[id]))
  for (const pet of [a.activePet, b.activePet]) pet.attributeSystem.updateBaseValue('maxHp', 1000)
  a.activePet.currentHp = 500

  for (const difference of [-gap - 1, -gap, gap, gap + 1]) {
    b.activePet.currentHp = 500 + difference
    const use = new UseSkillContext(new TurnContext(battle), a, a.activePet, AttackTargetOpinion.opponent, skill)
    use.updateActualTarget()
    use.power = 100
    battle.applyEffects(use, EffectTrigger.AfterUseSkillCheck)
    const withinGap = Math.abs(difference) <= gap
    if (kind === 'power') expect(use.power).toBe(withinGap ? 200 : 100)
    else expect(use.critOverrides.some(override => override.willCrit)).toBe(withinGap)
  }
})
