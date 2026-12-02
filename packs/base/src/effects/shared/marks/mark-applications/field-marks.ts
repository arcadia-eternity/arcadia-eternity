import { contexts, defineEffects, ops, type BaseMark } from '@arcadia-eternity/battle/authoring'
import { onSkillHit } from '../../skills/skill-events'

export function buildFieldMarks(resolved: ReadonlyMap<string, BaseMark>) {
  return defineEffects({
    effect_skill_set_field_chongqun: onSkillHit(
      contexts.battle.apply(ops.addMark(resolved.get('mark_global_chongqun')!)),
    ),
    effect_skill_set_field_guzhanchang: onSkillHit(
      contexts.battle.apply(ops.addMark(resolved.get('mark_global_guzhanchang')!)),
    ),
    effect_skill_set_field_leibaotian: onSkillHit(
      contexts.battle.apply(ops.addMark(resolved.get('mark_global_leibaotian')!)),
    ),
    effect_skill_set_field_qingtian: onSkillHit(
      contexts.battle.apply(ops.addMark(resolved.get('mark_global_qingtian')!)),
    ),
    effect_skill_set_field_yanre: onSkillHit(contexts.battle.apply(ops.addMark(resolved.get('mark_global_yanre')!))),
    effect_skill_set_field_yemu: onSkillHit(contexts.battle.apply(ops.addMark(resolved.get('mark_global_yemu')!))),
    effect_skill_set_field_yutian: onSkillHit(contexts.battle.apply(ops.addMark(resolved.get('mark_global_yutian')!))),
  })
}
