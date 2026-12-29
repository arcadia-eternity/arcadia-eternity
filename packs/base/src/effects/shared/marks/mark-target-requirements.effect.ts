import { defineEffects, EffectTrigger, ops, Pet, type EffectFrame } from '@arcadia-eternity/battle/authoring'
import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { canBeBurned, canBeDrowned, canBeFrostbitten, canBeSeeded } from './status-targets'

function requirePetTarget(accepts: (pet: Pet) => boolean) {
  return {
    triggers: [EffectTrigger.OnCheckMarkTarget] as const,
    operations: ['disableContext'] as const,
    when: ({ parent }: EffectFrame<EffectTrigger.OnCheckMarkTarget>) =>
      !(parent.target instanceof Pet) || !accepts(parent.target),
    apply: (ctx: EffectFrame<EffectTrigger.OnCheckMarkTarget>) => ops.disableContext()(ctx, [ctx.parent]),
  }
}

@effectGroup({ id: 'mark-target-requirements' })
export class MarkTargetRequirements {
  static build() {
    return defineEffects({
      effect_mark_require_non_grass_target: requirePetTarget(canBeSeeded),
      effect_mark_require_non_water_target: requirePetTarget(canBeDrowned),
      effect_mark_require_non_fire_target: requirePetTarget(canBeBurned),
      effect_mark_require_non_ice_target: requirePetTarget(canBeFrostbitten),
      effect_mark_require_non_wind_target: requirePetTarget(pet => !pet.elements.includes('Wind')),
    })
  }
}
