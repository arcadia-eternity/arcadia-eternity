import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import {
  ConfigSystem,
  BaseMark,
  Effect,
  EffectTrigger,
  MarkUpdatePhase,
  type baseMarkId,
  type effectId,
  ConfigModifierType,
  DurationType,
  Modifier,
  PhaseState,
  InteractivePhase,
  SynchronousPhase,
  TurnContext,
  PhaseType,
  PhaseScope,
  ConfigDurationType,
  ConfigModifier,
  EffectHandlingStrategy,
  setGlobalLogger,
  enableOfflineSimulation,
  snapshotBattle,
  restoreBattle,
  type Battle,
} from '@arcadia-eternity/battle/engine'
import { makeScenario } from './scenario'
import { catalogFor } from './snapshot-host'
const battles: Battle[] = []
function fixture() {
  const f = makeScenario()
  battles.push(f.battle)
  return f
}
class TurnPhase extends SynchronousPhase<TurnContext> {
  constructor(
    battle: Battle,
    private readonly action: (phase: TurnPhase) => void,
    id?: string,
  ) {
    super(battle, id)
  }
  protected createContext() {
    return new TurnContext(this.battle)
  }
  protected executeOperation() {
    this.action(this)
  }
}
function run(battle: Battle, action: (phase: TurnPhase) => void) {
  const phase = new TurnPhase(battle, action)
  const result = battle.phaseManager.run(phase)
  if (!result.success) throw result.error
}
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const b of battles.splice(0)) await b.cleanup()
})
it('retires completed and cancelled phases without making their IDs or the initial boundary reusable', () => {
  const { battle } = fixture()
  const manager = battle.phaseManager
  expect(battle.isInitialSnapshotBoundary()).toBe(true)
  const inner = new TurnPhase(battle, phase => phase.cancel(), 'nested')
  const outer = new TurnPhase(battle, phase => {
    expect(manager.run(inner).state).toBe(PhaseState.Cancelled)
    expect(manager.getCurrentPhase()).toBe(phase)
    expect(manager.getAllPhases()).toEqual([phase])
  })
  expect(manager.run(outer).success).toBe(true)
  expect(manager.getAllPhases()).toEqual([])
  expect(inner.context).toBeUndefined()
  expect(outer.context).toBeUndefined()
  expect(battle.isInitialSnapshotBoundary()).toBe(false)
  for (const id of [outer.id, inner.id]) {
    expect(() => manager.run(new TurnPhase(battle, () => {}, id))).toThrow('already registered')
  }
})

it('leaves a cancelled interactive scope before destroying its host, even if its operation returns later', async () => {
  const { battle } = fixture()
  const started = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  class WaitingPhase extends InteractivePhase<TurnContext> {
    protected createContext() {
      return new TurnContext(battle)
    }
    protected async executeOperation() {
      started.resolve()
      await release.promise
    }
  }
  const leave = vi.spyOn(battle.configSystem, 'popPhase')
  const phase = new WaitingPhase(battle)
  const cleanup = vi.spyOn(phase, 'cleanupAsync')
  const running = battle.phaseManager.runAsync(phase)
  await started.promise
  await battle.cleanup()
  try {
    expect(leave).toHaveBeenCalledExactlyOnceWith(phase)
    expect(cleanup).toHaveBeenCalledOnce()
  } finally {
    release.resolve()
    expect((await running).state).toBe(PhaseState.Cancelled)
  }
  expect(leave).toHaveBeenCalledOnce()
  expect(cleanup).toHaveBeenCalledOnce()
})

it('keeps only live phases across 500 turns, while preserving inputs and the restored budget', async () => {
  const f = fixture()
  const { battle, a, b } = f
  const catalog = catalogFor(f)
  enableOfflineSimulation(battle)
  const running = battle.startBattle()
  await battle.waitForInputReady()
  for (let turn = 1; turn <= 500; turn++) {
    for (const player of [a, b]) {
      const choice = battle
        .getAvailableSelection(player.id)
        .find(s => s.type === (turn <= 498 ? 'switch-pet' : 'use-skill'))
      if (!choice || !battle.setSelection(choice)) throw new Error('Turn choice rejected')
    }
    await battle.waitForInputReady()
    if (turn === 100 || turn === 500) {
      expect(battle.currentTurn).toBe(turn)
      expect(battle.getActionLog()).toHaveLength(2 * turn)
      expect(battle.phaseManager.getAllPhases().map(phase => phase.state)).toEqual([
        PhaseState.Executing,
        PhaseState.Executing,
      ])
    }
  }
  const snapshot = snapshotBattle(battle, catalog)
  const inputs = battle.getActionLog()
  const budget = battle.executionBudget.exportState()
  battle.abandonPlayer(a.id)
  await running
  expect(battle.phaseManager.getAllPhases()).toEqual([])
  await battle.cleanup()

  const restored = restoreBattle(snapshot, catalog)
  battles.push(restored)
  expect(budget.turnComputations).toBeGreaterThan(0)
  expect(restored.getActionLog()).toEqual(inputs)
  expect(restored.executionBudget.exportState()).toEqual(budget)
  expect(restored.phaseManager.getAllPhases()).toEqual([])
})

