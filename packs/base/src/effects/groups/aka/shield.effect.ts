import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import {
  BaseMark,
  EffectTrigger,
  compileEffect,
  conditions,
  targets,
  values,
  ops,
  numberParam,
  ConfigModifierType,
  defineParameter,
  numberParameterSchema,
  parameterAddress,
  ParameterCatalog,
} from '@arcadia-eternity/battle/authoring'

const id = 'effect_skill_add_mark_shuiwenpingzhang'
/** Dependency supplied by the trusted catalog; this factory never substitutes a missing mark. */
@effectGroup({ id: 'shield' })
export class ShieldEffects {
  static build(context: Pick<EffectLoadingContext, 'mark'>) {
    const mark = context.mark('mark_shuiwenpingzhang')

    if (!(mark instanceof BaseMark) || mark.id !== 'mark_shuiwenpingzhang')
      throw new Error('Water shield candidate requires mark_shuiwenpingzhang content')
    const multiplier = defineParameter({
      address: parameterAddress(id, 'shield-stack', 'multiplier'),
      schema: numberParameterSchema(1),
      effectiveSchema: numberParameterSchema(),
      value: 1,
      operations: [ConfigModifierType.delta, ConfigModifierType.percent, ConfigModifierType.override],
      aliases: [`${id}.multiply_value`],
    })
    const parameters = new ParameterCatalog([multiplier])
    const factor = numberParam({
      default: multiplier.value,
      operations: multiplier.operations,
      legacyAddress: multiplier.address,
      legacyAliases: multiplier.aliases,
    })
    // Keep both legacy rounding steps, before mark-application hooks.
    const quarter = targets.ownerPet.select(pet => Math.floor(pet.stat.maxHp / 4)).first()
    const stack = values.combine(quarter, factor, (hp, multiple) => Math.floor(hp * multiple))
    const effect = compileEffect({
      id,
      triggers: [EffectTrigger.OnHit],
      parameters: { factor },
      markRelations: [{ operation: 'add', markId: mark.id, parameters: { stackMultiplier: factor } }],
      when: conditions.selfUsesSkill,
      apply: targets.ownerPet.apply(ops.addMark(mark, { stack })),
    })
    return Object.freeze({ effect, effects: { [effect.id]: effect }, parameters, multiplier })
  }
}
