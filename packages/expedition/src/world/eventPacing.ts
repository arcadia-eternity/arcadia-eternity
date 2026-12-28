import type { GameRng } from '@arcadia-eternity/battle/engine'
import type { Run } from '../run/state'
import type { ExpeditionContent } from '../content'
import { breaks } from './registry'

type Pace = NonNullable<Run['eventPace']>
export type EventGroup = Pace['history'][number]
// Relative weights at chapter midpoints. Keep the trigger chance independent.
const weights = {
  story: [35, 35, 40, 35, 30, 25],
  guest: [45, 35, 25, 20, 25, 20],
  challenge: [5, 15, 20, 30, 30, 40],
  service: [15, 15, 15, 15, 15, 15],
}
const curves = {
  meeting: [180, 130, 65, 30, 20, 15],
  growth: [85, 160, 140, 80, 45, 30],
  adventure: [45, 110, 150, 135, 90, 65],
  challenge: [20, 60, 110, 150, 150, 120],
  finalChallenge: [0, 0, 0, 0, 0, 900],
  legend: [10, 30, 75, 120, 170, 180],
  localMeeting: [135, 75],
  localAdventure: [110, 110],
  localChallenge: [80, 140],
  steady: [100, 100, 100, 100, 100, 100],
}
export type EventTiming = keyof typeof curves
const centers = breaks.slice(1).map((end, i) => (breaks[i] + 1 + end) / 2)
function interpolate(values: number[], wave: number) {
  // Two-point curves belong to the southern regions only.
  const start = centers.length - values.length
  if (wave <= centers[start]) return values[0]
  for (let i = start + 1; i < centers.length; i++) {
    if (wave > centers[i]) continue
    const fraction = (wave - centers[i - 1]) / (centers[i] - centers[i - 1])
    const j = i - start
    return values[j - 1] + fraction * (values[j] - values[j - 1])
  }
  return values[values.length - 1]
}

export function timingWeight(timing: EventTiming = 'steady', wave: number) {
  return Math.round(interpolate(curves[timing], wave))
}

export function weightedChoice<T>(choices: T[], rng: GameRng, weight: (item: T) => number): T {
  const tickets = choices.map(weight)
  let roll: number = rng.nextInt(
    1,
    tickets.reduce((sum, n) => sum + n, 0),
  )
  for (const [i, n] of tickets.entries()) {
    roll -= n
    if (roll <= 0) return choices[i]
  }
  throw Error('Invalid event weights')
}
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
    if (event && !event.trial && !event.milestone && !event.repeatable) pace.history.push(event.group ?? 'story')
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

export function pickEvent<T extends { group: EventGroup; weight: number; timing?: EventTiming }>(
  pace: Pace,
  pool: T[],
  rng: GameRng,
  wave: number,
) {
  // A group gets one ticket regardless of how many local stories qualify.
  // Each previous draw reduces its weight, without exhausting the group.
  const groups = [...new Set(pool.map(o => o.group))].map(group => {
    const choices = pool.filter(o => o.group === group)
    // Carry the mean discovery bonus into the group draw. Otherwise radar
    // has no effect on groups containing only rare encounters.
    const mean = choices.reduce((sum, o) => sum + o.weight, 0) / choices.length
    const seen = pace.history.filter(g => g === group).length
    return { choices, weight: Math.round((interpolate(weights[group], wave) * mean) / (1 + seen * 0.5)) }
  })
  const group = weightedChoice(groups, rng, g => g.weight)
  return weightedChoice(group.choices, rng, o => o.weight * timingWeight(o.timing, wave))
}
