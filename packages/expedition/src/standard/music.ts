import { expeditionMusic as music } from '@arcadia-eternity/expedition-assets/battle/audio'
import type { ExpeditionContent } from '../content'
import type { Run } from '../run/state'
import { exits } from '../world/schedule'
import { breaks } from '../world/registry'
import { treasureEligible } from './treasure'

export function regionMusic(content: ExpeditionContent, run: Run) {
  // The last clan still owns the capture and reward screens of its closing battle.
  const end = breaks[breaks.length - 1]
  if (run.wins > end || (run.wins === end && (run.phase.kind === 'road' || run.phase.kind === 'battle')))
    return run.story === 'satan' ? music.purgatory : music.psychic
  const area = run.path?.at(-1) ?? (content.world && exits(content.world, run.seed, [])[0])
  return area && Object.hasOwn(music, area) ? music[area as keyof typeof music] : music.party
}

export function journeyMusic(content: ExpeditionContent, run: Run) {
  const { phase } = run
  if (phase.kind === 'cleared' || phase.kind === 'failed') return music[phase.kind]
  if (phase.kind === 'battle') {
    const e = phase.encounter
    switch (e.kind) {
      case 'trainer':
        return music.trainer
      case 'champion':
        return music.champion
      case 'leader':
        if (treasureEligible(content, e, run.wins + 1)) return music.spt
        if (!e.capture) return music.challenge
        break
      case 'final':
        return run.story === 'stargazer' ? music.champion : run.story === 'joseph' ? music.joseph : music.satan
    }
  }
  return regionMusic(content, run)
}
