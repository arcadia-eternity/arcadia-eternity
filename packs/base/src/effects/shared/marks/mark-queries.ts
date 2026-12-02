import {
  BaseMark,
  checks,
  conditions,
  contexts,
  EffectTrigger,
  targets,
  type Condition,
} from '@arcadia-eternity/battle/authoring'

export function requireMark(marks: ReadonlyMap<string, BaseMark>, id: string): BaseMark {
  const mark = marks.get(id)
  if (!(mark instanceof BaseMark) || mark.id !== id)
    throw new Error(`Missing or mismatched native mark dependency: ${id}`)
  return mark
}

export function ownerMarksById(id: string) {
  return targets.ownerMarks.where(mark => mark.baseId === id)
}

/** Uses the skill target when one exists, including when it differs from the opposing active pet. */
export function targetMarksById(id: string) {
  return targets.opponentMarks.where(mark => mark.baseId === id)
}

export function fieldHasMark(id: string) {
  return contexts.battle
    .flatMap(battle => battle.marks)
    .where(mark => mark.baseId === id)
    .condition(checks.exists())
}

export function applyingMark(id: string) {
  return contexts.addMark.condition((_, events) => events[0]?.baseMark.id === id)
}

export const sourceMarkStacks = targets.sourceMark.select(mark => mark.stack).first()

// These presence checks include inactive instances still in the pet’s mark list.
export function ownerHasMark(id: string) {
  return ownerMarksById(id).condition(checks.exists())
}

export function activeOwnerMarks(id: string) {
  return targets.ownerMarks.where(mark => mark.baseId === id && mark.isActive)
}

export function ownerHasActiveMark(id: string) {
  return activeOwnerMarks(id).condition(checks.exists())
}

export function targetHasMark(id: string) {
  return targetMarksById(id).condition(checks.exists())
}

export const opponentActiveMarks = targets.opponentActive.flatMap(pet => pet.marks)

export function opponentHasMark(id: string) {
  return opponentActiveMarks.where(mark => mark.baseId === id).condition(checks.exists())
}

export function activeOpponentMarks(id: string) {
  return opponentActiveMarks.where(mark => mark.baseId === id && mark.isActive)
}

export const ruleConsumedSourceMark: Condition<EffectTrigger.OnConsumeStack> = ctx =>
  ctx.parent.reason === 'rule' && ctx.parent.mark === ctx.read(targets.sourceMark.first())

export const sourceMarkOnLastTurn = targets.sourceMark.condition((_, marks) => marks.some(mark => mark.duration === 1))

export const sourceMarkOnNextRound = conditions.all(conditions.markInCountingRound, sourceMarkOnLastTurn)
