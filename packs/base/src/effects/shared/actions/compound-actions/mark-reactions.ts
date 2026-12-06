import { ownerIsEvasionTarget } from '../../skills/skill-queries'
import {
  actions,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  type BaseMark,
} from '@arcadia-eternity/battle/authoring'
import { above, atLeast, below } from '../../attributes/number-conditions'
import { ownerHasMark, sourceMarkStacks } from '../../marks/mark-queries'

export function buildMarkReactions(resolved: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_mark_add_crit_on_damage: {
      triggers: [EffectTrigger.PostDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged),
      apply: actions.sequence(
        targets.ownerPet.apply(ops.addMark(resolved.get('mark_huixin')!)),
        targets.sourceMark.apply(ops.removeMark()),
      ),
    },
    effect_mark_add_guanghudun_on_turn_end_with_stack: {
      triggers: [EffectTrigger.TurnEnd],
      priority: 0,
      when: conditions.all(conditions.ownerIsActive, above(sourceMarkStacks, 1)),
      apply: actions.sequence(
        targets.ownerPet.apply(
          ops.addMark(resolved.get('mark_guanghudun')!, {
            stack: sourceMarkStacks,
          }),
        ),
        targets.sourceMark.apply(ops.removeMark()),
      ),
    },
    effect_mark_add_mark_zhongdu_if_using_physical_attack: {
      triggers: [EffectTrigger.OnDamage],
      priority: 0,
      when: conditions.all(
        conditions.selfUsesSkill,
        contexts.damageSkill.condition((_ctx, events) => events[0]?.category === 'Physical'),
      ),
      apply: actions.sequence(
        targets.ownerPet.apply(ops.addMark(resolved.get('mark_zhongdu')!)),
        targets.sourceMark.apply(ops.removeMark()),
      ),
    },
    effect_mark_add_multihit_1_on_next_multihit_skill: {
      triggers: [EffectTrigger.BeforeMultiHit],
      priority: 0,
      when: conditions.all(
        conditions.selfUsesSkill,
        above(contexts.skillUse.select(event => event.multihitResult).first(), 1),
      ),
      apply: actions.sequence(
        contexts.skillUse.apply(ops.addMultihitResult(1)),
        targets.sourceMark.apply(ops.removeMark()),
      ),
    },
    effect_mark_double_rage_cost_double_damage_non_climax: {
      triggers: [EffectTrigger.OnMarkCreated],
      priority: 0,
      when: () => true,
      apply: actions.sequence(
        targets.selfSkills
          .where(skill => (skill.category as string) !== 'Climax')
          .where(skill => (skill.category as string) !== 'Status')
          .apply(ops.addSkillAttributeModifier('rage', 'percent', 100, { lifetime: 'sourceMarkOrTargetSkill' })),
        targets.selfSkills
          .where(skill => (skill.category as string) !== 'Climax')
          .where(skill => (skill.category as string) !== 'Status')
          .apply(ops.addSkillAttributeModifier('power', 'percent', 100, { lifetime: 'sourceMarkOrTargetSkill' })),
      ),
    },
    effect_mark_fear_consume_stacks_at_3: {
      triggers: [EffectTrigger.OnStack],
      priority: 0,
      when: conditions.all(
        atLeast(contexts.stack.select(event => event.stacksAfter).first(), 3),
        below(contexts.stack.select(event => event.stacksBefore).first(), 3),
      ),
      apply: actions.sequence(
        targets.ownerPet.apply(ops.addMark(resolved.get('mark_kongju')!)),
        targets.sourceMark.apply(ops.consumeStacks(sourceMarkStacks)),
      ),
    },
    effect_mark_hunluan_consume_stacks_at_2: {
      triggers: [EffectTrigger.OnStack],
      priority: 0,
      when: conditions.all(
        atLeast(contexts.stack.select(event => event.stacksAfter).first(), 2),
        below(contexts.stack.select(event => event.stacksBefore).first(), 2),
      ),
      apply: actions.sequence(
        targets.ownerPet.apply(ops.addMark(resolved.get('mark_hunluan')!)),
        targets.sourceMark.apply(ops.consumeStacks(sourceMarkStacks)),
      ),
    },
    effect_mark_shandianluoyin_paralyze: {
      triggers: [EffectTrigger.OnHit],
      priority: 0,
      when: conditions.all(
        conditions.ownerIsSkillTarget,
        contexts.skillUse.condition((_ctx, events) => events[0]?.skill.baseId === 'skill_shandianluoyin'),
      ),
      apply: actions.sequence(
        targets.ownerPet.apply(ops.addMark(resolved.get('mark_mabi')!)),
        targets.sourceMark.apply(ops.removeMark()),
      ),
    },
    effect_mark_xukongtizhi_consume_on_evasion: {
      triggers: [EffectTrigger.OnMiss],
      priority: 0,
      when: conditions.all(ownerIsEvasionTarget, ownerHasMark('mark_xukongtizhi')),
      apply: actions.sequence(
        targets.ownerPet.apply(ops.addMark(resolved.get('mark_xukongganying')!)),
        targets.sourceMark.apply(ops.removeMark()),
      ),
    },
  })
}