it('retains a caught nested phase failure and blocks snapshots even after later phases succeed', async () => {
  const f = fixture()
  const { battle } = f
  const catalog = catalogFor(f)
  const running = battle.startBattle()
  await battle.waitForInputReady()
  run(battle, () => {
    expect(() =>
      run(battle, () => {
        throw new Error('nested failure')
      }),
    ).toThrow('nested failure')
  })
  run(battle, () => {})
  expect(battle.phaseManager.getPhasesByState(PhaseState.Failed).map(p => p.result?.error?.message)).toEqual([
    'nested failure',
  ])
  expect(() => snapshotBattle(battle, catalog)).toThrow('Snapshot cannot discard pending or failed phases')
  battle.abandonPlayer(f.a.id)
  await running
  await battle.cleanup()
  expect(battle.phaseManager.getAllPhases()).toEqual([])
})

it('uses this Battle config and removes concrete-phase config modifiers immediately', () => {
  const { battle } = fixture()
  battle.configSystem.registerConfig('phase-local', 10)
  run(battle, phase => {
    phase.addConfigModifier('phase-local', ConfigModifierType.delta, 5)
    expect(battle.configSystem.get('phase-local', battle)).toBe(15)
  })
  expect(battle.configSystem.get('phase-local', battle)).toBe(10)
})
it('activates an attribute phase modifier synchronously and isolates two simultaneous Battles', () => {
  const first = fixture(),
    second = fixture()
  first.a.activePet.attributeSystem.addModifier(
    'atk',
    new Modifier(DurationType.phaseType, 'phase-atk', 10, 'delta', 0, undefined, undefined, undefined, {
      phaseType: PhaseType.Turn,
      scope: PhaseScope.Current,
    }),
  )
  run(first.battle, () => {
    expect(first.a.activePet.stat.atk).toBe(65)
    run(second.battle, () => {
      expect(first.a.activePet.stat.atk).toBe(65)
      expect(second.a.activePet.stat.atk).toBe(55)
    })
    expect(first.a.activePet.stat.atk).toBe(65)
  })
  expect(first.a.activePet.stat.atk).toBe(55)
})
it('only invalidates phase watchers in the owning battle', () => {
  const first = fixture()
  const second = fixture()
  const attributes = first.a.activePet.attributeSystem
  attributes.addPhaseTypeModifier('atk', new Modifier(DurationType.phaseType, 'local', 10, 'delta', 0), {
    phaseType: PhaseType.Turn,
    scope: PhaseScope.Current,
  })
  const values: unknown[] = []
  const attack = attributes.getAttribute$('atk')
  const stop = attack.watch(() => values.push(attack.value))
  try {
    run(second.battle, () => {})
    expect(values).toEqual([])
    run(first.battle, () => {
      expect(values).toEqual([65])
      run(second.battle, () => {})
      expect(values).toEqual([65])
    })
    expect(values).toEqual([65, 55])
  } finally {
    stop()
  }
})

it('binds Next to the next turn, excluding the turn active at registration, and cleans scoped storage', () => {
  const { battle, a } = fixture()
  battle.configSystem.registerConfig('next-value', 10)
  run(battle, () => {
    battle.configSystem.addScopedPhaseTypeConfigModifier(
      'next-value',
      new ConfigModifier(ConfigDurationType.phaseType, 'next', 5, ConfigModifierType.delta, 0),
      { phaseType: PhaseType.Turn, scope: PhaseScope.Next },
      a,
    )
    expect(battle.configSystem.get('next-value', a.activePet)).toBe(10)
  })
  run(battle, () => expect(battle.configSystem.get('next-value', a.activePet)).toBe(15))
  run(battle, () => expect(battle.configSystem.get('next-value', a.activePet)).toBe(10))
})
it('preserves the CURRENT HP ratio when reverting a form after taking damage', () => {
  const { battle, a } = fixture(),
    pet = a.activePet
  const transformed = { ...pet.base, baseStats: { ...pet.base.baseStats, hp: 400 } }
  battle.transformationSystem.applyTransformation(
    pet,
    transformed,
    'temporary',
    0,
    undefined,
    undefined,
    EffectHandlingStrategy.Preserve,
  )
  pet.currentHp = 180
  const ratio = pet.currentHp / pet.stat.maxHp
  battle.transformationSystem.removeTransformation(pet)
  expect(pet.currentHp).toBe(Math.floor(260 * ratio))
})
it('propagates failed synchronous phases instead of silently continuing Battle', () => {
  const { battle } = fixture()
  const phase = new TurnPhase(battle, () => {
    throw new Error('phase failure')
  })
  expect(() => battle.phaseManager.run(phase)).toThrow('phase failure')
})

