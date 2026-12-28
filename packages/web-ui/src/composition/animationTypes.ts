import type { playerId } from '@arcadia-eternity/const'
export interface BattleStoreLike {
  isReplayMode: boolean
  isBattleEnd: boolean
  battleState: {
    status: string
    currentPhase?: string
    sequenceId?: number
    players?: Array<{
      team?: Array<{ id: string; currentHp?: number }>
    }>
  } | null
  installBattleSnapshot(state: NonNullable<BattleStoreLike['battleState']>): boolean
  availableActions: unknown[]
  waitingForResponse: boolean
  fetchAvailableSelection(isCurrent?: () => boolean, options?: { throwOnError?: boolean }): Promise<unknown[]>
  playerId: string
  lastProcessedSequenceId: number
  animateQueue: { complete(): void }
  battleInterface: {
    getState(playerId: playerId, showHidden: boolean): Promise<{ status: string; sequenceId?: number }>
  } | null
}
