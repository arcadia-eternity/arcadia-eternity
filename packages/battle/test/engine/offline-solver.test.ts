import { afterEach, beforeEach, expect, it } from 'vitest'
import {
  AttributeSystem,
  battlePolicies,
  BattleMessageType,
  restoreBattle,
  snapshotBattle,
  type BattlePolicy,
} from '@arcadia-eternity/battle/engine'
import { evaluatePlans, shortlist } from '../../../../scripts/battle-solver/evaluate'
import { solve, type Scenario } from '../../../../scripts/battle-solver/solver'
import { makeScenario } from './scenario'
import { catalogFor } from './snapshot-host'

let count = 0
beforeEach(() => {
  count = AttributeSystem.getGlobalMemoryStats().totalInstances
})
afterEach(() => {
  expect(AttributeSystem.getGlobalMemoryStats().totalInstances).toBe(count)
})

function fixture(reserveSetup = false, seed = 201) {
  let catalog: ReturnType<typeof catalogFor>
  const deltas: boolean[] = []
  const scenario: Scenario = {
    create() {
      const game = makeScenario(seed, undefined, false, undefined, undefined, undefined, undefined, false, reserveSetup)
      game.b.controller = battlePolicies.offensive
      for (const pet of game.a.team) pet.currentHp = 1
      catalog = catalogFor(game)
      game.battle.on(BattleMessageType.SkillUse, m => deltas.push(m.stateDelta !== undefined))
      return game.battle
    },
    snapshot: b => snapshotBattle(b, catalog),
    restore: s => restoreBattle(s, catalog),
  }
  return { scenario, deltas }
}

// Sending the reserve straight into an attack costs its only HP. Sending it
// after the knockout lets it move first instead.
const switchFirst: BattlePolicy = {
  decide(ctx) {
    return ctx.actions.find(a => a.type === 'switch-pet') ?? battlePolicies.offensive.decide(ctx)
  },
}

it('matches full events without projecting state in every offline event', async () => {
  const { scenario, deltas } = fixture()
  const fast = await solve(scenario, { branches: 10, trace: true })
  expect(fast.baseline.result).toBe('win')
  expect(fast.baseline.trace?.length).toBeGreaterThan(0)
  expect(fast.stats.snapshots).toBe(0)
  expect(deltas.length).toBeGreaterThan(0)
  expect(deltas.some(Boolean)).toBe(false)
  const full = await solve(scenario, { fullEvents: true, trace: true })
  expect(deltas.some(Boolean)).toBe(true)
  expect(fast.baseline).toEqual(full.baseline)
})

it('restores a losing decision and replays the solution with new skill instances', async () => {
  const { scenario } = fixture()
  const report = await solve(scenario, { branches: 8, policy: switchFirst, trace: true })
  expect(report.baseline.result).toBe('loss')
  expect(report.stats.snapshots).toBeGreaterThan(0)
  expect(report.solution?.result).toBe('win')
  const replay = await solve(scenario, { trace: true }, JSON.parse(JSON.stringify(report.solution!.moves)))
  expect(replay.baseline).toEqual(report.solution)
})

it('stops at the requested search budget and leaves the baseline unchanged', async () => {
  const { scenario } = fixture()
  const plain = await solve(scenario, { policy: switchFirst })
  const limited = await solve(scenario, { policy: switchFirst, branches: 1 })
  expect(limited.baseline).toEqual(plain.baseline)
  expect(limited.attempts).toHaveLength(1)
  expect(limited.stats.snapshots).toBe(1)
  expect(limited.stats.branches).toBe(1)
})

it('distinguishes cutoff, illegal replay and cancellation from losses', async () => {
  const { scenario } = fixture()
  const report = await solve(scenario, { maxInputs: 1, branches: 1 })
  expect(report.baseline.result).toBe('timeout')
  expect(report.stats.snapshots).toBe(0)
  await expect(solve(scenario, {}, [{ type: 'surrender' }])).rejects.toThrow('unavailable')
  await expect(solve(scenario, { signal: AbortSignal.abort() })).rejects.toThrow()
})

it('needs two strikes, replays both and transfers only legal decisions to fresh seeds', async () => {
  const policy: BattlePolicy = {
    decide(ctx) {
      return ctx.actions.find(a => a.type === 'use-skill') ?? battlePolicies.offensive.decide(ctx)
    },
  }
  const { scenario } = fixture(true)
  const options = { policy, branches: 32, trace: true }
  const single = await solve(scenario, options)
  expect(single.baseline.result).toBe('loss')
  expect(single.solution).toBeUndefined()
  const beam = await solve(scenario, { ...options, depth: 2, width: 3 })
  expect(beam.solution?.result).toBe('win')
  expect(beam.stats.branches).toBeLessThanOrEqual(32)
  const [plan] = shortlist(beam.attempts, 1)
  expect(plan.map(e => e.occurrence)).toEqual([1, 2])
  const factory = (seed: string) => fixture(true, Number(seed)).scenario
  await expect(evaluatePlans(factory, [plan], ['202'], ['202'])).rejects.toThrow('disjoint')
  const result = await evaluatePlans(factory, [plan], ['202'], ['203'], { policy })
  expect(result.holdout.baseline.wins).toBe(0)
  expect(result.holdout.challenger?.rows[0]).toMatchObject({ result: 'win', applied: 2 })
  const invalid = plan.map((e, i) => (i ? e : { ...e, move: { ...e.move, slot: 99 } }))
  const fallback = await solve(scenario, { policy, plan: invalid })
  expect(fallback.stats.applied).toBe(0)
  expect(fallback.baseline.result).toBe('loss')
})
