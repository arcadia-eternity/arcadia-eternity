import {
  BaseMark,
  checks,
  conditions,
  contexts,
  EffectTrigger,
  targets,
  type Condition,
  type MarkIds,
} from '@arcadia-eternity/battle/authoring'

export function requireMark(marks: ReadonlyMap<string, BaseMark>, id: string): BaseMark {
  const mark = marks.get(id)
  if (!(mark instanceof BaseMark) || mark.id !== id)
    throw new Error(`Missing or mismatched native mark dependency: ${id}`)
  return mark
}

export function ownerMarksById(id: MarkIds) {
  return targets.ownerMarks.byMarkId(id)
}

export const skillTargetMarks = targets.skillTargetMarks

export function targetMarksById(id: MarkIds) {
  return skillTargetMarks.byMarkId(id)
}

export function fieldHasMark(id: MarkIds) {
  return targets.fieldMarks.byMarkId(id).condition(checks.exists())
}

export function applyingMark(ids: MarkIds) {
  const accepted = new Set(typeof ids === 'string' ? [ids] : ids)
  return contexts.addMark.condition((_, events) => events.some(event => accepted.has(event.baseMark.id)))
}

export const sourceMarkStacks = targets.sourceMark.select(mark => mark.stack).first()

// These presence checks include inactive instances still in the pet’s mark list.
export function ownerHasMark(id: MarkIds) {
  return ownerMarksById(id).condition(checks.exists())
}

export function activeOwnerMarks(id: MarkIds) {
  return ownerMarksById(id).where(mark => mark.isActive)
}

export function ownerHasActiveMark(id: MarkIds) {
  return activeOwnerMarks(id).condition(checks.exists())
}

export function targetHasMark(id: MarkIds) {
  return targetMarksById(id).condition(checks.exists())
}

export const opponentActiveMarks = targets.opponentMarks

export function opponentHasMark(id: MarkIds) {
  return opponentActiveMarks.byMarkId(id).condition(checks.exists())
}

export function activeOpponentMarks(id: MarkIds) {
  return opponentActiveMarks.byMarkId(id).where(mark => mark.isActive)
}

export const ruleConsumedSourceMark: Condition<EffectTrigger.OnConsumeStack> = ctx =>
  ctx.parent.reason === 'rule' && ctx.parent.mark === ctx.read(targets.sourceMark.first())

export const sourceMarkOnLastTurn = targets.sourceMark.condition((_, marks) => marks.some(mark => mark.duration === 1))

export const sourceMarkOnNextRound = conditions.all(conditions.markInCountingRound, sourceMarkOnLastTurn)
