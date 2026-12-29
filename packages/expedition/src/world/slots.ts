import { Category, defaultEditorSkillSlots as limits } from '@arcadia-eternity/const'
import type { ContentIndex } from '@arcadia-eternity/battle/engine'
import type { ExpeditionContent } from '../content'
import { replaceFusionMove } from '../run/fusion'
import { meetsMoveLevel, type Member } from '../run/member'
import type { Run } from '../run/state'
import { attack } from '../standard/skillEffects'
import { standardPartnerGems } from '../standard/partnerGems'

const needsAttack = new Set(standardPartnerGems.filter(g => g.mustKeepAttack).map(g => g.id))

export function slots(index: ContentIndex, skills: readonly string[]) {
  const climax = skills.filter(s => index.getSkill(s).category === Category.Climax).length
  const normal = skills.length - climax
  return { normal, climax, normalMax: limits.normalMax, climaxMax: limits.climaxMax }
}
export function fits(index: ContentIndex, skills: readonly string[]) {
  const { normal, climax } = slots(index, skills)
  return normal <= limits.normalMax && climax <= limits.climaxMax && new Set(skills).size === skills.length
}
export function selectLoadout(index: ContentIndex, pool: readonly string[], start: readonly string[] = []) {
  const skills = [...start]
  for (const id of pool) if (fits(index, [...skills, id])) skills.push(id)
  return skills
}

// A replacement retires the original move. Deliberately emptying a slot parks
// its move instead, so the player can undo it without spending a mushroom.
export function adjustMoves(index: ContentIndex, m: Member, old?: string, move?: string) {
  if (move && !meetsMoveLevel(index, m.level, move)) return
  if ((!old && !move) || (old && !m.skills.includes(old)) || (move && m.skills.includes(move))) return
  const skills = m.skills.filter(k => k !== old)
  if (move) skills.push(move)
  if (!skills.length || !fits(index, skills)) return
  if (Object.keys(m.partnerGems ?? {}).some(id => needsAttack.has(id)) && !skills.some(k => attack(index.getSkill(k))))
    return
  const forgotten = (m.forgotten ?? []).filter(k => k !== move)
  const unequipped = (m.unequipped ?? []).filter(k => k !== move)
  if (old) (move ? forgotten : unequipped).push(old)
  return { ...m, skills, forgotten, unequipped }
}

export function equipMemberMove(content: ExpeditionContent, run: Run, member: Member, move: string, old?: string) {
  const next = adjustMoves(content.index, member, old, move)
  if (!next) return
  if (run.recall?.transfer) next.taught = [...(member.taught ?? []), move]
  const updated = { ...run, team: run.team.map(m => (m.id === member.id ? next : m)) }
  if (old && run.fusion) updated.fusion = replaceFusionMove(content, run, member.id, old, move)
  return updated
}
