import { expect, it } from 'vitest'
import { InteractivePhase, PhaseManager, PhaseState, SynchronousPhase } from '../../systems'
import { runScenario } from './scenario'

// A host outside Battle. Only settled progress and the outstanding offer cross the save boundary.
interface Progress {
  wins: number
  rewards: string[]
  pending?: string[]
}

class Expedition {
  readonly phases = new PhaseManager<Expedition>(this)
  readonly encounters: number[] = []
  constructor(
    readonly progress: Progress,
    readonly choose: (offer: readonly string[]) => Promise<string>,
  ) {}

  run() {
    return this.phases.runAsync(new ExpeditionLoopPhase(this))
  }
}

class ExpeditionBattlePhase extends InteractivePhase<Expedition, { seed: number }> {
  protected createContext() {
    return { seed: 201 + this.host.progress.wins }
  }

  protected async executeOperation() {
    const { seed } = this.context!
    this.host.encounters.push(seed)
    // runScenario creates, plays and cleans up a distinct Battle including its own phase manager.
    const outcome = await runScenario(seed)
    if (this.isCancelled()) return
    this.host.phases.run(new SettlementPhase(this.host, outcome.winner))
  }
}

class SettlementPhase extends SynchronousPhase<Expedition, Progress> {
  constructor(
    host: Expedition,
    private readonly winner: string,
  ) {
    super(host)
  }

  protected createContext() {
    return this.host.progress
  }

  protected executeOperation() {
    if (this.winner !== 'A') throw new Error('Expected a victory')
    const progress = this.context!
    progress.wins++
    progress.pending = ['heal', 'upgrade']
  }
}

class RewardPhase extends InteractivePhase<Expedition, readonly string[]> {
  private readonly cancelled = Promise.withResolvers<undefined>()

  protected override onCancel() {
    this.cancelled.resolve(undefined)
  }

  protected createContext() {
    const offer = this.host.progress.pending
    if (!offer) throw new Error('Missing reward offer')
    return offer
  }

  protected async executeOperation() {
    const choice = await Promise.race([this.host.choose(this.context!), this.cancelled.promise])
    if (choice === undefined || this.isCancelled()) return
    if (!this.context!.includes(choice)) throw new Error('Unavailable reward')
    this.host.progress.rewards.push(choice)
    delete this.host.progress.pending
  }
}

class ExpeditionLoopPhase extends InteractivePhase<Expedition, Progress> {
  protected createContext() {
    return this.host.progress
  }

  protected async executeOperation() {
    const { phases, progress } = this.host
    while (progress.pending || progress.wins < 2) {
      const step = progress.pending ? new RewardPhase(this.host) : new ExpeditionBattlePhase(this.host)
      const result = await phases.runAsync(step)
      if (!result.success || this.isCancelled()) return
      expect(phases.getCurrentPhase()).toBe(this)
    }
  }
}

it('resumes a two-battle expedition at its reward prompt without repeating a fight or settlement', async () => {
  const prompt = Promise.withResolvers<void>()
  const answer = Promise.withResolvers<string>()
  const first = new Expedition({ wins: 0, rewards: [] }, () => {
    prompt.resolve()
    return answer.promise
  })
  const running = first.run()
  await Promise.race([prompt.promise, running])
  expect(first.phases.getCurrentPhase()).toBeInstanceOf(RewardPhase)
  expect(first.encounters).toEqual([201])
  const save = JSON.parse(JSON.stringify(first.progress))
  expect(save).toEqual({ wins: 1, rewards: [], pending: ['heal', 'upgrade'] })
  answer.resolve('upgrade')
  expect((await running).success).toBe(true)
  expect(first.encounters).toEqual([201, 202])
  expect(first.progress).toEqual({ wins: 2, rewards: ['upgrade', 'upgrade'] })
  expect(first.phases.getAllPhases()).toHaveLength(7)
  expect(first.phases.getCurrentPhase()).toBeUndefined()
  await first.phases.cleanup()

  const restored = new Expedition(save, async offer => offer[1])
  expect((await restored.run()).success).toBe(true)
  expect(restored.encounters).toEqual([202])
  expect(restored.progress).toEqual(first.progress)
  expect(restored.phases.getAllPhases().filter(p => p instanceof SettlementPhase)).toHaveLength(1)
  await restored.phases.cleanup()
})

it('leaves an invalid reward unclaimed and unwinds both phases on failure', async () => {
  const run = new Expedition({ wins: 1, rewards: [], pending: ['heal'] }, async () => 'invalid')
  await expect(run.run()).rejects.toThrow('Unavailable reward')
  expect(run.progress).toEqual({ wins: 1, rewards: [], pending: ['heal'] })
  expect(run.phases.getCurrentPhase()).toBeUndefined()
  expect(run.phases.getPhasesByState(PhaseState.Failed)).toHaveLength(2)
  await run.phases.cleanup()
})

it('ignores late input after cancelling a pending reward and its parent', async () => {
  const prompt = Promise.withResolvers<void>()
  const answer = Promise.withResolvers<string>()
  const run = new Expedition({ wins: 1, rewards: [], pending: ['heal'] }, () => {
    prompt.resolve()
    return answer.promise
  })
  const running = run.run()
  await Promise.race([prompt.promise, running])
  await run.phases.cancelAll()
  expect((await running).state).toBe(PhaseState.Cancelled)
  answer.resolve('heal')
  expect(run.phases.getPhasesByState(PhaseState.Cancelled)).toHaveLength(2)
  expect(run.progress.rewards).toEqual([])
  expect(run.encounters).toEqual([])
  await run.phases.cleanup()
})

it('keeps hosts separate and rejects interactive work on the synchronous path', () => {
  const a = new Expedition({ wins: 0, rewards: [] }, async () => 'heal')
  const b = new Expedition({ wins: 0, rewards: [] }, async () => 'upgrade')
  expect(() => a.phases.run(new SettlementPhase(b, 'A'))).toThrow('another host')
  expect(() => a.phases.run(new RewardPhase(a))).toThrow('require runAsync')
  expect(a.phases.getAllPhases()).toHaveLength(0)
  expect(b.progress.wins).toBe(0)
})

it('does not enter a phase cancelled during asynchronous initialization', async () => {
  const gate = Promise.withResolvers<void>()
  const run = new Expedition({ wins: 0, rewards: [] }, async () => 'heal')
  class DelayedLoop extends ExpeditionLoopPhase {
    protected override onInitializeAsync() {
      return gate.promise
    }
  }
  const phase = new DelayedLoop(run)
  const result = run.phases.runAsync(phase)
  expect(phase.state).toBe(PhaseState.Initializing)
  await run.phases.cancelAll()
  gate.resolve()
  expect((await result).state).toBe(PhaseState.Cancelled)
  expect(run.encounters).toEqual([])
  await run.phases.cleanup()
})
