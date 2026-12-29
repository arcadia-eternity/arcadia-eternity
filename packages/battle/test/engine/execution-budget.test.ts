import {
  BattleMessageType,
  Category,
  codeEffectDefinition,
  EffectContext,
  HealContext,
  heal,
  compileBehaviorUse,
  defineNativeEffect,
  EffectTrigger,
  ExecutionBudgetExceeded,
  executionBudgetPolicy,
  setGlobalLogger,
  SkillPhase,
  TurnContext,
  UseSkillContext,
  type Battle,
  type effectId,
} from '@arcadia-eternity/battle/engine'
import { compileEffect } from '../../src/engine/content/authoring'
import { actions, defineCodeEffect, ops, targets } from '@arcadia-eternity/battle/authoring'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { makeScenario } from './scenario'

const battles: Battle[] = []
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})
function setup() {
  const fixture = makeScenario()
  battles.push(fixture.battle)
  return { ...fixture, source: fixture.a.activePet.skills[0] }
}

function strikes(category: Category, count: number, combined = false) {
  const { battle, a, b } = makeScenario(7, undefined, false, undefined, undefined, undefined, undefined, combined)
  battles.push(battle)
  const skill = a.activePet.skills[0]
  skill.effects.length = 0
  const use = new UseSkillContext(new TurnContext(battle), a, a.activePet, skill.target, skill)
  use.rage = 0
  use.category = category
  use.multihit = count
  use.power = 1
  return { battle, target: b.activePet, use, run: () => battle.phaseManager.run(new SkillPhase(use)) }
}

it.each([
  { category: Category.Status, count: -1, attempts: 0 },
  { category: Category.Status, count: 1, attempts: 1 },
  { category: Category.Status, count: 15, attempts: 15, combined: true },
  { category: Category.Physical, count: 5, attempts: 5, misses: true },
  { category: Category.Physical, count: 5, attempts: 5 },
  { category: Category.Physical, count: 5, attempts: 1, combined: true },
  { category: Category.Physical, count: 5, attempts: 1, lethal: true },
])(
  'meters actual $category attempts ($count strikes, $attempts attempts)',
  ({ category, count, combined, lethal, misses, attempts }) => {
    const { battle, target, use, run } = strikes(category, count, combined)
    if (lethal) target.currentHp = 1
    if (misses) use.setSureMiss(1000)
    expect(run().success).toBe(true)
    const damageEvaluations = category === Category.Status || misses ? 0 : attempts
    expect(use.landedHitCount).toBe(misses ? 0 : attempts)
    expect(use.damageSummary?.hits).toHaveLength(damageEvaluations)
    expect(battle.executionBudget.exportState().turnComputations).toBe(attempts + damageEvaluations)
  },
)

it('stops before an unaffordable status strike and preserves the original turn computation fault', () => {
  const { battle, use, run } = strikes(Category.Status, 5)
  battle.executionBudget.restoreState({
    turn: battle.currentTurn,
    turnActions: 0,
    turnComputations: executionBudgetPolicy.turnComputations - 2,
  })
  expect(run).toThrow(ExecutionBudgetExceeded)
  expect(use.landedHitCount).toBe(2)
  expect(battle.executionBudget.fault?.dimension).toBe('turnComputations')
  expect(() => battle.assertRunning()).toThrow(battle.executionBudget.fault)
  expect(battle.victor).toBeUndefined()
})

