import { Category, ELEMENT_CHART, matchupMultiplier, RAGE_PER_TURN } from '@arcadia-eternity/const'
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

// Plan on a landed hit. Re-evaluate next turn after misses, incoming damage and conditional refunds.
export function planRage(
  user: Fighter & Pick<DecisionContext['self']['active'], 'skills'>,
  foe: Fighter,
  rage: number,
  maxRage: number,
  available: readonly DecisionSkill[],
) {
  const goals = (user.skills ?? []).filter(
    s => !s.isUnknown && s.rage > rage && s.rage <= maxRage && s.power > 0 && s.target !== 'self',
  )
  if (!goals.length || user.currentHp <= user.maxHp * 0.25) return
  const best = Math.max(
    0,
    ...available.map(s => {
      const hit = scoreMove(user, foe, s, s.effectiveness)
      return hit.attack ? hit.expected : 0
    }),
  )
  if (!best) return
  const upgrades = goals.filter(
    s => scoreMove(user, foe, s, matchupMultiplier(ELEMENT_CHART, s.element, foe)).expected > best * 1.1,
  )
  if (!upgrades.length) return
  const gap = Math.min(...upgrades.map(s => s.rage)) - rage
  return (skill: DecisionSkill, expected: number) => {
    if (skill.category === Category.Status || expected < best * 0.5) return 0
    // The skill phase refunds 15 once per successful cast, even on multi-hit attacks.
    const gain = (user.stats?.ragePerTurn ?? RAGE_PER_TURN) + 15 - skill.rage
    if (gain <= 0) return 0
    const turns = Math.ceil(gap / gain)
    if (turns > 4 || best * turns >= foe.currentHp) return 0
    return (40 * Math.min(1, expected / best)) / turns
  }
}
