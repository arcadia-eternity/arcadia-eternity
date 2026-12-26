import { GameRng } from '@arcadia-eternity/battle/engine'
import type { ExpeditionContent } from '../content'
import { identity } from '../run/party'
import type { Run } from '../run/state'
import { openSlots } from './contracts'
import { breaks } from './registry'
import { firstTrialChapter } from './schedule'

export interface RegionalTrial {
  region: string
  hint: string
  wait?: number
  previousInvite?: string
}

// Only regions actually entered count. Passing up a marked exit never resets pity.
export function trialChance(run: Run, path: string[], lucky: boolean) {
  const chapter = path.length - 1
  if (chapter < firstTrialChapter || chapter >= 6) return 0
  let misses = 0
  for (let i = chapter - 1; i >= firstTrialChapter; i--) {
    const id = 'trace-' + path[i]
    if (run.spentInvites?.includes(id) || run.seenEvents?.includes(id)) break
    misses++
  }
  return (15 + misses * 5) * (lucky ? 1.25 : 1)
}

// The first battle is entered directly from the exit. Keep both the clue
// and a later challenge on legal wild stops, including the mirror's exact wait.
export function trialPositions(slots: number[], wait?: number) {
  return slots.flatMap((at, i) => {
    const battle = wait ? at + wait : slots[i + 1]
    return battle !== undefined && (!wait || slots.includes(battle)) ? [{ at, battle }] : []
  })
}

export function regionalTrial(content: ExpeditionContent, run: Run, path: string[]) {
  const world = content.world
  const chapter = path.length - 1
  const region = path[chapter]
  if (!world || !run.contracts || chapter < firstTrialChapter || chapter >= 6) return
  const event = content.events.find(e => e.trial?.region === region)
  if (!event?.trial || !world.region(region).trial || run.spentInvites?.includes(event.id)) return
  if (event.trial.previousInvite && run.spentInvites?.includes(event.trial.previousInvite)) return
  const chance = trialChance(run, path, !!content.companions.benefits(run).lucky)
  const rng = new GameRng(identity(run.seed, 'regional-trial', chapter, region))
  if (rng.nextInt(1, 10000) > chance * 100) return
  const slots = openSlots(world, { ...run, path }, breaks[chapter] + 1)
  const positions = trialPositions(slots, event.trial.wait)
  if (!positions.length) return
  const position = positions[rng.nextInt(0, positions.length - 1)]
  return { hint: event.trial.hint, plan: { id: event.id, ...position } }
}
