import {
  actions,
  attributeModifierPoints,
  conditions,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  ops,
  targets,
  values,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { below } from '../../shared/attributes/number-conditions'
import { ownerPetValues, opponentActiveValues } from '../../shared/attributes/pet-values'
import { skillDamageBonus } from '../../shared/damage/damage-conditions'
import { markOnHit } from '../../shared/marks/apply-mark'
import { ownerHasActiveMark, opponentHasMark, requireMark } from '../../shared/marks/mark-queries'
import { onSkillHit } from '../../shared/skills/skill-events'

const areaActive = defineEffectState({ id: 'base:trait-area-active', type: 'boolean', default: true })

function defenseAdvantage(points: number) {
  // Each target keeps its own captured contribution. Rebinding to zero suspends it while benched.
  const adjust = (side: 'owner' | 'opponent') => {
    const target = side === 'owner' ? targets.ownerPet : targets.opponentActive
    const amount = values
      .effectState(areaActive)
      .map(active => attributeModifierPoints(active ? (side === 'owner' ? points : -points) : 0))
      .capture({ key: 'strength', scope: 'binding' })
    return actions.sequence(
      ...(['def', 'spd'] as const).map(attribute =>
        target.apply(
          ops.bindAttribute({
            key: `${side}-${attribute}`,
            attribute,
            operation: 'delta',
            value: amount,
            lifetime: 'sourceMark',
            missing: 'detach',
          }),
        ),
      ),
    )
  }
  return {
    triggers: [EffectTrigger.OnMarkCreated, EffectTrigger.OnSwitchIn, EffectTrigger.OnSwitchOut] as const,
    when: conditions.ownerIsActive,
    apply: actions.sequence(
      ctx => ctx.ops.setEffectState(areaActive, ctx.trigger !== EffectTrigger.OnSwitchOut),
      actions.choose(
        conditions.any(
          conditions.ownerSwitchesIn,
          conditions.ownerSwitchesOut,
          ctx => ctx.trigger === EffectTrigger.OnMarkCreated,
        ),
        adjust('owner'),
      ),
      adjust('opponent'),
    ),
  }
}

@effectGroup({ id: 'dimensional-shields' })
export class DimensionalShields {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const bleed = requireMark(marks, 'mark_liuxie')
    const area = (id: string) => conditions.any(ownerHasActiveMark(id), opponentHasMark(id))
    const shield = (id: string, stack: number) => targets.ownerPet.apply(ops.addMark(requireMark(marks, id), { stack }))
    return defineEffects({
      effect_ability_inflict_50_bleeding_on_shield_break: {
        triggers: [EffectTrigger.OnConsumeStack],
        when: ctx =>
          ctx.parent.reason === 'shield' &&
          ctx.parent.actualAmount > 0 &&
          ctx.parent.mark.stack === 0 &&
          ctx.parent.mark.owner === ctx.read(targets.ownerPet.first()),
        apply: targets.opponentActive.apply(ops.addMark(bleed, { stack: 50 })),
      },
      effect_emblem_heal_6_percent_at_turn_end_if_opponent_bleeding: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.all(
          conditions.ownerIsActive,
          conditions.any(opponentHasMark('mark_liuxie'), opponentHasMark('mark_qiangliliuxie')),
        ),
        apply: targets.ownerPet.apply(ops.healByMaxHp(6)),
      },
      effect_mark_defense_advantage_40: defenseAdvantage(40),
      effect_mark_defense_advantage_80: defenseAdvantage(80),
      effect_skill_add_50_damage_if_slower: skillDamageBonus(
        50,
        below(ownerPetValues.stat('spe'), opponentActiveValues.stat('spe')),
      ),
      effect_skill_inflict_50_bleeding: markOnHit(targets.skillTarget, bleed, { stack: 50 }),
      effect_skill_add_17_percent_spd_damage: skillDamageBonus(
        ownerPetValues.statWithoutStages('spd').map(value => Math.floor((value * 17) / 100)),
      ),
      effect_skill_gain_shield_by_trait_area: onSkillHit(
        actions.choose(
          area('mark_tezhilingyu_advanced'),
          shield('mark_ciyuanpingzhang', 200),
          actions.choose(area('mark_tezhilingyu'), shield('mark_ciyuanhudun', 150)),
        ),
      ),
    })
  }
}
