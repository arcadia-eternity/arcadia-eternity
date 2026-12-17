// Test-only expedition catalog. Never register these effects in the base pack.
import {
  AddMarkContext,
  DamageType,
  EffectTrigger,
  IgnoreStageStrategy,
  NativeSkillSchema,
  addMark,
  createContentCatalog,
  trainingStat,
  prepareSkillParameters,
  type ContentPrototypeData,
  type Pet,
  type effectId,
  type SkillParameterPolicy,
} from '@arcadia-eternity/battle/engine'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { createCatalog, createEffects } from '@arcadia-eternity/data-pack-base/effects'
import { defineNativeEffect } from '../../src/engine/content/native-effect'

type Stat = 'hp' | 'atk' | 'def' | 'spd'

function reference(pet: Pet, stat: Stat) {
  const nature = pet.natureMultipliers
  if (!nature) throw new Error('Expected catalog nature')
  const trained = (level: number) =>
    trainingStat(stat, pet.base.baseStats[stat], level, pet.ivs[stat], pet.evs[stat], nature[stat])
  if (stat === 'hp') return Number(pet.attributeSystem.projectBaseValue('maxHp', trained(100)))
  // Fixtures use flat non-stage bonuses only (强攻). Never scale those by 100 / level.
  return trained(100) + pet.getEffectiveStat(false, IgnoreStageStrategy.all)[stat] - trained(pet.level)
}

function points(excess: number, level: number, scale = 1) {
  return excess <= 0 ? 0 : Math.max(1, Math.floor((excess * scale * level) / 100))
}

const skillRules = {
  'priority-above-attack': { stat: 'atk', trigger: EffectTrigger.BeforeSort },
  'sure-hit-above-attack': { stat: 'atk', trigger: EffectTrigger.AfterUseSkillCheck },
  'power-from-max-hp-excess': { stat: 'hp', trigger: EffectTrigger.BeforeHit },
  'mark-from-max-hp-excess': { stat: 'hp', trigger: EffectTrigger.OnHit },
  'damage-from-max-hp-excess': { stat: 'hp', trigger: EffectTrigger.OnBeforeCalculateDamage },
  'damage-from-attack-excess': { stat: 'atk', trigger: EffectTrigger.OnBeforeCalculateDamage },
} as const

const bonuses = new Set([
  'skill_fansheguike',
  'skill_hanbinghujia',
  'skill_dongqipenshe',
  'skill_hanbingbaofa',
  'skill_yutuyishi',
  'skill_yutulingshi',
  'skill_yutubaibashi',
])

export async function expeditionCatalog(
  data: ContentPrototypeData,
  policy: SkillParameterPolicy | undefined,
  defense: 420 | 440 | 500,
) {
  // Resolve the environment before substituting the seven local behavior uses.
  const tuned = await prepareSkillParameters(data, 'expedition/test/' + defense, policy)
  const uses = new Map<
    effectId,
    { kind: keyof typeof skillRules; baseline: number; scale: number; cap: number; mark: string }
  >()
  const skills = tuned.data.skills.map(raw => {
    if (!bonuses.has((raw as { id: string }).id)) return raw
    const skill = NativeSkillSchema.parse(raw)
    const use = skill.behaviors?.[0]
    if (skill.behaviors?.length !== 1 || typeof use?.params?.baseline !== 'number') throw new Error(skill.id)
    const { baseline, scale = 1, cap = 0, mark = '' } = use.params
    if (
      !Object.hasOwn(skillRules, use.definitionId) ||
      typeof scale !== 'number' ||
      typeof cap !== 'number' ||
      typeof mark !== 'string'
    )
      throw new Error(skill.id)
    const kind = use.definitionId as keyof typeof skillRules
    const id = ('effect_expedition_' + kind + '_' + scale) as effectId
    if (uses.has(id)) throw new Error('Duplicate trial effect ' + id)
    uses.set(id, { kind, baseline, scale, cap, mark })
    return { ...skill, behaviors: [], effect: [...(skill.effect ?? []), id] }
  })
  return createContentCatalog(
    { ...tuned.data, skills },
    tuned.revision,
    marks => {
      const base = createCatalog(marks)
      const effects = new Map(base.effects)
      for (const [id, { kind, baseline, scale, cap, mark }] of uses) {
        const { stat, trigger } = skillRules[kind]
        const excess = (pet: Pet) => reference(pet, stat) - baseline
        if (trigger === EffectTrigger.OnBeforeCalculateDamage) {
          effects.set(
            id,
            defineNativeEffect({
              id,
              triggers: [trigger],
              when: ({ source, parent, sourceActor }) =>
                source === parent.source && !!sourceActor && excess(sourceActor) > 0,
              apply({ sourceActor, parent }) {
                if (sourceActor) parent.addModified(0, points(excess(sourceActor), sourceActor.level))
              },
            }),
          )
          continue
        }
        effects.set(
          id,
          defineNativeEffect({
            id,
            triggers: [trigger],
            when: ({ source, parent }) => source === parent.skill && excess(parent.pet) > 0,
            apply(ctx) {
              const use = ctx.parent
              const bonus = excess(use.pet)
              switch (ctx.trigger) {
                case EffectTrigger.BeforeSort:
                  use.priority++
                  break
                case EffectTrigger.AfterUseSkillCheck:
                  use.setSureHit(2)
                  break
                case EffectTrigger.BeforeHit:
                  use.addPower(cap ? Math.min(bonus, cap) : bonus)
                  break
                case EffectTrigger.OnHit: {
                  const shield = marks.get(mark)
                  if (!shield) throw new Error(mark)
                  addMark(new AddMarkContext(ctx, use.pet, shield, points(bonus, use.pet.level, scale)))
                }
              }
            },
          }),
        )
      }
      for (const [key, stat, type] of [
        ['effect_ability_reduce_damage_when_max_hp_over_500', 'hp', undefined],
        ['effect_ability_reduce_incoming_physical_damage_10_percent_if_def_above_500', 'def', DamageType.Physical],
        ['effect_ability_reduce_special_damage_10_percent_if_spd_over_500', 'spd', DamageType.Special],
      ] as const) {
        effects.set(
          key,
          defineNativeEffect({
            id: key as effectId,
            triggers: [EffectTrigger.OnBeforeCalculateDamage],
            when: ({ sourceActor, parent }) =>
              sourceActor === parent.target &&
              (type === undefined || parent.damageType === type) &&
              reference(sourceActor, stat) > (stat === 'hp' ? 500 : defense),
            apply: ({ parent }) => parent.addModified(-10, 0),
          }),
        )
      }
      for (const [key, stat] of [
        ['effect_skill_set_hits_by_def_div_100_min_1_max_6', 'def'],
        ['effect_skill_multihit_1_per_100_spd_max_6', 'spd'],
      ] as const) {
        effects.set(
          key,
          defineNativeEffect({
            id: key as effectId,
            triggers: [EffectTrigger.AfterUseSkillCheck],
            when: ({ source, parent }) => source === parent.skill,
            apply({ parent }) {
              parent.multihit = Math.min(6, Math.max(1, Math.floor(reference(parent.pet, stat) / 100)))
            },
          }),
        )
      }
      return { ...base, effects }
    },
    ({ marks }) => ({ nativeExports: createEffects({ sdk, marks, id: local => local }) }),
  )
}
