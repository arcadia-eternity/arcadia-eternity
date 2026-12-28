import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { above } from '../attributes/number-conditions'
import { opponentHasMark, ownerHasMark, ownerMarksById, targetMarksById } from '../marks/mark-queries'
import { repeatBonus, repeatedUse } from './consecutive-uses'
import { afterSkillCheck } from './skill-events'
import { afterOpponentSkill } from './skill-queries'
// Reviewed native behavior; edit this TypeScript source directly.
import {
  actions,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { legacyMultihit } from './legacy-multihit'
@effectGroup({ id: 'multihit.generated' })
export class MultihitGeneratedEffects {
  static build() {
    return defineEffects({
      effect_ability_add_multihit_1_on_multihit_skill: {
        triggers: [EffectTrigger.BeforeMultiHit],
        priority: 0,
        when: conditions.all(
          conditions.selfUsesSkill,
          above(contexts.skillUse.select(event => event.multihitResult).first(), 1),
        ),
        apply: actions.sequence(contexts.skillUse.apply(ops.addMultihitResult(1))),
      },
      effect_mark_shuangpozhan_add_2_hits: {
        triggers: [EffectTrigger.BeforeMultiHit],
        priority: 0,
        consumesStacks: 1,
        when: conditions.all(
          conditions.ownerIsHitTarget,
          contexts.skillUse.condition((_ctx, events) => events[0]?.skill.baseId === 'skill_shuangpozhan'),
        ),
        apply: actions.sequence(contexts.skillUse.apply(ops.addMultihitResult(2))),
      },
      effect_mark_shuangrenzhan_add_2_hits: {
        triggers: [EffectTrigger.BeforeMultiHit],
        priority: 0,
        consumesStacks: 1,
        when: conditions.all(
          conditions.ownerIsHitTarget,
          contexts.skillUse.condition((_ctx, events) => events[0]?.skill.baseId === 'skill_shuangrenzhan'),
        ),
        apply: actions.sequence(contexts.skillUse.apply(ops.addMultihitResult(2))),
      },
      effect_skill_set_hits_to_living_opponents: afterSkillCheck(
        contexts.skillUse.apply(
          legacyMultihit.setMultihit(
            targets.opponentPlayer.select(player => player.team.filter(pet => pet.isAlive).length).first(),
          ),
        ),
      ),
      effect_skill_add_hit_result_ruodian: {
        triggers: [EffectTrigger.BeforeMultiHit],
        when: conditions.selfUsesSkill,
        apply: contexts.skillUse.apply(
          legacyMultihit.addMultihitResult(
            targetMarksById('mark_ruodianjihao')
              .select(mark => mark.stack)
              .all(),
          ),
        ),
      },
      effect_skill_add_multihit_opponent_has_mark_kuihuazhongzi: {
        triggers: [EffectTrigger.BeforeMultiHit],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, opponentHasMark('mark_kuihuazhongzi')),
        apply: actions.sequence(contexts.skillUse.apply(ops.addMultihitResult(1))),
      },
      effect_skill_add_multihit_per_usetime: {
        triggers: [EffectTrigger.BeforeMultiHit],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill),
        apply: contexts.skillUse.apply(legacyMultihit.addMultihitResult(repeatBonus(1, 3))),
      },
      effect_skill_multi_hit_5_times_if_has_shuiliangchongzu: afterSkillCheck(
        actions.sequence(contexts.skillUse.apply(ops.setMultihit(5))),
        ownerHasMark('mark_shuiliangchongzu'),
      ),
      effect_skill_multihit_3_if_has_zhaocai: afterSkillCheck(
        actions.sequence(contexts.skillUse.apply(ops.setMultihit(3))),
        ownerHasMark('mark_zhaocai'),
      ),
      effect_skill_multihit_3_times_if_opponent_has_tongjiling: afterSkillCheck(
        actions.sequence(contexts.skillUse.apply(ops.setMultihit(3))),
        opponentHasMark('mark_tongjiling'),
      ),
      effect_skill_multihit_30_percent_4_times: (() => {
        const parameters = {
          condition_1_percent: numberParam({ default: 30, tags: ['skill_effect_probability'], legacyAliases: [] }),
        }
        return {
          triggers: [EffectTrigger.AfterUseSkillCheck] as const,
          priority: 0,
          parameters,
          when: conditions.all(conditions.selfUsesSkill, conditions.chance(parameters.condition_1_percent)),
          apply: actions.sequence(contexts.skillUse.apply(ops.setMultihit(4))),
        }
      })(),
      effect_skill_multihit_35_percent_4_times: (() => {
        const parameters = {
          condition_1_percent: numberParam({ default: 35, tags: ['skill_effect_probability'], legacyAliases: [] }),
        }
        return {
          triggers: [EffectTrigger.AfterUseSkillCheck] as const,
          priority: 0,
          parameters,
          when: conditions.all(conditions.selfUsesSkill, conditions.chance(parameters.condition_1_percent)),
          apply: actions.sequence(contexts.skillUse.apply(ops.setMultihit(4))),
        }
      })(),
      effect_skill_multihit_4_if_first: afterSkillCheck(
        actions.sequence(contexts.skillUse.apply(ops.setMultihit(4))),
        conditions.firstSkillThisTurn,
      ),
      effect_skill_multihit_4_if_last: afterSkillCheck(
        actions.sequence(contexts.skillUse.apply(ops.setMultihit(4))),
        afterOpponentSkill,
      ),
      effect_skill_multihit_40_percent_3_times: (() => {
        const parameters = {
          condition_1_percent: numberParam({ default: 40, tags: ['skill_effect_probability'], legacyAliases: [] }),
        }
        return {
          triggers: [EffectTrigger.AfterUseSkillCheck] as const,
          priority: 0,
          parameters,
          when: conditions.all(conditions.selfUsesSkill, conditions.chance(parameters.condition_1_percent)),
          apply: actions.sequence(contexts.skillUse.apply(ops.setMultihit(3))),
        }
      })(),
      effect_skill_multihit_50_percent_2_times: (() => {
        const parameters = {
          condition_1_percent: numberParam({ default: 50, tags: ['skill_effect_probability'], legacyAliases: [] }),
        }
        return {
          triggers: [EffectTrigger.AfterUseSkillCheck] as const,
          priority: 0,
          parameters,
          when: conditions.all(conditions.selfUsesSkill, conditions.chance(parameters.condition_1_percent)),
          apply: actions.sequence(contexts.skillUse.apply(ops.setMultihit(2))),
        }
      })(),
      effect_skill_multihit_by_shahezhili_turns: afterSkillCheck(
        actions.sequence(
          contexts.skillUse.apply(
            legacyMultihit.setMultihit(
              ownerMarksById('mark_shahezhili')
                .select(mark => mark.duration)
                .first(),
            ),
          ),
        ),
        ownerHasMark('mark_shahezhili'),
      ),
      effect_skill_reduce_multihit_on_consecutive_hits_1_max_2: {
        triggers: [EffectTrigger.BeforeMultiHit],
        priority: 0,
        tags: ['xingzhili'],
        when: conditions.all(conditions.selfUsesSkill, repeatedUse),
        apply: contexts.skillUse.apply(legacyMultihit.addMultihitResult(repeatBonus(-1, 2))),
      },
    })
  }
}

export const generatedMultihit = MultihitGeneratedEffects.build()