it('stops recursive triggers at the shared depth limit and permanently faults only that battle', () => {
  const { battle, source } = setup()
  const observeAction = vi.fn()
  source.effects.push(
    defineNativeEffect({
      id: 'recursive' as effectId,
      triggers: [EffectTrigger.TurnEnd],
      apply(context) {
        observeAction()
        context.battle.applyEffects(new TurnContext(context.battle), EffectTrigger.TurnEnd, context.source)
      },
    }),
  )
  expect(() => battle.applyEffects(new TurnContext(battle), EffectTrigger.TurnEnd, source)).toThrow(
    ExecutionBudgetExceeded,
  )
  expect(observeAction).toHaveBeenCalledTimes(executionBudgetPolicy.depth - 1)
  expect(battle.executionBudget.fault?.dimension).toBe('depth')
  expect(battle.victor).toBeUndefined()
  const log = battle.getActionLog()
  const selection = battle.playerA.selection
  expect(() => battle.setSelection({ type: 'surrender', player: battle.playerA.id })).toThrow(ExecutionBudgetExceeded)
  expect(battle.getActionLog()).toEqual(log)
  expect(battle.playerA.selection).toBe(selection)
  expect(battle.isSnapshotBoundary()).toBe(false)
  const failure = battle.executionBudget.fault
  expect(() => battle.applyEffects(new TurnContext(battle), EffectTrigger.TurnEnd)).toThrow(failure)
  expect(() => battle.assertRunning()).toThrow(failure)
  const other = setup()
  expect(() => other.battle.applyEffects(new TurnContext(other.battle), EffectTrigger.TurnEnd)).not.toThrow()
})

it('shares the per-turn limit across roots and does not allow swallowed faults to resume', () => {
  const { battle } = setup()
  const observeAction = vi.fn()
  const invoke = () => battle.executionBudget.action(1, observeAction)
  for (let i = 0; i < executionBudgetPolicy.turnActions; i++) invoke()
  expect(() =>
    battle.executionBudget.run(1, () => {
      try {
        invoke()
      } catch {
        /* Deliberately exercise swallowed errors. */
      }
    }),
  ).toThrow(ExecutionBudgetExceeded)
  expect(observeAction).toHaveBeenCalledTimes(executionBudgetPolicy.turnActions)
  expect(battle.executionBudget.fault?.dimension).toBe('turnActions')
  expect(() => battle.executionBudget.action(2, observeAction)).toThrow(ExecutionBudgetExceeded)
  expect(observeAction).toHaveBeenCalledTimes(executionBudgetPolicy.turnActions)
})

it('resets root counters between roots and turn counters only on a new turn', () => {
  const { battle } = setup()
  for (const turn of [1, 2]) {
    for (let i = 0; i < executionBudgetPolicy.turnActions; i++) {
      battle.executionBudget.action(turn, () => {})
    }
  }
  expect(battle.executionBudget.fault).toBeUndefined()
})

it('retains the root budget through message callback reentry even when the listener catches the fault', () => {
  const { battle, source } = setup()
  const observeAction = vi.fn()
  source.effects.push(
    defineNativeEffect({
      id: 'callback' as effectId,
      triggers: [EffectTrigger.TurnEnd],
      apply: observeAction,
    }),
  )
  battle.registerListener(message => {
    if (message.type !== BattleMessageType.EffectApply) return
    try {
      battle.applyEffects(new TurnContext(battle), EffectTrigger.TurnEnd, source)
    } catch {
      /* Deliberately exercise swallowed errors. */
    }
  })
  expect(() => battle.applyEffects(new TurnContext(battle), EffectTrigger.TurnEnd, source)).toThrow(
    ExecutionBudgetExceeded,
  )
  expect(observeAction).not.toHaveBeenCalled()
  expect(battle.executionBudget.fault?.dimension).toBe('depth')
})

it('releases a live selection wait with the original fault instead of choosing a loser', async () => {
  const { battle } = setup()
  const ready = new Promise<void>(resolve => {
    battle.registerListener(message => {
      if (message.type === BattleMessageType.TurnAction) resolve()
    })
  })
  const running = battle.startBattle().then(
    () => undefined,
    error => error,
  )
  await ready
  expect(() =>
    battle.executionBudget.run(battle.currentTurn, () => {
      for (let i = 0; i <= executionBudgetPolicy.actions; i++) {
        battle.executionBudget.action(battle.currentTurn, () => {})
      }
    }),
  ).toThrow(ExecutionBudgetExceeded)
  expect(await running).toBe(battle.executionBudget.fault)
  expect(battle.victor).toBeUndefined()
})

