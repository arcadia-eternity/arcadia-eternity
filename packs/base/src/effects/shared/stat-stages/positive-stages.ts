import { ops, stageDelta, targets, type Action, type MarkInstance } from '@arcadia-eternity/battle/authoring'

const stats = ['atk', 'def', 'spa', 'spd', 'spe'] as const

export function stageLevel(mark: MarkInstance) {
  return mark.isActive && 'statType' in mark && 'level' in mark && typeof mark.level === 'number' ? mark.level : 0
}

export function stageOf(stat: (typeof stats)[number]) {
  return (marks: readonly MarkInstance[]) =>
    marks.reduce((level, mark) => level + ('statType' in mark && mark.statType === stat ? stageLevel(mark) : 0), 0)
}

export function copyBoosts(limit = 6): Action {
  return ctx => {
    const opponent = ctx.read(targets.opponentMarks.all())
    for (const stat of stats) {
      const level = stageOf(stat)(opponent)
      if (level > 0) targets.ownerPet.apply(ops.changeStatStage(stat, stageDelta(Math.min(limit, level))))(ctx)
    }
  }
}
