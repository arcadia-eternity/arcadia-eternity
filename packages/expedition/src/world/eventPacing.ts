import type { GameRng } from '@arcadia-eternity/battle/engine'
import type { Run } from '../run/state'
import type { ExpeditionContent } from '../content'
import { breaks } from './registry'

type Pace = NonNullable<Run['eventPace']>
export type EventGroup = Pace['history'][number]
const weights = { story: 35, guest: 30, challenge: 20, service: 15 }
const target = 8
const cooldown = 1

export function initialEventPace(): Pace {
  return { gap: cooldown, history: [] }
}

// Older checkpoints only recorded visited IDs. Recover the ordinary draws
// that can be identified without rolling past encounters again.
export function restoreEventPace(content: ExpeditionContent, run: Run) {
  if (!run.path || run.eventPace) return
  const pace = initialEventPace()
  for (const id of run.seenEvents ?? []) {
    if (id === 'guest-stories') pace.history.push('guest')
    if (id === 'guest-reply') {
      const reply = run.storyFlags?.find(flag => flag.startsWith('relay/') || flag.startsWith('wish/'))
      if (reply) run.seenEvents = run.seenEvents?.map(key => (key === id ? 'reply/' + reply.split('/')[0] : key))
    }
    const event = content.events.find(e => e.id === id)
    if (event && !event.chance && !event.milestone && !event.repeatable) pace.history.push(event.group ?? 'story')
  }
  run.eventPace = pace
}

// Count only ordinary, unreserved wild slots. Progress through the route
// compensates for chapters with fewer eligible wild encounters.
export function eventChance(pace: Pace, wins: number) {
  if (pace.gap < cooldown) return 0
  const misses = pace.gap - cooldown
  // Aim for the target by the start of the final region to compensate for
  // the delay between a missed roll and the next eligible wild encounter.
  const deficit = (target * (wins - 1)) / breaks[5] - pace.history.length
  return Math.min(100, Math.max(0, Math.round(5 + 5 * misses + 38 * deficit)))
}

export function pickEvent<T extends { group: EventGroup; weight: number }>(pace: Pace, pool: T[], rng: GameRng) {
  // A group gets one ticket regardless of how many local stories qualify.
  // Each previous draw reduces its weight, without exhausting the group.
  const groups = [...new Set(pool.map(o => o.group))].map(group => {
    const choices = pool.filter(o => o.group === group)
    // Carry the mean discovery bonus into the group draw. Otherwise radar
    // has no effect on groups containing only rare encounters.
    const mean = choices.reduce((sum, o) => sum + o.weight, 0) / choices.length
    const seen = pace.history.filter(g => g === group).length
    return { choices, weight: Math.round((weights[group] * mean) / (1 + seen * 0.5)) }
  })
  function weighted<A extends { weight: number }>(choices: A[]) {
    let roll: number = rng.nextInt(
      1,
      choices.reduce((n, o) => n + o.weight, 0),
    )
    for (const o of choices) {
      roll -= o.weight
      if (roll <= 0) return o
    }
    throw Error('Invalid event weights')
  }
  return weighted(weighted(groups).choices)
}
