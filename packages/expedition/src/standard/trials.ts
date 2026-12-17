import { Category } from '@arcadia-eternity/const'
import { standardTrials, type SkillTrial } from '../profile/trials'
import { initialFamilies } from './departure'

export const trialRules = new Map<string, SkillTrial>([
  ...standardTrials,
  [
    'skill_dixiulazhinu',
    {
      hint: '三主宠同场出战首领战，由该伙伴用必杀击败最后一名对手',
      exclusive: true,
      accepts(member, encounter, { content, run, facts }) {
        if (!['leader', 'champion', 'final'].includes(encounter.kind)) return false
        const move = facts.find(row => row.member === member.id)?.finisher
        if (!move || content.index.getSkill(move).category !== Category.Climax) return false
        const families = new Set(
          run.team.filter(m => facts.some(row => row.member === m.id)).map(m => content.forSpecies(m.species)?.id),
        )
        return initialFamilies.every(id => families.has(id))
      },
    },
  ],
  [
    'skill_yazhi',
    {
      hint: '用反射水盾反弹击败对手，也可通过捕捉或孵化获得',
      accepts(member, _, { facts }) {
        const row = facts.find(r => r.member === member.id)
        return (
          !!row?.moves.includes('skill_fansheshuidun') &&
          !!row.effects?.includes('effect_mark_reflect_quarter_hp_loss_capped_at_145')
        )
      },
    },
  ],
])