it('preserves cumulative computation limits across roots and rejects malformed saved counts', () => {
  const { battle } = setup()
  for (let root = 0; root < 10; root++) {
    battle.executionBudget.run(0, () => {
      for (let i = 0; i < executionBudgetPolicy.computations; i++) battle.executionBudget.chargeComputation()
    })
  }
  const state = battle.executionBudget.exportState()
  expect(state.turnComputations).toBe(executionBudgetPolicy.turnComputations)
  const restored = setup().battle.executionBudget
  restored.restoreState(state)
  expect(() => restored.run(0, () => restored.chargeComputation())).toThrow(
    'Execution budget exceeded: turnComputations',
  )
  const invalid = setup().battle.executionBudget
  expect(() => invalid.restoreState({ ...state, turnComputations: -1 })).toThrow('Invalid execution budget state')
  expect(() => invalid.restoreState({ turn: 0, turnActions: 0 })).toThrow('Invalid execution budget state')
})

it('meters native SDK recursion through the same dispatcher and preserves the original failure', () => {
  const { battle, source, a } = setup()
  const native = defineCodeEffect({
    id: 'sdk:recursive',
    sourceKind: 'skill',
    triggers: [EffectTrigger.OnBeforeHeal],
    apply(ctx) {
      try {
        targets.ownerPet.apply(ops.heal(1))(ctx)
      } catch {
        /* A callback cannot clear a latched engine fault. */
      }
    },
  })
  const compiled = compileBehaviorUse(
    codeEffectDefinition(native),
    { useId: 'recursive', definitionId: native.id },
    {
      owner: { kind: 'skill', id: source.baseId },
      nativeExports: [native],
    },
  )
  if (!compiled.ok) throw new Error(JSON.stringify(compiled.diagnostics))
  compiled.parameters.install(battle.configSystem)
  source.effects.splice(0, source.effects.length, compiled.effect)
  const context = new EffectContext(new TurnContext(battle), EffectTrigger.TurnEnd, source)
  const trigger = () => heal(new HealContext(context, source, a.activePet, 1))
  expect(trigger).toThrow(ExecutionBudgetExceeded)
  const fault = battle.executionBudget.fault
  expect(fault?.dimension).toBe('depth')
  expect(trigger).toThrow(fault)
})

it.each(['selector', 'sequence', 'branch'] as const)(
  'charges %s actions inside a custom callback and blocks subsequent actions after exhaustion',
  mode => {
    const { battle, source, a } = setup()
    const observeAction = vi.fn(),
      observeLaterAction = vi.fn()
    const action =
      mode === 'selector'
        ? targets.ownerPet.apply(observeAction)
        : mode === 'sequence'
          ? actions.sequence(observeAction)
          : actions.choose(() => true, observeAction)
    const effect = compileEffect({
      id: 'sdk:budget-actions',
      triggers: [EffectTrigger.TurnEnd],
      apply(frame) {
        try {
          for (let i = 0; i <= executionBudgetPolicy.actions; i++) action(frame)
        } catch {
          expect(() => targets.ownerPet.property('currentHp').apply(ops.assign(1))(frame)).toThrow(
            battle.executionBudget.fault,
          )
        }
      },
    })
    const later = defineNativeEffect({
      id: 'later' as effectId,
      triggers: [EffectTrigger.TurnEnd],
      apply: observeLaterAction,
    })
    source.effects.splice(0, source.effects.length, effect, later)
    const hp = a.activePet.currentHp
    expect(() => battle.applyEffects(new TurnContext(battle), EffectTrigger.TurnEnd, source)).toThrow(
      ExecutionBudgetExceeded,
    )
    expect(battle.executionBudget.fault?.dimension).toBe('actions')
    expect(observeAction).toHaveBeenCalledTimes(executionBudgetPolicy.actions - 1)
    expect(observeLaterAction).not.toHaveBeenCalled()
    expect(a.activePet.currentHp).toBe(hp)
  },
)
