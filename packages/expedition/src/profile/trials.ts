import type { ExpeditionContent } from '../content'
import type { Encounter, Member, Run } from '../run/state'
import type { BattleEvidence } from '../run/evidence'
import type { Profile } from './profile'

// Evaluate against the participant's pre-growth form. A transformation or evolution
// on the reward screen cannot take credit for another form's challenge.
export interface SkillTrial {
  hint: string
  exclusive?: boolean
  accepts: (
    member: Member,
    opponent: Encounter,
    context: { content: ExpeditionContent; run: Run; facts: BattleEvidence },
  ) => boolean
}
const challenge: SkillTrial = {
  hint: '以该形态在场赢得邀战',
  accepts: (_, encounter) => !!encounter.invitation,
}
export const standardTrials = new Map<string, SkillTrial>([
  ['skill_lingdangshouhu', { hint: '体力过半时在场赢得首领战', accepts: (m, e) => e.kind === 'leader' && m.hp > 0.5 }],
  ['skill_yitedaluandou', { hint: '以战伊特在场通过终章守关战', accepts: (_, e) => e.kind === 'champion' }],
])
export function trialDefinition(content: ExpeditionContent, skill: string) {
  return content.trial(skill) ?? challenge
}
export function trialSkills(content: ExpeditionContent, f: ReturnType<ExpeditionContent['family']>) {
  return [...f.common.filter(id => content.trial(id)), ...f.rare.filter(id => content.trial(id)), ...f.trial]
}
export function skillTrials(content: ExpeditionContent, profile: Profile, m: Member) {
  const family = content.forSpecies(m.species)
  if (!family) return []
  const record = profile.collection[family.id]
  const learned = content.index.getSpecies(m.species).learnable_skills
  return trialSkills(content, family).flatMap(skill => {
    if (!record || record.hidden.includes(skill) || !learned.some(s => s.hidden && s.skill_id === skill)) return []
    return [{ family: family.id, skill, ...trialDefinition(content, skill) }]
  })
}
export function achieveTrial(
  content: ExpeditionContent,
  p: Profile,
  r: Run,
  active: string,
  e: Encounter,
  facts: BattleEvidence = [],
) {
  const m = r.team.find(m => m.id === active && m.hp > 0)
  if (!m) return
  const trial = skillTrials(content, p, m).find(t => t.accepts(m, e, { content, run: r, facts }))
  if (!trial) return
  const { family, skill } = trial
  const entry = p.collection[family]
  const profile = { ...p, collection: { ...p.collection, [family]: { ...entry, hidden: [...entry.hidden, skill] } } }
  return { profile, unlock: { family, skill, wins: r.wins } }
}
