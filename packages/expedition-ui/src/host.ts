import type { Artwork, PreparedEncounter } from '@arcadia-eternity/expedition'

export interface ExpeditionHost {
  prepare(signal: AbortSignal): Promise<PreparedEncounter>
  animate(
    element: HTMLElement,
    art: Artwork,
    reverse: boolean,
    signal: AbortSignal,
  ): Promise<{
    play(state: string): void
  }>
}
