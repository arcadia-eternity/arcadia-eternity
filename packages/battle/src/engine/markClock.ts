import type { MarkConfig } from '@arcadia-eternity/const'
import type { Battle } from './battle'
import type { MarkInstance } from './mark'
import type { MarkOwner } from './markOwner'
import type { DeferredDamage } from './phase/skill'
import { Pet } from './pet'
import { MarkDurationClockSchema } from './content/schema/mark'
import { requireBattleInteger } from './numericDomain'

export type ActionClockBinding = Readonly<{
  kind: 'petAction' | 'playerAction'
  actorId: string
}>

export function bindMarkClock(
  clock: MarkConfig['durationClock'],
  battle: Battle,
  owner: MarkOwner,
  source?: Pet,
): ActionClockBinding | undefined {
  if (clock === undefined) return undefined
  const config = MarkDurationClockSchema.parse(clock)
  if (config.kind === 'globalRound') return undefined
  const { kind, bind } = config
  if (kind === 'playerAction' && bind === 'owner' && (owner === battle.playerA || owner === battle.playerB))
    return Object.freeze({ kind, actorId: owner.id })
  const pet = bind === 'owner' ? owner : source
  if (
    !(pet instanceof Pet) ||
    !pet.owner ||
    (pet.owner !== battle.playerA && pet.owner !== battle.playerB) ||
    !pet.owner.team.includes(pet)
  )
    throw new Error(`Cannot bind mark duration clock ${kind} to ${bind} without a pet in this battle`)
  return Object.freeze({ kind, actorId: usesPetWindow(config) ? pet.id : pet.owner.id })
}

export function usesPetWindow(clock: MarkConfig['durationClock']): boolean {
  return clock?.kind === 'petAction' && clock.bind === 'owner'
}

export function sameMarkClock(a?: ActionClockBinding, b?: ActionClockBinding): boolean {
  return a?.kind === b?.kind && a?.actorId === b?.actorId
}

export function startsNextRound(clock: MarkConfig['durationClock']): boolean {
  return clock?.kind === 'globalRound' && clock.start === 'nextRound'
}

export function usesLegacyRoundDuration(mark: MarkInstance): boolean {
  return !mark.actionClock && !startsNextRound(mark.config.durationClock)
}

export function durationForClock(mark: MarkInstance): number {
  return usesLegacyRoundDuration(mark) ? mark.duration : mark.baseDuration
}

export function assertDeferredMarkClock(
  battle: Battle,
  pending: DeferredDamage,
  clock: MarkConfig['durationClock'],
  binding?: ActionClockBinding,
): void {
  if (pending.timing === 'turn-end-mark-expiry') {
    if (!binding && (!clock || (clock.kind === 'globalRound' && !startsNextRound(clock)))) return
    throw new Error('Deferred skill damage requires a clock matching its timing')
  }

  const caster = battle.petMap.get(pending.origin.petId)
  if (clock && clock.kind !== 'globalRound' && clock.bind === 'source' && binding?.kind === clock.kind && caster) {
    if (binding.actorId === caster.owner?.id) return
  }
  throw new Error('Deferred action clock must bind to the caster’s side')
}

// Application or refresh excludes the mark from every scheduled window already open.
export interface MarkActionBoundary {
  readonly pet: Pet
  /** Only the first live action per side advances player and source-side clocks. */
  readonly playerId?: string
  readonly excluded: WeakSet<MarkInstance>
}

const openActions = new WeakMap<Battle, MarkActionBoundary[]>()
export const expiringMarks = new WeakSet<MarkInstance>()
export const removingMarks = new WeakSet<MarkInstance>()
export const marksPendingTransfer = new WeakSet<MarkInstance>()

export function isMarkBeingRemoved(mark: MarkInstance): boolean {
  return removingMarks.has(mark) || expiringMarks.has(mark)
}

export function hasOpenMarkActions(battle: Battle): boolean {
  return openActions.has(battle)
}

export function withMarkAction(
  battle: Battle,
  actor: Pick<MarkActionBoundary, 'pet' | 'playerId'>,
  execute: (boundary: MarkActionBoundary) => void,
): void {
  const actions = openActions.get(battle) ?? []
  const boundary = { ...actor, excluded: new WeakSet<MarkInstance>() }
  if (actions.length === 0) openActions.set(battle, actions)
  actions.push(boundary)
  try {
    execute(boundary)
  } finally {
    actions.pop()
    if (actions.length === 0) openActions.delete(battle)
  }
}

export function rearmMarkClock(battle: Battle, mark: MarkInstance): void {
  if (mark.actionClock) {
    for (const action of openActions.get(battle) ?? []) action.excluded.add(mark)
  } else if (startsNextRound(mark.config.durationClock)) {
    mark.firstEligibleRound = requireBattleInteger(battle.currentTurn + 1, 'First eligible mark round', 1)
  }
}

export function canTickMark(mark: MarkInstance, round: number, boundary?: MarkActionBoundary): boolean {
  if (mark.owner instanceof Pet && mark.owner.frozenBy) return false
  if (isMarkBeingRemoved(mark) || marksPendingTransfer.has(mark)) return false
  const binding = mark.actionClock
  if (!boundary) return !binding && round >= (mark.firstEligibleRound ?? 0)
  if (!binding || boundary.excluded.has(mark) || !mark.owner) return false
  const petWindow = usesPetWindow(mark.config.durationClock)
  if (
    binding.kind === 'petAction' &&
    mark.owner instanceof Pet &&
    !mark.owner.isActive() &&
    !(petWindow && mark.owner === boundary.pet)
  )
    return false
  return binding.actorId === (petWindow ? boundary.pet.id : boundary.playerId)
}

export function markInCountingRound(mark: MarkInstance, round: number): boolean {
  return (
    mark.isActive &&
    !mark.config.persistent &&
    !mark.actionClock &&
    round >= (mark.firstEligibleRound ?? 0) &&
    (mark.owner instanceof Pet ? mark.owner.isActive() : mark.owner !== null)
  )
}
