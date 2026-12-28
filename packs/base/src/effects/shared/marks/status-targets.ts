import { checks, targets, type Pet } from '@arcadia-eternity/battle/authoring'

type TargetPredicate = (target: Pet) => boolean

export const canBeBurned: TargetPredicate = target => !target.elements.includes('Fire')
export const canBeFrostbitten: TargetPredicate = target => !target.elements.includes('Ice')
export const canBeSeeded: TargetPredicate = target => !target.elements.includes('Grass')
export const canBeDrowned: TargetPredicate = target => !target.elements.includes('Water')

export const opponentCanBeBurned = targets.opponentActive.where(canBeBurned).condition(checks.exists())
export const opponentCanBeFrostbitten = targets.opponentActive.where(canBeFrostbitten).condition(checks.exists())
export const opponentCanBeDrowned = targets.opponentActive.where(canBeDrowned).condition(checks.exists())
