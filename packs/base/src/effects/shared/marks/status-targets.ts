import { checks, targets, type Pet } from '@arcadia-eternity/battle/authoring'

type TargetPredicate = (target: Pet) => boolean

export const canBeBurned: TargetPredicate = target => target.element !== 'Fire'
export const canBeFrostbitten: TargetPredicate = target => target.element !== 'Ice'
export const canBeSeeded: TargetPredicate = target => target.element !== 'Grass'
export const canBeDrowned: TargetPredicate = target => target.element !== 'Water'

export const opponentCanBeBurned = targets.opponentActive.where(canBeBurned).condition(checks.exists())
export const opponentCanBeFrostbitten = targets.opponentActive.where(canBeFrostbitten).condition(checks.exists())
export const opponentCanBeDrowned = targets.opponentActive.where(canBeDrowned).condition(checks.exists())
