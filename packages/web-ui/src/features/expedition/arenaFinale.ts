import { provide, shallowRef, watch, type InjectionKey, type Ref } from 'vue'
import mayday from './arena-audio/special/mayday.mp3'
import flight from './arena-audio/special/flight.mp3'

export const arenaFinale: InjectionKey<(play: boolean) => void> = Symbol('arenaFinale')

// The result desk takes over from the spectator before the last bar ends.
// Own both tracks for the lifetime of this match, including its receipt.
export function useArenaFinale(
  match: () => string | undefined,
  sound: Readonly<Ref<number>>,
  music: Readonly<Ref<number>>,
  adjustable: boolean,
) {
  const playing = shallowRef(false)
  let cue: ((play: boolean) => void) | undefined
  provide(arenaFinale, play => cue?.(play))
  watch(
    match,
    (seed, _, cleanup) => {
      if (!seed) return
      const voice = new Audio(mayday)
      const song = new Audio(flight)
      const pending = new Set<HTMLAudioElement>()
      const finish = (track: HTMLAudioElement) => {
        if (!pending.delete(track)) return
        playing.value = pending.size > 0
      }
      const stop = () => {
        for (const track of pending) track.pause()
        pending.clear()
        playing.value = false
      }
      const tracks = [
        [voice, sound, 0.9],
        [song, music, 0.78],
      ] as const
      const controller = new AbortController()
      for (const [track] of tracks) {
        track.preload = 'auto'
        for (const event of ['ended', 'error'])
          track.addEventListener(event, () => finish(track), { signal: controller.signal })
      }
      const sync = () => {
        for (const [track, level, gain] of tracks) {
          if (adjustable) track.volume = level.value * gain
          track.muted = !level.value
        }
      }
      const unwatch = watch([sound, music], sync, { immediate: true })
      cue = play => {
        if (!play) return stop()
        // The music file contains the lead-in for the voice. Never apply
        // the spectator speed to either part of this already sped-up edit.
        for (const [track] of tracks) {
          if (track.muted || pending.has(track)) continue
          pending.add(track)
          void track.play().catch(() => finish(track))
        }
        playing.value = pending.size > 0
      }
      cleanup(() => {
        cue = undefined
        controller.abort()
        unwatch()
        stop()
        for (const [track] of tracks) {
          track.removeAttribute('src')
          track.load()
        }
      })
    },
    { immediate: true },
  )
  return playing
}
