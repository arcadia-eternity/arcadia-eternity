import { Category, defaultEditorSkillSlots as limits } from '@arcadia-eternity/const'
import type { ContentIndex } from '@arcadia-eternity/battle/engine'
import type { Member } from '../run/member'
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
  if ((old && !m.skills.includes(old)) || (move && m.skills.includes(move))) return
  const skills = old
    ? move
      ? m.skills.map(k => (k === old ? move : k))
      : m.skills.filter(k => k !== old)
    : move
      ? [...m.skills, move]
      : []
  if (!skills.length || !fits(index, skills)) return
  if (Object.keys(m.partnerGems ?? {}).some(id => needsAttack.has(id)) && !skills.some(k => attack(index.getSkill(k))))
    return
  const forgotten = (m.forgotten ?? []).filter(k => k !== move)
  const unequipped = (m.unequipped ?? []).filter(k => k !== move)
  if (old) (move ? forgotten : unequipped).push(old)
  return { ...m, skills, forgotten, unequipped, ...(!move ? { autoLearn: false as const } : {}) }
}
