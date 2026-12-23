import { GameRng } from '@arcadia-eternity/battle/engine'
import { expect, it } from 'vitest'
import { initialEventPace, pickEvent, timingWeight } from '../src/world/eventPacing'

it('ramps up legends from chapter three without excluding early surprises or late meetings', () => {
  const waves = [5, 15, 25, 35, 44, 53]
  expect(waves.map(w => timingWeight('legend', w))).toEqual([10, 29, 73, 118, 167, 180])
  expect(timingWeight('meeting', 56)).toBeGreaterThan(0)
  expect(timingWeight('localMeeting', 42)).toBeGreaterThan(timingWeight('localMeeting', 55))
  expect(timingWeight('localChallenge', 42)).toBeLessThan(timingWeight('localChallenge', 55))
  for (let wave = 2; wave <= 56; wave++) {
    expect(Math.abs(timingWeight('legend', wave) - timingWeight('legend', wave - 1))).toBeLessThanOrEqual(6)
  }
})

it('changes the group draw independently of the timing mix inside a group', () => {
  const draw = (wave: number, mixed: boolean) => {
    const rng = new GameRng('wave-distribution')
    const pool = [
      { group: 'guest' as const, weight: 100 },
      { group: 'challenge' as const, weight: 100, timing: 'legend' as const },
      { group: 'challenge' as const, weight: 100, timing: mixed ? ('growth' as const) : ('legend' as const) },
    ]
    return Array.from({ length: 1000 }, () => pickEvent(initialEventPace(), pool, rng, wave))
  }
  const early = draw(5, true)
  const late = draw(54, true)
  expect(early.map(e => e.group)).toEqual(draw(5, false).map(e => e.group))
  expect(early.filter(e => e.group === 'guest').length).toBeGreaterThan(800)
  expect(late.filter(e => e.group === 'guest').length).toBeGreaterThan(200)
  expect(late.filter(e => e.timing === 'legend').length).toBeGreaterThan(450)
})
