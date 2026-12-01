import { z } from 'zod'
import { TimerState, type playerId } from '@arcadia-eternity/const'

const nonnegative = z.number().nonnegative()
const remaining = nonnegative.nullable()
const config = z.strictObject({
  enabled: z.boolean(),
  turnTimeLimit: nonnegative.optional(),
  totalTimeLimit: nonnegative.optional(),
  animationPauseEnabled: z.boolean(),
  maxAnimationDuration: nonnegative,
})
const clock = z.strictObject({
  playerId: z.string().min(1),
  config,
  state: z.enum(TimerState),
  remainingTurnTime: remaining,
  remainingTotalTime: remaining,
  lastUpdateTime: nonnegative,
  pauseStartTime: nonnegative.optional(),
  totalPausedTime: nonnegative,
  lastEmittedState: z.enum(TimerState),
  lastSnapshotTime: nonnegative,
  pauseReason: z.enum(['animation', 'system']).optional(),
})
const animation = z.strictObject({
  id: z.string().min(1),
  source: z.string(),
  ownerId: z.string().min(1),
  startTime: nonnegative,
  expectedDuration: nonnegative,
})
const runtime = z.strictObject({
  version: z.literal(1),
  capturedAt: nonnegative,
  phase: z.enum(['selection', 'execution', 'switch', 'team-selection']).nullable(),
  active: z.boolean(),
  selections: z.array(z.tuple([z.string().min(1), z.boolean()])).max(2),
  players: z.array(clock).length(2),
  animations: z.array(animation).optional(),
  pendingTurnReset: z.array(z.string().min(1)).min(1).max(2).optional(),
  pendingTurnResetApplied: z.literal(true).optional(),
})

export type SavedBattleTimer = z.output<typeof clock>
export type SavedTimerRuntime = z.output<typeof runtime>
export type SavedAnimation = z.output<typeof animation>

/** Validate data and roster references before creating any interval or host callback. */
export function readTimerRuntime(
  input: unknown,
  roster: readonly { id: playerId; selected?: boolean }[],
): SavedTimerRuntime {
  const parsed = runtime.safeParse(input)
  if (!parsed.success) throw new Error('Invalid timer runtime snapshot')
  const saved = parsed.data
  const ids = new Set(roster.map(player => player.id as string))
  if (
    ids.size !== roster.length ||
    saved.players.some(player => !ids.has(player.playerId)) ||
    new Set(saved.players.map(player => player.playerId)).size !== ids.size
  )
    throw new Error('Timer snapshot roster mismatch')
  if (
    new Set(saved.selections.map(([id]) => id)).size !== saved.selections.length ||
    saved.selections.some(
      ([id, selected]) =>
        !ids.has(id) ||
        (roster.find(player => player.id === id)?.selected !== undefined &&
          roster.find(player => player.id === id)?.selected !== selected),
    )
  )
    throw new Error('Timer selection state disagrees with Battle')
  if ((saved.phase === 'selection' || saved.phase === 'team-selection') && saved.selections.length !== ids.size)
    throw new Error('Incomplete timer selection state')
  for (const player of saved.players)
    if (
      !player.config.enabled ||
      // Preparation has its own limit; zero means unlimited even when combat turns are timed.
      (player.remainingTurnTime === null && player.config.turnTimeLimit && saved.phase !== 'team-selection') ||
      (player.remainingTotalTime === null && player.config.totalTimeLimit)
    )
      throw new Error('Timer snapshot limit mismatch')
  const animations = saved.animations ?? []
  if (
    new Set(animations.map(item => item.id)).size !== animations.length ||
    animations.some(item => !ids.has(item.ownerId) || item.startTime > saved.capturedAt)
  )
    throw new Error('Invalid timer animation identity or timestamp')
  if (
    saved.pendingTurnReset &&
    (!animations.length ||
      !saved.active ||
      !['selection', 'switch'].includes(saved.phase ?? '') ||
      new Set(saved.pendingTurnReset).size !== saved.pendingTurnReset.length ||
      (saved.phase === 'selection' && saved.pendingTurnReset.length !== ids.size) ||
      saved.pendingTurnReset.some(id => !ids.has(id)))
  )
    throw new Error('Invalid pending timer reset')
  if (
    saved.pendingTurnResetApplied &&
    (!saved.pendingTurnReset ||
      animations.some(item => item.startTime + item.expectedDuration + 1000 > saved.capturedAt))
  )
    throw new Error('Invalid projected timer reset')
  return saved
}