it('suppresses native mark effects and modifiers during Override without losing a form-causing source', () => {
  let fired = 0
  const ability = new BaseMark(
    'native' as baseMarkId,
    [
      new Effect<EffectTrigger>(
        'native-effect' as effectId,
        [EffectTrigger.TurnStart],
        () => {
          fired++
        },
        0,
      ),
    ],
    { ...new BaseMark('default' as baseMarkId, []).config, persistent: false, duration: 1 },
  )
  const { a, battle } = makeScenario(201, undefined, false, ability)
  battles.push(battle)
  const pet = a.activePet,
    source = pet.marks[0]
  pet.attributeSystem.addModifier('atk', new Modifier(DurationType.binding, 'native-modifier', 10, 'delta', 0, source))
  expect(pet.stat.atk).toBe(65)
  battle.configSystem.registerConfig('native-config', 10)
  battle.configSystem.addScopedConfigModifier(
    'native-config',
    new ConfigModifier(ConfigDurationType.binding, 'native-config', 5, ConfigModifierType.delta, 0, source),
    pet,
  )
  expect(battle.configSystem.get('native-config', pet)).toBe(15)
  const changed = { ...pet.base, ability: [], emblem: [] }
  battle.transformationSystem.applyTransformation(
    pet,
    changed,
    'temporary',
    0,
    source,
    undefined,
    EffectHandlingStrategy.Override,
  )
  battle.applyEffects(new TurnContext(battle), EffectTrigger.TurnStart)
  expect(fired).toBe(0)
  expect(source.owner).toBe(pet)
  expect(source.isSuppressed).toBe(true)
  expect(pet.stat.atk).toBe(55)
  expect(battle.configSystem.get('native-config', pet)).toBe(10)
  const update = new MarkUpdatePhase(battle, new TurnContext(battle), source)
  battle.phaseManager.run(update)
  expect(source.isActive).toBe(false)
  expect(battle.transformationSystem.getTransformationState(pet).isTransformed).toBe(false)
  expect(pet.stat.atk).toBe(55)
  battle.applyEffects(new TurnContext(battle), EffectTrigger.TurnStart)
  expect(fired).toBe(1)
})

it('never replays a partially executed phase', () => {
  const { battle } = fixture()
  let writes = 0
  const phase = new TurnPhase(battle, () => {
    writes++
    throw new Error('partially mutated')
  })
  expect(() => battle.phaseManager.run(phase)).toThrow('partially mutated')
  expect(() => battle.phaseManager.run(phase)).toThrow('already registered')
  expect(writes).toBe(1)
})

it('publishes a phase modifier immediately when it is registered inside the bound phase', () => {
  const { a, battle } = fixture()
  const values: unknown[] = []
  const sub = a.activePet.attributeSystem.getAttribute$('atk').subscribe(value => values.push(value))
  run(battle, () => {
    a.activePet.attributeSystem.addModifier(
      'atk',
      new Modifier(DurationType.phaseType, 'current', 10, 'delta', 0, undefined, undefined, undefined, {
        phaseType: PhaseType.Turn,
        scope: PhaseScope.Current,
      }),
    )
    expect(values.at(-1)).toBe(65)
  })
  expect(values.at(-1)).toBe(55)
  sub.unsubscribe()
})

it('honors the actual caller-supplied ConfigSystem for phase attributes', () => {
  const config = ConfigSystem.createInstance()
  const { battle, a } = makeScenario(201, undefined, false, undefined, config)
  battles.push(battle)
  a.activePet.attributeSystem.addModifier(
    'atk',
    new Modifier(DurationType.phaseType, 'custom-config', 10, 'delta', 0, undefined, undefined, undefined, {
      phaseType: PhaseType.Turn,
      scope: PhaseScope.Current,
    }),
  )
  try {
    run(battle, () => expect(a.activePet.stat.atk).toBe(65))
  } finally {
    config.destroy()
  }
})
