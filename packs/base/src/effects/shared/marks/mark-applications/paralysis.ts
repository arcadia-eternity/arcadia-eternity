import {
  conditions,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  type BaseMark,
} from '@arcadia-eternity/battle/authoring'
import { markOnHit } from '../apply-mark'

export function buildParalysis(resolved: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_skill_add_mark_opponent_mabi: markOnHit(targets.opponentActive, resolved.get('mark_mabi')!),
    effect_skill_add_mark_opponent_mabi_10_percent: (() => {
      const parameters = {
        condition_1_percent: numberParam({
          default: 10,
          markId: 'mark_mabi',
          tags: ['skill_effect_probability', 'mark_mabi_chance'],
          legacyAliases: [],
        }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(conditions.selfUsesSkill, conditions.chance(parameters.condition_1_percent)),
        apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_mabi')!)),
      }
    })(),
    effect_skill_add_mark_opponent_mabi_15_percent: (() => {
      const parameters = {
        condition_1_percent: numberParam({
          default: 15,
          markId: 'mark_mabi',
          tags: ['skill_effect_probability', 'mark_mabi_chance'],
          legacyAliases: [],
        }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(conditions.selfUsesSkill, conditions.chance(parameters.condition_1_percent)),
        apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_mabi')!)),
      }
    })(),
    effect_skill_add_mark_opponent_mabi_20_percent: (() => {
      const parameters = {
        condition_1_percent: numberParam({
          default: 20,
          markId: 'mark_mabi',
          tags: ['skill_effect_probability', 'mark_mabi_chance'],
          legacyAliases: [],
        }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(conditions.selfUsesSkill, conditions.chance(parameters.condition_1_percent)),
        apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_mabi')!)),
      }
    })(),
    effect_skill_add_mark_opponent_mabi_70_percent: (() => {
      const parameters = {
        condition_1_percent: numberParam({
          default: 70,
          markId: 'mark_mabi',
          tags: ['skill_effect_probability', 'mark_mabi_chance'],
          legacyAliases: [],
        }),
      }
      return {
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        parameters,
        when: conditions.all(conditions.selfUsesSkill, conditions.chance(parameters.condition_1_percent)),
        apply: targets.opponentActive.apply(ops.addMark(resolved.get('mark_mabi')!)),
      }
    })(),
  })
}
