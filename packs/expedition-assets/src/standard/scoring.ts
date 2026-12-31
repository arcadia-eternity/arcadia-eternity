import { hasElement } from '@arcadia-eternity/const'
import { Category, type Element } from '@arcadia-eternity/const'

interface Combatant {
  level: number
  element: Element
  stats?: { atk: number; spa: number }
}
interface Defender {
  level: number
  currentHp: number
  isUnknown?: boolean
  marks: readonly { isActive: boolean; baseId: string; stack: number }[]
}
interface ScoredMove {
  category: Category
  element: Element
  target: import('@arcadia-eternity/const').AttackTargetOpinion
  power: number
  priority: number
  rage: number
  accuracy: number
  sureHit: boolean
  multihit: number | readonly number[]
}

// SPT rolls against this urgency. Trial and finale bosses weigh it against
// their attacks without rolling again when the same decision window is read.
export function counterUrgency(levels: number, foeHpRatio: number, foeRage: number, followingUp = false) {
  if (levels < 2 || foeHpRatio <= 0.25) return 0
  return Math.min(4, levels - 1 + Number(foeRage >= 80) - Number(followingUp))
}

// Opponent stats are private. Estimate neutral defense from level and visible stages.
export function scoreMove(
  user: Combatant,
  foe: Defender,
  skill: ScoredMove,
  effectiveness: number,
  modifiers: { power?: number; flat?: number; multiplier?: number; floor?: number; hits?: number } = {},
) {
  const physical =
    skill.category === Category.Physical ||
    (skill.category === Category.Climax && (user.stats?.atk ?? 0) > (user.stats?.spa ?? 0))
  const offense = user.stats?.[physical ? 'atk' : 'spa'] ?? user.level * 2 + 5
  const stat = physical ? 'def' : 'spd'
  const stage = foe.marks.find(m => m.isActive && m.baseId.startsWith('stat_stage_' + stat + '_'))
  const factor = 1 + Math.min(6, Math.abs(stage?.stack ?? 0)) / 2
  const defense = (foe.level * 2 + 5) * (stage?.baseId.endsWith('_down') ? 1 / factor : factor)
  const damage =
    (((0.4 * foe.level + 2) * (skill.power + (modifiers.power ?? 0)) * offense) / defense / 50 + 2) *
    effectiveness *
    (hasElement(user, skill.element) ? 1.5 : 1)
  const multihit = modifiers.hits ?? skill.multihit
  const hits = typeof multihit === 'number' ? multihit : (multihit[0] + multihit[1]) / 2
  const minimumHits = typeof multihit === 'number' ? multihit : multihit[0]
  const accuracy = skill.sureHit ? 1 : Math.min(1, skill.accuracy / 100)
  const attack = skill.power > 0 && skill.target !== 'self'
  const roll = (factor: number) =>
    Math.max(modifiers.floor ?? 0, damage * factor * (modifiers.multiplier ?? 1) + (modifiers.flat ?? 0))
  const expected = roll(0.925) * hits * accuracy
  const lethal = !foe.isUnknown && roll(0.85) * minimumHits >= foe.currentHp && accuracy >= 0.75
  let score = attack ? 10 + 100 * Math.min(1, expected / Math.max(1, foe.currentHp)) : 3
  if (attack && lethal) score += 300 + skill.priority * 12 - skill.rage * 0.35
  return { score, attack, lethal, expected }
}

// The cursor uses a one-based slot so zero represents a fresh encounter.
export function nextFinisher(
  moves: readonly string[],
  last: number,
  legal: readonly { baseId: string; category: Category }[],
) {
  const ready = new Set(legal.filter(skill => skill.category === Category.Climax).map(skill => skill.baseId))
  for (let offset = 0; offset < moves.length; offset++) {
    const id = moves[(last + offset) % moves.length]
    if (ready.has(id)) return id
  }
}
