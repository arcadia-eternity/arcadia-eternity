import { effect } from '@arcadia-eternity/battle/effect-loading'
import type { CodeEffectModuleContext } from '@arcadia-eternity/battle/authoring'

const parameters = { baseline: { kind: 'number', default: 500, minimum: 0, integer: true } } as const

function attackExcess(sdk: CodeEffectModuleContext['sdk'], value: number) {
  const baseline = sdk.numberParam({ default: value })
  const attack = sdk.targets.ownerPet.first().attribute('atk', { ignoreStageStrategy: 'all' })
  const excess = sdk.values.combine(attack, baseline, (amount, threshold) => amount - threshold)
  const when = sdk.conditions.all(sdk.conditions.selfUsesSkill, frame => (frame.read(excess) ?? 0) > 0)
  return { baseline, excess, when }
}

@effect({ id: 'priority-above-attack', sourceKind: 'skill' })
export class PriorityAboveAttack {
  static create({ id, sdk }: CodeEffectModuleContext) {
    return sdk.defineNativeBehavior({
      id: id('priority-above-attack'),
      sourceKind: 'skill',
      parameters,
      build({ effectId, params }) {
        const { baseline, when } = attackExcess(sdk, params.baseline as number)
        return sdk.defineEffect({
          id: effectId,
          triggers: [sdk.EffectTrigger.BeforeSort],
          priority: 0,
          parameters: { baseline },
          when,
          apply: sdk.contexts.skillUse.property('priority').apply(sdk.ops.add(1)),
        })
      },
    })
  }
}

@effect({ id: 'sure-hit-above-attack', sourceKind: 'skill' })
export class SureHitAboveAttack {
  static create({ id, sdk }: CodeEffectModuleContext) {
    return sdk.defineNativeBehavior({
      id: id('sure-hit-above-attack'),
      sourceKind: 'skill',
      parameters,
      build({ effectId, params }) {
        const { baseline, when } = attackExcess(sdk, params.baseline as number)
        return sdk.defineEffect({
          id: effectId,
          triggers: [sdk.EffectTrigger.AfterUseSkillCheck],
          priority: 0,
          parameters: { baseline },
          when,
          apply: sdk.contexts.skillUse.apply(sdk.ops.setSureHit(2)),
        })
      },
    })
  }
}

@effect({ id: 'damage-from-attack-excess', sourceKind: 'skill' })
export class DamageFromAttackExcess {
  static create({ id, sdk }: CodeEffectModuleContext) {
    return sdk.defineNativeBehavior({
      id: id('damage-from-attack-excess'),
      sourceKind: 'skill',
      parameters,
      build({ effectId, params }) {
        const { baseline, excess, when } = attackExcess(sdk, params.baseline as number)
        return sdk.defineEffect({
          id: effectId,
          triggers: [sdk.EffectTrigger.OnBeforeCalculateDamage],
          priority: 0,
          parameters: { baseline },
          when,
          apply: sdk.contexts.damage.apply(sdk.ops.modifyDamage({ percent: 0, delta: excess })),
        })
      },
    })
  }
}
