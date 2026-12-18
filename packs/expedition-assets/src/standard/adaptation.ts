import {
  DamageType,
  EffectTrigger as At,
  Pet,
  StatLevelMarkInstanceImpl,
  trainingStat,
  defineNativeEffect,
  effectAuthoring as native,
  type effectId,
  type TrustedEffectFactory,
} from '@arcadia-eternity/battle/engine'
import * as sdk from '@arcadia-eternity/battle/authoring'
import type { BundledEffects } from '@arcadia-eternity/battle/sandbox/effects'

type Stat = 'hp' | 'atk' | 'def' | 'spd'
// Only these effects read a reference stat. No writes to the Pet, stage marks,
// current health, or boss health budget. Use the live form and investment.
export function referenceStat(pet: Pet, stat: Stat) {
  const nature = pet.natureMultipliers
  if (!nature) throw Error('Missing expedition nature')
  let result = trainingStat(
    stat,
    pet.base.baseStats[stat],
    100,
    pet.ivs[stat],
    pet.evs[stat],
    nature[stat],
    pet.owner?.battle?.enhancementActive ? pet.enhancementBonus?.[stat] : 0,
  )
  const system = pet.attributeSystem
  if (stat === 'hp') return Number(system.projectBaseValue('maxHp', result))
  // The attribute system supplies applicable modifiers in resolution order.
  // Replay their own numeric operation on the alternate base, excluding stages.
  system.getCurrentValue(stat, modifier => {
    if (!(modifier.source instanceof StatLevelMarkInstanceImpl && modifier.value === modifier.source.stageMultiplier$))
      result = modifier.apply(result, stat)
    return false
  })
  return result
}

const { conditions, targets, contexts, ops, values, numberParam, defineNativeBehavior, defineEffect } = sdk
const owner = targets.ownerPet.first()
function excessParameters(stat: 'atk' | 'hp', param: number, scale = 1) {
  const baseline = numberParam({ default: param })
  const amount = owner.map(p => {
    if (!(p instanceof Pet)) throw Error('Missing standard expedition owner')
    return referenceStat(p, stat)
  })
  const excess = values.combine(amount, baseline, (value, limit) => value - limit)
  const points = values.combine(
    excess,
    owner.map(p => p.level),
    (value, level) => (value <= 0 ? 0 : Math.max(1, Math.floor((value * scale * level) / 100))),
  )
  const when = conditions.all(conditions.selfUsesSkill, frame => (frame.read(excess) ?? 0) > 0)
  return { baseline, points, excess, when }
}

// Preserve the base export IDs, parameter schemas and per-use identities.
// The installed pack remains immutable and ordinary catalogs see its original builders.
export function expeditionBehaviors(
  exports: readonly sdk.NativeBehaviorExport[],
  marks: sdk.CodeEffectModuleContext['marks'],
) {
  return exports.map(entry => {
    switch (entry.id) {
      case 'priority-above-attack':
      case 'sure-hit-above-attack':
        return defineNativeBehavior({
          ...entry,
          build({ effectId, params }) {
            const { baseline, when } = excessParameters('atk', Number(params.baseline))
            const priority = entry.id === 'priority-above-attack'
            return defineEffect({
              id: effectId,
              triggers: [priority ? At.BeforeSort : At.AfterUseSkillCheck],
              parameters: { baseline },
              when,
              apply: priority
                ? contexts.skillUse.property('priority').apply(ops.add(1))
                : contexts.skillUse.apply(ops.setSureHit(2)),
            })
          },
        })
      case 'damage-from-attack-excess':
      case 'damage-from-max-hp-excess':
        return defineNativeBehavior({
          ...entry,
          build({ effectId, params }) {
            const { baseline, when, points } = excessParameters(
              entry.id === 'damage-from-attack-excess' ? 'atk' : 'hp',
              Number(params.baseline),
            )
            return defineEffect({
              id: effectId,
              triggers: [At.OnBeforeCalculateDamage],
              parameters: { baseline },
              when,
              apply: contexts.damage.apply(ops.modifyDamage({ percent: 0, delta: points })),
            })
          },
        })
      case 'power-from-max-hp-excess':
        return defineNativeBehavior({
          ...entry,
          build({ effectId, params }) {
            const { baseline, when, excess } = excessParameters('hp', Number(params.baseline))
            const cap = Number(params.cap)
            return defineEffect({
              id: effectId,
              triggers: [At.BeforeHit],
              parameters: { baseline, cap: numberParam({ default: cap }) },
              when,
              apply: contexts.skillUse.apply(ops.addPower(cap ? excess.map(n => Math.min(n, cap)) : excess)),
            })
          },
        })
      case 'mark-from-max-hp-excess':
        return defineNativeBehavior({
          ...entry,
          build({ effectId, params }) {
            const scale = Number(params.scale)
            const { baseline, when, points } = excessParameters('hp', Number(params.baseline), scale)
            const mark = marks.get(String(params.mark))
            if (!mark) throw Error('Missing expedition shield ' + params.mark)
            return defineEffect({
              id: effectId,
              triggers: [At.OnHit],
              parameters: {
                baseline,
                scale: numberParam({ default: scale }),
                mark: sdk.stringParam({ default: String(params.mark) }),
              },
              when,
              apply: targets.ownerPet.apply(ops.addMark(mark, { stack: points })),
            })
          },
        })
      default:
        return entry
    }
  })
}

