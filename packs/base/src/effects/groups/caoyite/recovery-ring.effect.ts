import {
  conditions,
  contexts,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamageAmount } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage } from '../../shared/damage/damage-conditions'
import { markOnHit } from '../../shared/marks/apply-mark'
import { requireMark } from '../../shared/marks/mark-queries'
import { chanceToChangeStage } from '../../shared/stat-stages/chance-on-hit'

const ringTurns = defineEffectState({ id: 'base:recovery-ring-turns', type: 'number', default: 0 })
const thornChanceTag = 'mangcixi_spd_drop_chance'
const incomingAttack = conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage)

@effectGroup({ id: 'recovery-ring' })
export class RecoveryRing {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const recover = targets.ownerPet.apply(ops.heal(50))
    return defineEffects({
      effect_skill_reduce_opponent_spd_1_stage_35_percent: chanceToChangeStage(
        targets.skillTarget,
        'spd',
        -1,
        numberParam({ default: 35, tags: ['skill_effect_probability', thornChanceTag] }),
      ),
      effect_emblem_guarantee_mangcixi_spd_drop: {
        triggers: [EffectTrigger.OnBattleStart],
        apply: targets.ownerPet.apply(ops.addTaggedParameterModifier(thornChanceTag, 'override', 100)),
      },
      effect_skill_add_mark_self_maoshengzhihuan: markOnHit(
        targets.ownerPet,
        requireMark(marks, 'mark_maoshengzhihuan'),
      ),
      effect_mark_heal_50_on_first_attack_hit: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(
          incomingAttack,
          contexts.skillUse.condition((_, casts) =>
            casts.some(cast => cast.multihitResult === 1 || cast.landedHitCount === 1),
          ),
        ),
        apply: recover,
      },
      effect_mark_reduce_incoming_attack_damage_20: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: incomingAttack,
        apply: changeDamageAmount(-20),
      },
      effect_mark_heal_50_every_third_turn: {
        operations: [{ operation: 'heal', target: 'self' }],
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.ownerIsActive,
        apply: ctx => {
          const turns = (ctx.getEffectState(ringTurns) + 1) % 3
          ctx.ops.setEffectState(ringTurns, turns)
          if (turns === 0) recover(ctx)
        },
      },
    })
  }
}
