import { EffectTrigger, targets, type Operator, type SkillInstance } from '@arcadia-eternity/battle/authoring'

export function modifySkills(
  match: string | readonly string[] | ((skill: SkillInstance) => boolean),
  modifier: Operator<SkillInstance>,
) {
  const filter = typeof match === 'string' ? [match] : match
  const matches = typeof filter === 'function' ? filter : (skill: SkillInstance) => filter.includes(skill.baseId)
  return {
    triggers: [EffectTrigger.OnBattleStart] as const,
    apply: targets.selfSkills.where(matches).apply(modifier),
  }
}
