import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { Worker } from 'node:worker_threads'
import { BattleWorkerManager } from '@arcadia-eternity/battle/sandbox/node'
import { readFile } from 'node:fs/promises'
import {
  AttributeSystem,
  BattleMessageType,
  executionBudgetPolicy,
  setGlobalLogger,
} from '@arcadia-eternity/battle/engine'
import { createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import { prepareContent } from '../src/application/prepare'
import { verifyReplayResult } from '../src/application/replay'
import { runBattle } from '../src/application/run'
import type { RunSpec } from '../src/application/types'
import { fusionSpec } from './fusion-fixture'

beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(() => vi.restoreAllMocks())
async function fixture() {
  const loaded = await prepareContent('builtin:base', process.cwd())
  const replay = JSON.parse(
    await readFile(new URL('../../battle/test/fixtures/official-switch.input.json', import.meta.url), 'utf8'),
  )
  for (const team of replay.teams)
    for (const pet of team.team) {
      pet.skills = [pet.species === 'pet_huanli' ? 'skill_zhuangji' : 'skill_paida']
      pet.maxHp = 25
    }
  const spec: RunSpec = {
    teams: replay.teams,
    seed: 'runtime-test',
    maxTurns: 20,
    maxActions: 100,
    teamSelection: true,
  }
  return { loaded, spec }
}

it('uses dedicated Workers and releases resources across completion, truncation and cancellation', async () => {
  const terminate = vi.spyOn(Worker.prototype, 'terminate')
  const { loaded, spec } = await fixture()
  const baseline = AttributeSystem.getGlobalMemoryStats().totalInstances
  const original = structuredClone(spec)
  const signal = new AbortController().signal
  const first = await runBattle(loaded.content, spec, { signal })
  expect(first.result.status).toBe('completed')
  expect(terminate).toHaveBeenCalledTimes(1)
  expect(first.result.players[0].team[0].hp).toEqual(expect.any(Number))
  expect(AttributeSystem.getGlobalMemoryStats().totalInstances).toBe(baseline)
  const limited = await runBattle(loaded.content, { ...spec, maxActions: 1 }, { signal })
  expect(limited.result).toMatchObject({ status: 'truncated', winner: null })
  expect(terminate).toHaveBeenCalledTimes(2)
  expect(AttributeSystem.getGlobalMemoryStats().totalInstances).toBe(baseline)
  const abort = new AbortController()
  abort.abort()
  expect((await runBattle(loaded.content, spec, { signal: abort.signal })).result.status).toBe('cancelled')
  expect(terminate).toHaveBeenCalledTimes(2)
  expect(AttributeSystem.getGlobalMemoryStats().totalInstances).toBe(baseline)
  const second = await runBattle(loaded.content, spec, { signal })
  expect(second.result).toEqual(first.result)
  expect(terminate).toHaveBeenCalledTimes(3)
  expect(spec).toEqual(original)
  expect(AttributeSystem.getGlobalMemoryStats().totalInstances).toBe(baseline)
  const preparing = new AbortController()
  const preparation = runBattle(loaded.content, spec, { signal: preparing.signal })
  const interrupt = setTimeout(() => preparing.abort(), 10)
  try {
    expect((await preparation).result).toMatchObject({
      status: 'cancelled',
      actions: 0,
      turns: 0,
      winner: null,
      players: [],
    })
    expect(terminate).toHaveBeenCalledTimes(4)
  } finally {
    clearTimeout(interrupt)
  }
}, 60000)

it.each(['ready', 'submitAction', 'createRuntimeSnapshot'] as const)(
  'reports cancellation and releases the Worker when %s RPC is pending',
  async operation => {
    const { loaded, spec } = await fixture()
    const controller = new AbortController()
    const terminate = vi.spyOn(Worker.prototype, 'terminate')
    const create = BattleWorkerManager.prototype.create
    function interrupt<Args extends unknown[], Result>(request: (...args: Args) => Result) {
      return (...args: Args): Result => {
        const pending = request(...args)
        controller.abort()
        return pending
      }
    }
    vi.spyOn(BattleWorkerManager.prototype, 'create').mockImplementation(async function (
      this: BattleWorkerManager,
      ...args
    ) {
      const runtime = await create.apply(this, args)
      const ready = runtime.ready.bind(runtime)
      const submit = runtime.submitAction.bind(runtime)
      const snapshot = runtime.createRuntimeSnapshot.bind(runtime)
      if (operation === 'ready') vi.spyOn(runtime, 'ready').mockImplementation(interrupt(ready))
      else if (operation === 'submitAction') vi.spyOn(runtime, 'submitAction').mockImplementation(interrupt(submit))
      else vi.spyOn(runtime, 'createRuntimeSnapshot').mockImplementation(interrupt(snapshot))
      return runtime
    })
    const run = await runBattle(loaded.content, spec, {
      signal: controller.signal,
      captureReplay: operation === 'createRuntimeSnapshot',
    })
    expect(controller.signal.aborted).toBe(true)
    expect(run.result).toMatchObject({ status: 'cancelled', reason: 'INTERRUPTED', winner: null })
    expect(run.result.error).toBeUndefined()
    expect(terminate).toHaveBeenCalledOnce()
  },
  30000,
)

it('reports a native execution-budget fault as failed without a winner and still cleans up', async () => {
  const { loaded, spec } = await fixture()
  const baseline = AttributeSystem.getGlobalMemoryStats().totalInstances
  // A trusted host fixture consumes the real kernel budget at the first native selection event.
  const reference = createOfficialContent(loaded.data, loaded.revision)
  const content = {
    ...reference,
    createBattle(...args: Parameters<typeof reference.createBattle>) {
      const battle = reference.createBattle(...args)
      battle.registerListener(event => {
        if (event.type === BattleMessageType.TurnAction)
          battle.executionBudget.run(battle.currentTurn, () => {
            for (let i = 0; i <= executionBudgetPolicy.computations; i++) battle.executionBudget.chargeComputation()
          })
      })
      return battle
    },
  }
  const run = await runBattle(content, spec, { signal: new AbortController().signal })
  expect(run.result).toMatchObject({
    status: 'failed',
    reason: 'KERNEL_BUDGET',
    winner: null,
    error: { code: 'KERNEL_BUDGET' },
  })
  expect(AttributeSystem.getGlobalMemoryStats().totalInstances).toBe(baseline)
})

it('replays both actors of each seat under doubles rules even with launcher team selection enabled', async () => {
  const { loaded, spec } = await fixture()
  const content = createOfficialContent(loaded.data, loaded.revision)
  spec.rules = { schemaVersion: 2, mechanics: { format: 'doubles' } }
  const signal = new AbortController().signal
  const saved = await runBattle(content, spec, { signal, captureReplay: true })
  expect(saved.result.status).toBe('completed')
  for (const seat of [0, 1]) {
    const moves = saved.inputs.filter(input => input.seat === seat).slice(0, 2)
    expect(moves.map(move => move.actor)).toEqual([0, 1])
    expect(moves[0].window).toBe(moves[1].window)
  }
  const replayed = await runBattle(content, spec, { signal, replay: { initial: saved.initial!, inputs: saved.inputs } })
  expect(replayed.result).toEqual(saved.result)
}, 30_000)

it('replays combined knockout choices by roster and skill slot', async () => {
  const { loaded, spec } = await fixture()
  spec.rules = { schemaVersion: 2, mechanics: { simultaneousSwitchSkills: true, allowFaintSwitch: false } }
  spec.teamSelection = false
  const signal = new AbortController().signal
  const original = await runBattle(loaded.content, spec, { signal, captureReplay: true })
  expect(original.result.status).toBe('completed')
  expect(original.inputs).toContainEqual(
    expect.objectContaining({
      type: 'switch-skill',
      pet: expect.any(Number),
      skill: expect.objectContaining({ slot: 0 }),
    }),
  )
  const inputs = [...original.inputs]
  // In this fixture the surviving starter stays on the first knockout and each pet has an opponent-targeting skill.
  const index = inputs.findIndex(input => input.type === 'switch-skill' && input.pet === 0 && input.skill)
  expect(index).toBeGreaterThanOrEqual(0)
  const { seat, turn, phase, skill } = inputs[index]
  inputs[index] = { seat, turn, phase, skill, type: 'use-skill', target: 'opponent' }
  const replayed = await runBattle(loaded.content, spec, {
    signal,
    replay: { initial: original.initial!, inputs },
  })
  expect(replayed.result).toEqual(original.result)

  const paid = { seat, turn, phase, type: 'switch-pet' as const, pet: 1 }
  inputs[index] = paid
  const paidReplay = await runBattle(
    loaded.content,
    { ...spec, maxTurns: turn + 1 },
    {
      signal,
      replay: { initial: original.initial!, inputs: inputs.filter(input => input.turn <= turn) },
    },
  )
  expect(paidReplay.inputs).toContainEqual(paid)
  expect(paidReplay.result.players[seat].active).toBe(1)
  expect(paidReplay.result.turns).toBe(turn + 1)
}, 60_000)

it('replays a non-default starter and a surrender from an already confirmed seat', async () => {
  const { loaded, spec } = await fixture()
  const content = createOfficialContent(loaded.data, loaded.revision)
  const signal = new AbortController().signal
  const saved = await runBattle(content, spec, {
    signal,
    captureReplay: true,
    humans: [0, 1],
    present: async (system, ids) => {
      await system.ready()
      const first = (await system.getAvailableSelection(ids[0])).find(c => c.type === 'team-selection')!
      expect(first.selectedPets.length).toBeGreaterThan(1)
      const reserve = { ...first, starterPetId: first.selectedPets[1] }
      expect(await system.canExecute(reserve)).toBe(true)
      await system.submitAction(reserve)
      expect(await system.canExecute(first)).toBe(false)
      await expect(system.submitAction(first)).rejects.toThrow()
      await system.submitAction({ type: 'surrender', player: ids[0] })
      return { cleanup() {} }
    },
  })
  expect(saved.result.status).toBe('completed')
  expect(saved.inputs).toMatchObject([
    { seat: 0, type: 'team-selection', starterPet: 1, window: 'team' },
    { seat: 0, type: 'surrender', window: 'team' },
  ])
  const play = (inputs: typeof saved.inputs) =>
    runBattle(content, spec, { signal, replay: { initial: saved.initial!, inputs } })
  expect((await play(saved.inputs)).result).toEqual(saved.result)
  const legacy = saved.inputs.map(({ window: _window, ...input }) => input)
  expect((await play(legacy)).inputs).toEqual(legacy)
  const [pick, end] = saved.inputs
  await expect(play([{ ...pick, window: 'expired' }, end])).rejects.toMatchObject({ code: 'REPLAY_BOUNDARY' })
  await expect(play([pick, pick])).rejects.toMatchObject({ code: 'REPLAY_ACTION' })
}, 60_000)

it('checks the effective matchup table and enhancement mode before replaying inputs', async () => {
  const { loaded, spec } = await fixture()
  const content = createOfficialContent(loaded.data, loaded.revision)
  const signal = new AbortController().signal
  const normal = { attack: 'Normal', defense: 'Water', multiplier: 0 }
  const water = { attack: 'Water', defense: 'Normal', multiplier: 2 }
  const rules = { schemaVersion: 2 as const, matchups: { adjustments: [normal, water] } }
  const saved = await runBattle(content, { ...spec, maxTurns: 1, rules }, { signal, captureReplay: true })
  expect(saved.result.status).toBe('truncated')
  const play = (rules: RunSpec['rules']) =>
    runBattle(
      content,
      { ...spec, maxTurns: 1, rules },
      {
        signal,
        replay: JSON.parse(JSON.stringify({ initial: saved.initial, inputs: saved.inputs })),
      },
    )
  expect((await play({ ...rules, matchups: { adjustments: [water, normal] } })).result).toEqual(saved.result)
  await expect(play({ ...rules, matchups: { adjustments: [water] } })).rejects.toMatchObject({ code: 'REPLAY_INITIAL' })
  await expect(play({ ...rules, mechanics: { enhancement: { mode: 'active' } } })).rejects.toMatchObject({
    code: 'REPLAY_INITIAL',
  })
}, 30_000)

it('uses the same fusion slots and action limits with and without capture, including a last-hit fusion', async () => {
  const { loaded } = await fixture()
  const content = createOfficialContent(loaded.data, loaded.revision)
  const signal = new AbortController().signal
  const endSpec = fusionSpec(532)
  const lastHit = await runBattle(content, endSpec, { signal, captureReplay: true })
  expect(lastHit.result).toMatchObject({ status: 'completed', winner: 0, actions: 10 })
  expect(lastHit.result.players[0]).toMatchObject({ active: 2, team: [{ slot: 2, species: 'pet_kaiyi' }] })

  const legacy = { spec: endSpec, inputs: lastHit.inputs, expected: structuredClone(lastHit.result) }
  legacy.expected.players[0].active = -1
  legacy.expected.players[0].team[0].slot = -1
  expect(() => verifyReplayResult(lastHit.result, legacy)).not.toThrow()
  legacy.expected.players[0].team[0].hp--
  expect(() => verifyReplayResult(lastHit.result, legacy)).toThrow(/Replay differs/)

  const spec = { ...fusionSpec(1500), maxActions: 11 }
  const plain = await runBattle(content, spec, { signal, captureReplay: false })
  expect(plain.result).toMatchObject({ status: 'truncated', reason: 'MAX_ACTIONS', actions: 11 })
  expect(plain.inputs).toEqual([])
  expect(plain.initial).toBeUndefined()
  const saved = await runBattle(content, spec, { signal, captureReplay: true })
  expect(saved.result).toEqual(plain.result)
  expect(saved.inputs.at(-1)).toMatchObject({ seat: 0, type: 'use-skill', skill: { pet: 2, slot: 2 } })
  const replayed = await runBattle(content, spec, { signal, replay: { initial: saved.initial!, inputs: saved.inputs } })
  expect(replayed.result).toEqual(plain.result)
  const tampered = { spec, inputs: saved.inputs, expected: structuredClone(saved.result) }
  tampered.expected.players[0].active = -1
  tampered.expected.players[0].team[0].slot = -1
  expect(() => verifyReplayResult(replayed.result, tampered)).toThrow(/Replay differs/)
}, 30_000)

it('replays successive fusions and restores both pairs of members after separation', async () => {
  const { loaded } = await fixture()
  const content = createOfficialContent(loaded.data, loaded.revision)
  const signal = new AbortController().signal
  const spec = fusionSpec(20000)
  spec.seed = '4'
  spec.teams[0].team.push(...spec.teams[0].team)
  const saved = await runBattle(content, spec, { signal, captureReplay: true })
  expect(saved.result).toMatchObject({ status: 'completed', winner: 1 })
  const moves = saved.inputs.filter(input => input.seat === 0 && input.type === 'use-skill')
  expect([...new Set(moves.map(input => input.skill?.pet))]).toEqual([0, 4, 3, 5])
  expect(saved.result.players[0].team.map(pet => pet.slot)).toEqual([0, 1, 2, 3])
  const replayed = await runBattle(content, spec, { signal, replay: { initial: saved.initial!, inputs: saved.inputs } })
  expect(replayed.inputs).toEqual(saved.inputs)
  expect(replayed.result).toEqual(saved.result)
}, 30_000)
