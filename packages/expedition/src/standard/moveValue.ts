import { markSide } from './moveRequirements'
import type { DecisionContext, DecisionSkill } from '@arcadia-eternity/battle/engine'
import { scoreMove } from '@arcadia-eternity/expedition-assets/battle/standard/scoring'

type Fighter = Pick<
  DecisionContext['self']['active'],
  'currentHp' | 'maxHp' | 'level' | 'marks' | 'element' | 'elements' | 'stats'
>
type Move = Pick<
  DecisionSkill,
  | 'power'
  | 'element'
  | 'category'
  | 'rage'
  | 'target'
  | 'priority'
  | 'accuracy'
  | 'sureHit'
  | 'multihit'
  | 'effectiveness'
  | 'markRelations'
  | 'operations'
>

// Bonuses rank opportunities only. Never predict a KO from an unknown magnitude.
export function moveValue(user: Fighter, foe: Fighter, skill: Move, rage: number) {
  const present = (row: Move['markRelations'][number]) => {
    const side = markSide(row.target, skill)
    const pet = side === 'self' ? user : side === 'opponent' ? foe : undefined
    return pet?.marks.some(m => m.isActive && m.baseId === row.markId && m.stack >= (row.cost ?? 1))
  }
  let bonus = 0,
    canHeal = false
  let priority = skill.priority
  const opportunities = new Set<string>()
  for (const op of skill.operations) {
    if (op.healthMatch === false) continue
    const inputs = skill.markRelations.filter(
      row => row.effectId === op.effectId && (row.operation === 'check' || row.operation === 'consume'),
    )
    if (inputs.length && !inputs.some(present)) continue
    if (op.operation === 'heal' && op.target === 'self') canHeal = true
    if (op.healthMatch || inputs.length) {
      priority += op.priorityDelta ?? 0
      opportunities.add(op.operation)
    }
  }
  if (skill.effectiveness > 0) {
    if (
      opportunities.has('addMultihitResult') ||
      opportunities.has('amplifyPower') ||
      opportunities.has('addPower') ||
      opportunities.has('modifyDamage') ||
      opportunities.has('setSureCrit')
    )
      bonus += 24
  }
  if (opportunities.has('addRage')) bonus += Math.min(15, Math.max(0, 100 - rage + skill.rage) / 2)
  if (opportunities.has('addMark')) bonus += 16
  const result = scoreMove(user, foe, { ...skill, priority }, skill.effectiveness)
  return { ...result, canHeal, score: result.score + (result.lethal ? 0 : bonus) }
}
