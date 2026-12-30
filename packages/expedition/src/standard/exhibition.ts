import { GameRng } from '@arcadia-eternity/battle/engine'
import { z } from 'zod'
import type { ExpeditionContent } from '../content'
import type { Journey } from '../run/state'
import { launch } from '../world/road'
import { arenaActions, arenaBoard, arenaId, issueArenaCard, priceMatch } from './arena'
import { program } from './arenaProgram'
import { initialFamilies, standardCampaign, starterOptions } from './departure'

export const exhibitionPurse = 1000
const headliners = ['s16', 's17', 's18', 's19', 's20'] as const
const maxMisses = 2
export const exhibitionRotationSchema = z.object({
  misses: z.int().min(0).max(maxMisses),
  played: z
    .array(z.enum(headliners))
    .max(headliners.length)
    .refine(ids => new Set(ids).size === ids.length),
})
export type ExhibitionRotation = z.infer<typeof exhibitionRotationSchema>

// Count the one guest slot when it reaches the desk, even if the player skips the fight.
export function nextExhibitionRotation(rotation: ExhibitionRotation, id: string): ExhibitionRotation {
  if (!program[id]?.weight) return rotation
  const act = headliners.find(key => key === id)
  if (!act) return { ...rotation, misses: Math.min(maxMisses, rotation.misses + 1) }
  const played = rotation.played.length === headliners.length ? [] : rotation.played
  return { misses: 0, played: [...played, act] }
}

function exhibitionGuest(id: string, seed: string, { misses, played }: ExhibitionRotation) {
  if (misses < maxMisses && !headliners.some(key => key === id)) return id
  // Keep the natural draw whenever possible, including on the first card.
  const eligible = headliners.filter(key =>
    played.length === headliners.length ? key !== played.at(-1) : !played.includes(key),
  )
  if (eligible.some(key => key === id)) return id
  const rng = new GameRng('exhibition/guest/' + seed)
  return eligible[rng.nextInt(0, eligible.length - 1)]
}

// Start with an isolated party solely for the battle host. A new card changes
// the draw and punches, never the guest's balance or the real expedition.
export function exhibitionRound(
  content: ExpeditionContent,
  seed: string,
  previous?: Journey,
  rotation?: ExhibitionRotation,
): Journey {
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
  if (rotation) {
    const matches = show.run.arena.matches
    const index = matches.findIndex(match => program[match.id].weight)
    const guest = matches[index]
    const id = exhibitionGuest(guest.id, seed, rotation)
    if (id !== guest.id) matches[index] = priceMatch(id, guest.flipped, guest.seed)
  }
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