export function expeditionThresholds(create: TrustedEffectFactory): TrustedEffectFactory {
  return marks => {
    const catalog = create(marks)
    const effects = new Map(catalog.effects)
    // Expedition members have fractional weights. A shield mark requires an
    // integral stack before OnBeforeAddMark (including energy barrier) runs.
    const shield = marks.get('mark_zhifanghudun')
    const weightShield = 'effect_skill_add_mark_zhifanghudun_stack_with_weight'
    if (!shield || !effects.has(weightShield)) throw Error('Missing expedition weight shield')
    effects.set(
      weightShield,
      native.compileEffect({
        id: weightShield,
        triggers: [At.OnHit],
        when: native.conditions.selfUsesSkill,
        apply: native.targets.ownerPet.apply(
          native.ops.addMark(shield, {
            stack: native.targets.ownerPet.first().map(p => Math.floor(p.stat.weight)),
          }),
        ),
      }),
    )
    for (const [id, stat, type] of [
      ['effect_ability_reduce_damage_when_max_hp_over_500', 'hp', undefined],
      ['effect_ability_reduce_incoming_physical_damage_10_percent_if_def_above_500', 'def', DamageType.Physical],
      ['effect_ability_reduce_special_damage_10_percent_if_spd_over_500', 'spd', DamageType.Special],
    ] as const) {
      if (!effects.has(id)) throw Error('Missing expedition trait ' + id)
      effects.set(
        id,
        defineNativeEffect({
          id: id as effectId,
          triggers: [At.OnBeforeCalculateDamage],
          when: ({ sourceActor, parent }) =>
            sourceActor === parent.target &&
            (type === undefined || parent.damageType === type) &&
            referenceStat(sourceActor, stat) > 500,
          apply: ({ parent }) => parent.addModified(-10, 0),
        }),
      )
    }
    for (const [id, stat] of [
      ['effect_skill_set_hits_by_def_div_100_min_1_max_6', 'def'],
      ['effect_skill_multihit_1_per_100_spd_max_6', 'spd'],
    ] as const) {
      if (!effects.has(id)) throw Error('Missing expedition skill ' + id)
      effects.set(
        id,
        defineNativeEffect({
          id: id as effectId,
          triggers: [At.AfterUseSkillCheck],
          when: ({ source, parent }) => source === parent.skill,
          apply({ parent }) {
            parent.multihit = Math.min(6, Math.max(1, Math.floor(referenceStat(parent.pet, stat) / 100)))
          },
        }),
      )
    }
    return { ...catalog, effects }
  }
}

export function standardBattleBundle(bundle: BundledEffects): BundledEffects {
  const factories = new Map(bundle.factories)
  const id = '@arcadia-eternity/data-pack-base'
  const base = factories.get(id)
  if (!base?.createEffects || !base.createCatalog) throw Error('Missing expedition base')
  const create = base.createEffects
  factories.set(id, {
    createCatalog: expeditionThresholds(base.createCatalog),
    createEffects: ctx => expeditionBehaviors(create(ctx), ctx.marks),
  })
  return { ...bundle, factories }
}
