import type { ContentIndex, DecisionSkill } from '@arcadia-eternity/battle/engine'
import { AttackTargetOpinion, markRelationTypes, skillMarkRelationKey } from '@arcadia-eternity/const'
import { officialEffectMarkRelations, officialEffectSemantics } from '@arcadia-eternity/data-pack-base/metadata'
import { operationsFor } from './semantics'

type Move = Pick<DecisionSkill, 'operations' | 'power' | 'markRelations' | 'target'>
const operations = new Map(
  Object.entries(markRelationTypes).map(([op, type]) => [type, op as keyof typeof markRelationTypes]),
)
export function describeMove(move: ReturnType<ContentIndex['getSkill']>): Move {
  const markRelations = [...(move.effect ?? []), skillMarkRelationKey(move.id)].flatMap(effectId =>
    (officialEffectMarkRelations[effectId] ?? []).map(row => ({
      ...row,
      effectId,
      operation: operations.get(row.relationType)!,
      cost: officialEffectSemantics.costs[effectId]?.[row.markId],
    })),
  )
  return {
    power: move.power,
    target: move.target ?? AttackTargetOpinion.opponent,
    operations: operationsFor(move),
    markRelations,
  }
}

type Requirement = { key: string; cost: number }
export function markSide(target: string | undefined, move: Pick<Move, 'target'>) {
  return target === 'skillTarget' || target === 'hitTarget' ? move.target : target
}

// A damaging move can stand alone. When using it to supply another move,
// follow the inputs of the effect that produces the requested mark.
export function requiredMarks(move: Move, source?: string): Requirement[][] {
  if (!source && move.power > 0) return []
  const rows = move.markRelations
  const key = (row: (typeof rows)[number]) => markSide(row.target, move) + '/' + row.markId
  const inputs = rows.filter(
    row =>
      row.operation === 'consume' ||
      (row.operation === 'remove' && rows.some(r => r.operation === 'check' && r.markId === row.markId)),
  )
  if (!inputs.length) return []
  if (source) {
    const producers = rows.filter(row => row.operation === 'add' && key(row) === source)
    if (producers.some(row => !inputs.some(input => input.effectId === row.effectId))) return []
  } else if (
    move.operations.some(
      op => op.operation === 'changeStatStage' && !rows.some(r => r.effectId === op.effectId && r.operation !== 'add'),
    )
  )
    return []
  const groups = new Map<string, Requirement[]>()
  for (const row of inputs) {
    const explicit = rows.find(
      r => r.operation === 'check' && r.markId === row.markId && (r.target === 'self' || r.target === 'opponent'),
    )
    const side = markSide(explicit?.target ?? row.target, move)
    if (side !== 'self' && side !== 'opponent') continue
    const group = groups.get(side) ?? []
    group.push({ key: side + '/' + row.markId, cost: row.cost ?? 1 })
    groups.set(side, group)
  }
  for (const [side, group] of groups) {
    for (const row of rows) {
      if (row.operation === 'check' && markSide(row.target, move) === side && !group.some(r => r.key === key(row)))
        group.push({ key: key(row), cost: 1 })
    }
  }
  return [...groups.values()]
}
export function marksReady(groups: Requirement[][], stacks: (key: string) => number) {
  return groups.every(group => group.some(({ key, cost }) => stacks(key) >= cost))
}
