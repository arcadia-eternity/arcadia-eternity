import {
  checks,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  type Condition,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { markOnHit } from '../../shared/marks/apply-mark'
import { activeOwnerMarks, requireMark } from '../../shared/marks/mark-queries'
import { afterSkillCheck, onSkillHit } from '../../shared/skills/skill-events'
import { nonStatusSkillUse, skillCategory } from '../../shared/skills/skill-queries'
import { chanceToChangeStage } from '../../shared/stat-stages/chance-on-hit'

const armed = activeOwnerMarks('mark_salunjunhuo')
  .where(mark => !mark.isSuppressed)
  .condition(checks.exists())

function waiveCost(category: Condition, tag: string) {
  const chance = numberParam({ default: 15, tags: [tag] })
  return {
    triggers: [EffectTrigger.BeforeUseSkillCheck] as const,
    parameters: { chance },
    when: conditions.all(
      conditions.selfUsesSkill,
      category,
      armed,
      contexts.skillUse.condition((_, uses) => uses.some(use => use.rage > 0)),
      conditions.chance(chance),
    ),
    apply: contexts.skillUse.property('rage').apply(ops.assign(0)),
  }
}

@effectGroup({ id: 'salun-ammunition' })
export class SalunAmmunition {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const healChance = numberParam({ default: 30, tags: ['skill_effect_probability'] })
    return defineEffects({
      effect_skill_add_mark_self_salunjunhuo: markOnHit(targets.ownerPet, requireMark(marks, 'mark_salunjunhuo')),
      effect_ability_waive_status_cost_15_percent_if_salunjunhuo: waiveCost(
        skillCategory('Status'),
        'ability_effect_probability',
      ),
      effect_emblem_waive_attack_cost_15_percent_if_salunjunhuo: waiveCost(
        nonStatusSkillUse,
        'emblem_effect_probability',
      ),
      effect_skill_reduce_opponent_spe_1_stage_60_percent_if_salunjunhuo: chanceToChangeStage(
        targets.skillTarget,
        'spe',
        -1,
        numberParam({ default: 60, tags: ['skill_effect_probability'] }),
        conditions.all(conditions.selfUsesSkill, armed),
      ),
      effect_skill_add_crit_rate_60_if_salunjunhuo: afterSkillCheck(
        contexts.skillUse.apply(ops.addCritRate(60)),
        armed,
      ),
      effect_skill_heal_50_30_percent_if_salunjunhuo: {
        ...onSkillHit(targets.ownerPet.apply(ops.heal(50)), armed, conditions.chance(healChance)),
        parameters: { chance: healChance },
      },
    })
  }
}
