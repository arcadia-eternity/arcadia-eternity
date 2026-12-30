import type { ExpeditionContent } from '../content'
import type { Journey } from '../run/state'
import { launch } from '../world/road'
import { arenaActions, arenaBoard, arenaId, issueArenaCard } from './arena'
import { initialFamilies, standardCampaign, starterOptions } from './departure'

export const exhibitionPurse = 1000

// Start with an isolated party solely for the battle host. A new card changes
// the draw and punches, never the guest's balance or the real expedition.
export function exhibitionRound(content: ExpeditionContent, seed: string, previous?: Journey): Journey {
  if (previous) {
    const board = arenaBoard(previous.run)
    if (!board.exhibition || !board.final || !board.result) throw Error('Unfinished exhibition round')
  }
  const fresh = standardCampaign(content, seed)
  const show = launch(content, fresh, seed, [starterOptions(content, fresh.profile, initialFamilies[0]).choice])
  show.run.path = ['sand']
  show.run.coins = previous?.run.coins ?? exhibitionPurse
  show.run.visit = { id: arenaId, wins: 0, choice: 'enter' }
  show.run.arena = issueArenaCard(show.run, 100, 'exhibition')
  if (previous?.run.arena) show.run.arena.streak = previous.run.arena.streak
  return show
}

export function advanceExhibition(content: ExpeditionContent, show: Journey, choice: string) {
  if (!arenaBoard(show.run).exhibition || show.run.phase.kind !== 'road' || choice === 'leave')
    throw Error('Invalid exhibition choice')
  const act = arenaActions(content, show).get(choice)
  if (!act) throw Error('Unavailable exhibition ticket')
  return act()
}
