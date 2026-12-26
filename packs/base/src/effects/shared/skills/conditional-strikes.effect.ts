import {
  actions,
  conditions,
  contexts,
  defineEffects,
  numberParam,
  ops,
  targets,
  values,
  type Pet,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { chanceToMarkOnHit } from '../marks/apply-mark'
import { ownerHasActiveMark, requireMark } from '../marks/mark-queries'
import { addSkillPower } from './power'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from './skill-events'

function spendHpForPower(cost: number) {
  return {
    tags: ['hp-cost'],
    ...beforeSkillHit(
      actions.sequence(
        targets.ownerPet.property('currentHp').apply(ops.add(-cost)),
        contexts.skillUse.apply(ops.addPower(50)),
      ),
      ctx => ctx.parent.landedHitCount === 1 && ctx.parent.pet.currentHp > cost,
    ),
  }
}

function positiveStages(pet: Pet) {
  let total = 0
  for (const mark of pet.marks) {
    if (
      mark.isActive &&
      !mark.isSuppressed &&
      'statType' in mark &&
      'level' in mark &&
      typeof mark.level === 'number' &&
      mark.level > 0
    )
      total += mark.level
  }
  return total
}

const stageAdvantage = values.combine(
  targets.ownerPet.select(positiveStages).first(),
  targets.skillTarget.select(positiveStages).first(),
  (own, target) => own - target,
)

@effectGroup({ id: 'conditional-strikes' })
export class ConditionalStrikesEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const fear = requireMark(marks, 'mark_kongju')
    const fearChance = numberParam({ default: 70, markId: fear.id, tags: ['skill_effect_probability'] })
    return defineEffects({
      effect_skill_add_mark_target_meihuo_35_percent: chanceToMarkOnHit(
        targets.skillTarget,
        requireMark(marks, 'mark_meihuo'),
        35,
      ),
      effect_skill_confuse_target_next_round_30_percent: chanceToMarkOnHit(
        targets.skillTarget,
        requireMark(marks, 'mark_hunluan'),
        30,
        { start: 'nextRound' },
      ),
      effect_skill_spend_25_hp_for_50_power: spendHpForPower(25),
      effect_skill_spend_30_hp_for_50_power: spendHpForPower(30),
      effect_skill_add_power_50_if_self_bleeding: addSkillPower(50, ownerHasActiveMark('mark_liuxie')),
      effect_skill_add_power_50_if_target_has_more_positive_stages: addSkillPower(
        50,
        ctx => (ctx.read(stageAdvantage) ?? 0) < 0,
      ),
      effect_skill_fear_target_70_percent_if_self_has_more_positive_stages: {
        ...onSkillHit(
          targets.skillTarget.apply(ops.addMark(fear)),
          ctx => (ctx.read(stageAdvantage) ?? 0) > 0,
          conditions.chance(fearChance),
        ),
        parameters: { fearChance },
      },
      effect_skill_set_20_hits_and_sure_hit_if_first_below_quarter_hp: afterSkillCheck(
        actions.sequence(contexts.skillUse.apply(ops.setMultihit(20)), contexts.skillUse.apply(ops.setSureHit())),
        conditions.firstSkillThisTurn,
        targets.ownerPet.condition((_, pets) => pets.some(pet => pet.currentHp * 4 < pet.stat.maxHp)),
      ),
    })
  }
}
