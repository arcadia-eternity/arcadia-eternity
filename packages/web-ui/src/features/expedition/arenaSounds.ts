import { inject, watch } from 'vue'
import { useSound } from '@/composition/sound'
import { arenaFinale } from './arenaFinale'
import dribble from './arena-audio/special/dribble.mp3'
import bruh from './arena-audio/special/bruh.mp3'
import elbow from './arena-audio/special/elbow.mp3'
import whatNow from './arena-audio/special/what-now.mp3'
import rotor from './arena-audio/special/rotor.mp3'
import whirlwind from './arena-audio/special/whirlwind.mp3'
import huh from './arena-audio/special/huh.mp3'
import nooo from './arena-audio/special/nooo.mp3'
import online from './arena-audio/special/online.mp3'
import inbox from './arena-audio/special/inbox.mp3'
import slurp from './arena-audio/special/slurp.mp3'
import nudge from './arena-audio/special/nudge.mp3'
import ping from './arena-audio/special/ping.mp3'
import seat from './arena-audio/special/seat.mp3'
import glint from './arena-audio/special/glint.mp3'
import thorns from './arena-audio/special/thorns.mp3'
import duet from './arena-audio/special/duet.mp3'

const clips = {
  dribble,
  bruh,
  elbow,
  whatNow,
  rotor,
  whirlwind,
  huh,
  nooo,
  online,
  inbox,
  slurp,
  nudge,
  ping,
  seat,
  glint,
  thorns,
  duet,
}
export type ArenaCue = keyof typeof clips | 'mayday'

// The log is replayed to reconstruct the caption. Only newly visible cues
// should be audible, including after a remount or a switch into fast playback.
export function useArenaSounds(visible: () => readonly ArenaCue[] | undefined, fast: () => boolean) {
  const { prepareBundledEffect, playBundledEffect, stopEffects } = useSound()
  const finale = inject(arenaFinale, undefined)
  let call: { reply: boolean } | undefined
  watch(visible, (cues, previous) => {
    if (!cues || cues.length < (previous?.length ?? 0)) {
      call = undefined
      finale?.(false)
      return stopEffects()
    }
    for (const cue of cues.slice(previous?.length ?? 0)) {
      if (cue === 'rotor') {
        prepareBundledEffect(whirlwind)
        prepareBundledEffect(huh)
      }
      // Gravity may resolve before the voice line finishes. Keep the reaction
      // behind the last syllable, unless the next move has already taken over.
      if (cue === 'huh' && call) {
        call.reply = true
        continue
      }
      call = undefined
      if (cue === 'whirlwind') {
        const shout = { reply: false }
        call = shout
        playBundledEffect(whirlwind, 1, fast() ? 2 : 1, () => {
          if (call !== shout) return
          call = undefined
          if (shout.reply) playBundledEffect(huh, 0.9, fast() ? 2 : 1)
        })
        continue
      }
      if (cue === 'mayday') {
        finale?.(true)
        continue
      }
      const gain = cue === 'ping' || cue === 'duet' ? 0.56 : 0.9
      playBundledEffect(clips[cue], gain, fast() ? 2 : 1)
    }
  })
}
