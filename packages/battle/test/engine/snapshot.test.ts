import {
  removeMark,
  BattleMessageType,
  EffectContext,
  EffectTrigger,
  DurationType,
  Modifier,
  Signal,
  SnapshotCatalog,
  StatLevelMarkInstanceImpl,
  StatTypeWithoutHp,
  TurnContext,
  consumeMarkStacks,
  restoreBattle,
  setGlobalLogger,
  snapshotBattle,
  type Battle,
  type BattleMessage,
  type PlayerSelection,
} from '@arcadia-eternity/battle/engine'
import { addStatStage } from '../../src/engine/phase/AddMarkPhase'
import { afterEach, beforeAll, expect, it } from 'vitest'
import { makeScenario } from './scenario'

const battles: Battle[] = []
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const b of battles.splice(0)) await b.cleanup()
})
function prompt(battle: Battle) {
  return new Promise<void>(resolve => {
    const listener = (m: BattleMessage) => {
      if (m.type === BattleMessageType.TurnAction) {
        battle.unregisterListener(listener)
        resolve()
      }
    }
    battle.registerListener(listener)
  })
}

it('round trips integer stage levels and rejects incompatible fractional snapshot counts', async () => {
  const { battle, a, debuff } = makeScenario()
  battles.push(battle)
  const catalog = new SnapshotCatalog('stage-level/1')
  for (const pet of [...battle.playerA.team, ...battle.playerB.team])
    for (const skill of pet.skills) for (const effect of skill.effects) catalog.registerEffect(effect.id, effect)
  for (const effect of debuff.effects) catalog.registerEffect(effect.id, effect)
  const ready = prompt(battle)
  const run = battle.startBattle().catch(() => {})
  await ready

  const pet = a.activePet
  const context = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, pet.skills[0])
  const stat = StatTypeWithoutHp.atk
  addStatStage(context, pet, stat, -3)
  const stage = pet.marks.find(mark => mark instanceof StatLevelMarkInstanceImpl)!
  consumeMarkStacks(context, stage, 2)
  addStatStage(context, pet, stat, 3)
  const replacement = pet.marks.find(mark => mark instanceof StatLevelMarkInstanceImpl)!
  consumeMarkStacks(context, replacement, 1)
  pet.attributeSystem.addModifier(
    'def',
    new Modifier(DurationType.binding, 'fixture/stage-stack', replacement.getStack$(), 'delta', 0),
  )
  const data = snapshotBattle(battle, catalog)
  expect(data.numericRulesRevision).toBe(1)
  const base = data.nodes.find(node => node.kind === 'BaseStatLevelMark')!
  expect(base.fields.initialLevel).toBe(2)
  expect(base.fields).not.toHaveProperty('initialStageLevel')

  const fractionalStage = structuredClone(data)
  fractionalStage.nodes.find(node => node.kind === 'BaseStatLevelMark')!.fields.initialLevel = 0.5
  expect(() => restoreBattle(fractionalStage, catalog)).toThrow(/Snapshot initial stat stage level.*safe integer/)
  const fractionalLiveStage = structuredClone(data)
  const levelEntry = fractionalLiveStage.nodes.find(node => node.kind === 'array' && node.fields[0] === 'level')!
  levelEntry.fields[1] = 0.5
  expect(() => restoreBattle(fractionalLiveStage, catalog)).toThrow(/Snapshot stat stage level.*safe integer/)
  const fractionalSkill = structuredClone(data)
  fractionalSkill.nodes.find(node => node.kind === 'SkillInstance')!.fields.multihit = 2.5
  expect(() => restoreBattle(fractionalSkill, catalog)).toThrow(/Snapshot multihit.*safe integer/)
  const legacy: Partial<typeof data> = structuredClone(data)
  delete legacy.numericRulesRevision
  const hpEntry = legacy.nodes!.find(node => node.kind === 'array' && node.fields[0] === 'currentHp')!
  hpEntry.fields[1] = 80.5
  expect(() => restoreBattle(legacy, catalog)).toThrow(/Legacy Battle snapshot has no numeric rules revision/)
  expect(snapshotBattle(battle, catalog)).toEqual(data)
  await battle.cleanup()
  await run

  const restored = restoreBattle(data, catalog)
  battles.push(restored)
  const mark = restored.playerA.activePet.marks.find(mark => mark instanceof StatLevelMarkInstanceImpl)!
  expect(mark.base.initialLevel).toBe(2)
  expect(mark.level).toBe(1)
  const stages: number[] = []
  const subscription = mark.getStack$().subscribe(stack => stages.push(stack))
  const originalDefense = restored.playerA.activePet.stat.def
  mark.level = -3
  subscription.unsubscribe()
  expect(stages).toEqual([1, 3])
  expect(restored.playerA.activePet.stat.def).toBe(originalDefense + 2)
  mark.base.initialLevel = -2
  expect(mark.base.createInstance().level).toBe(-2)
})

it('rejects a same-rule checkpoint whose active modifier chain fails after hydration', async () => {
  const { battle, a } = makeScenario()
  battles.push(battle)
  const catalog = new SnapshotCatalog('active-modifier/1')
  for (const pet of [...battle.playerA.team, ...battle.playerB.team])
    for (const skill of pet.skills) for (const effect of skill.effects) catalog.registerEffect(effect.id, effect)
  const ready = prompt(battle)
  const run = battle.startBattle().catch(() => {})
  await ready
  a.activePet.attributeSystem.addModifier(
    'atk',
    new Modifier(DurationType.binding, 'fixture/restore', new Signal(2), 'delta', 0),
  )
  const saved = snapshotBattle(battle, catalog)
  const malformed = structuredClone(saved)
  const modifier = malformed.nodes.find(node => node.kind === 'Modifier' && node.fields.id === 'fixture/restore')!
  const value = modifier.fields.value as { ref: number }
  malformed.nodes[value.ref].fields.value = 2.5
  await battle.cleanup()
  await run
  expect(() => restoreBattle(malformed, catalog)).toThrow(/atk.*safe integer/)
  battles.push(restoreBattle(saved, catalog))
})
function choose(battle: Battle, player: string): PlayerSelection {
  const action = battle
    .getAvailableSelection(player as Battle['playerA']['id'])
    .find(s =>
      battle.currentTurn === 1 && player === battle.playerA.id ? s.type === 'switch-pet' : s.type === 'use-skill',
    )
  if (!action) throw new Error('No scripted action')
  return action
}
function drive(battle: Battle) {
  battle.registerListener(m => {
    if (m.type === BattleMessageType.TurnAction) {
      for (const p of [battle.playerA, battle.playerB]) battle.setSelection(choose(battle, p.id))
    }
    if (m.type === BattleMessageType.ForcedSwitch)
      for (const id of m.data.player)
        battle.setSelection(battle.getAvailableSelection(id).find(s => s.type === 'switch-pet')!)
    if (m.type === BattleMessageType.FaintSwitch)
      battle.setSelection(battle.getAvailableSelection(m.data.player).find(s => s.type === 'do-nothing')!)
  })
}
it('round trips a real V1 turn checkpoint including partial input and completes identically', async () => {
  const { battle, debuff } = makeScenario()
  battles.push(battle)
  const catalog = new SnapshotCatalog('v1-scenario/1')
  for (const pet of [...battle.playerA.team, ...battle.playerB.team])
    for (const skill of pet.skills) for (const effect of skill.effects) catalog.registerEffect(effect.id, effect)
  for (const effect of debuff.effects) catalog.registerEffect(effect.id, effect)
  let ready = prompt(battle)
  const run = battle.startBattle()
  await ready
  ready = prompt(battle)
  battle.setSelection(choose(battle, battle.playerA.id))
  battle.setSelection(choose(battle, battle.playerB.id))
  await ready
  battle.setSelection(choose(battle, battle.playerA.id))
  battle.executionBudget.action(battle.currentTurn, () => battle.executionBudget.chargeComputation())
  const budgetState = battle.executionBudget.exportState()
  const data = JSON.parse(JSON.stringify(snapshotBattle(battle, catalog)))
  expect(data.format).toBe('arcadia.v1.battle-snapshot')
  expect(battle.playerB.activePet.marks).toHaveLength(1)
  const accepted = { ...battle.playerA.selection }
  const before = battle.getState(undefined, true)
  drive(battle)
  battle.setSelection(choose(battle, battle.playerB.id))
  await run
  const expected = battle.getState(undefined, true)
  await battle.cleanup()
  const missingBudget = JSON.parse(JSON.stringify(data))
  delete missingBudget.nodes.find((node: { kind: string }) => node.kind === 'Battle').fields.executionBudgetState
  expect(() => restoreBattle(missingBudget, catalog)).toThrow('Invalid execution budget state')
  const wrongBudgetTurn = JSON.parse(JSON.stringify(data))
  const budgetRef = wrongBudgetTurn.nodes.find((node: { kind: string }) => node.kind === 'Battle').fields
    .executionBudgetState.ref
  wrongBudgetTurn.nodes[budgetRef].fields.turn--
  expect(() => restoreBattle(wrongBudgetTurn, catalog)).toThrow('Execution budget turn mismatch')
  const restored = restoreBattle(data, catalog)
  battles.push(restored)
  expect(restored.executionBudget.exportState()).toEqual(budgetState)
  await battle.cleanup() // Idempotent source disposal must not destroy the restored identity.
  expect(restored.getState(undefined, true)).toEqual(before)
  expect(restored.playerA.selection).toEqual(accepted)
  drive(restored)
  const resumed = restored.resumeBattle()
  restored.setSelection(choose(restored, restored.playerB.id))
  await resumed
  expect(restored.getState(undefined, true)).toEqual(expected)
  expect(restored.victor?.id).toBe('A')
  expect(restored.currentTurn).toBe(4)
})
it('rejects unsafe boundaries, missing content, unsupported dynamic functions and malformed references', async () => {
  const { Modifier, DurationType, derived, Signal, AttributeSystem } = await import('@arcadia-eternity/battle/engine')
  const { battle, debuff } = makeScenario()
  battles.push(battle)
  const catalog = new SnapshotCatalog('reject/1')
  expect(() => snapshotBattle(battle, catalog)).toThrow('boundary')
  const ready = prompt(battle),
    run = battle.startBattle().catch(() => {})
  await ready
  expect(() => snapshotBattle(battle, catalog)).toThrow('Unregistered snapshot effect')
  for (const pet of [...battle.playerA.team, ...battle.playerB.team])
    for (const skill of pet.skills) for (const effect of skill.effects) catalog.registerEffect(effect.id, effect)
  for (const e of debuff.effects) catalog.registerEffect(e.id, e)
  const input = new Signal(2),
    dynamic = derived(() => input.value * 5)
  const remove = battle.playerA.activePet.attributeSystem.addModifier(
    'atk',
    new Modifier(DurationType.binding, 'unknown-closure', dynamic, 'delta', 0),
  )
  expect(() => snapshotBattle(battle, catalog)).toThrow('snapshot binding')
  remove()
  const data = JSON.parse(JSON.stringify(snapshotBattle(battle, catalog)))
  const missingContent = structuredClone(data)
  const memory = AttributeSystem.getGlobalMemoryStats()
  expect(() => restoreBattle(data, catalog)).toThrow('already active')
  expect(AttributeSystem.getGlobalMemoryStats()).toEqual(memory)
  const corrupt = JSON.parse(JSON.stringify(data))
  const attribute = corrupt.nodes.find((node: { kind: string }) => node.kind === 'attribute')
  attribute.fields.type = 'UnsupportedAttributeClass'
  expect(() => restoreBattle(corrupt, catalog)).toThrow('attribute system')
  expect(AttributeSystem.getGlobalMemoryStats()).toEqual(memory)
  expect(battle.playerA.activePet.stat.atk).toBe(55)
  data.root = { ref: data.nodes.length + 10 }
  expect(() => restoreBattle(data, catalog)).toThrow('reference')
  await battle.cleanup()
  await run
  expect(() => restoreBattle(missingContent, new SnapshotCatalog('wrong'))).toThrow(
    'Snapshot content revision mismatch',
  )
  expect(() => restoreBattle(missingContent, new SnapshotCatalog(catalog.revision))).toThrow('Missing snapshot')
})

it('retains native form sources and rebuilds cross-target cleanup and reactive clamps', async () => {
  const {
    BaseMark,
    MarkInstanceImpl,
    Modifier,
    DurationType,
    ModifierHelpers,
    Signal,
    projectValue,
    EffectHandlingStrategy,
    RemoveMarkContext,
    TurnContext,
  } = await import('@arcadia-eternity/battle/engine')
  const ability = new BaseMark('save-native' as never, [], {
    ...new BaseMark('default' as never, []).config,
    persistent: false,
    duration: 3,
  })
  const { battle, debuff } = makeScenario(201, undefined, false, ability)
  battles.push(battle)
  const catalog = new SnapshotCatalog('form/1')
  for (const pet of [...battle.playerA.team, ...battle.playerB.team])
    for (const skill of pet.skills) for (const effect of skill.effects) catalog.registerEffect(effect.id, effect)
  for (const effect of debuff.effects) catalog.registerEffect(effect.id, effect)
  const ready = prompt(battle),
    run = battle.startBattle().catch(() => {})
  await ready
  const pet = battle.playerA.activePet,
    source = pet.marks[0]
  if (!(source instanceof MarkInstanceImpl)) throw new Error('Expected original native mark implementation')
  const originalDef = battle.playerB.activePet.stat.def
  source.attributeModifierCleanups.push(
    battle.playerB.activePet.attributeSystem.addModifier(
      'def',
      new Modifier(DurationType.binding, 'cross-owner', 9, 'delta', 0, source),
    ),
  )
  const max = projectValue(source.attributeSystem.getAttribute$('stack'), 'multiply', 10)
  const { modifier } = ModifierHelpers.createReactiveClamp('saved-clamp', new Signal(0), max, 0, source)
  source.attributeModifierCleanups.push(pet.attributeSystem.addModifier('atk', modifier))
  source.attributeModifierCleanups.push(pet.attributeSystem.addModifier('atk', modifier)) // Real duplicate registration returns a no-op.
  battle.transformationSystem.applyTransformation(
    pet,
    { ...pet.base, id: 'saved-form' as never, ability: [] },
    'temporary',
    0,
    source,
    undefined,
    EffectHandlingStrategy.Override,
  )
  expect(source.isSuppressed).toBe(true)
  pet.currentHp = 100
  const saved = JSON.parse(JSON.stringify(snapshotBattle(battle, catalog)))
  await battle.cleanup()
  await run
  const restored = restoreBattle(saved, catalog)
  battles.push(restored)
  const restoredPet = restored.playerA.activePet,
    restoredSource = restoredPet.marks[0]
  expect(restoredPet.base.id).toBe('saved-form')
  expect(restoredPet.currentHp).toBe(100)
  expect(restoredSource.isSuppressed).toBe(true)
  restoredSource.isSuppressed = false
  restoredSource.stack = 2
  expect(restoredPet.stat.atk).toBe(20)
  expect(restored.playerB.activePet.stat.def).toBe(originalDef + 9)
  removeMark(new RemoveMarkContext(new TurnContext(restored), restoredSource))
  expect(restored.transformationSystem.getTransformationState(restoredPet).isTransformed).toBe(false)
  expect(restoredPet.base).toBe(restoredPet.originalSpecies)
  expect(restoredPet.currentHp).toBe(100)
  expect(restoredPet.stat.atk).toBe(55)
  expect(restored.playerB.activePet.stat.def).toBe(originalDef)
})

it('settles cancellation and surrender after resuming an incomplete checkpoint', async () => {
  for (const operation of ['cancel', 'surrender'] as const) {
    const fixture = makeScenario(),
      { battle, debuff } = fixture
    battles.push(battle)
    const catalog = new SnapshotCatalog(`resume-${operation}/1`)
    for (const pet of [...battle.playerA.team, ...battle.playerB.team])
      for (const skill of pet.skills) for (const effect of skill.effects) catalog.registerEffect(effect.id, effect)
    for (const effect of debuff.effects) catalog.registerEffect(effect.id, effect)
    const ready = prompt(battle),
      original = battle.startBattle().catch(error => {
        expect(error).toBeInstanceOf(Error)
        expect(error.message).toBe('Battle cancelled')
      })
    await ready
    const payload = JSON.parse(JSON.stringify(snapshotBattle(battle, catalog)))
    await battle.cleanup()
    await original
    const restored = restoreBattle(payload, catalog)
    battles.push(restored)
    let turns = 0
    restored.registerListener(m => {
      if (m.type === BattleMessageType.TurnStart) turns++
    })
    const resumed = restored.resumeBattle().then(
      () => 'finished',
      error => error.message,
    )
    await Promise.resolve()
    if (operation === 'cancel') await restored.cleanup()
    else restored.abandonPlayer(restored.playerA.id)
    expect(await resumed).toBe(operation === 'cancel' ? 'Battle cancelled' : 'finished')
    expect(turns).toBe(0)
  }
})

it('rebinds the original AI and continues its random decisions after a JSON restore', async () => {
  const fixture = makeScenario(201, undefined, true),
    { battle, debuff } = fixture
  battles.push(battle)
  const catalog = new SnapshotCatalog('ai/1')
  for (const pet of [...battle.playerA.team, ...battle.playerB.team])
    for (const skill of pet.skills) for (const effect of skill.effects) catalog.registerEffect(effect.id, effect)
  for (const effect of debuff.effects) catalog.registerEffect(effect.id, effect)
  let ready = prompt(battle)
  const running = battle.startBattle()
  await ready
  expect(battle.playerA.selection).not.toBeNull()
  const payload = JSON.parse(JSON.stringify(snapshotBattle(battle, catalog)))
  ready = prompt(battle)
  battle.setSelection(choose(battle, battle.playerB.id))
  await ready
  const nextAi = { ...battle.playerA.selection },
    draw = battle.random()
  battle.abandonPlayer(battle.playerB.id)
  await running
  await battle.cleanup()
  const restored = restoreBattle(payload, catalog)
  battles.push(restored)
  ready = prompt(restored)
  const resumed = restored.resumeBattle()
  restored.setSelection(choose(restored, restored.playerB.id))
  await ready
  expect(restored.playerA.selection).toEqual(nextAi)
  expect(restored.random()).toBe(draw)
  restored.abandonPlayer(restored.playerB.id)
  await resumed
})

it('refuses live phase-bound modifiers and uninitialized timer runtime instead of dropping them', async () => {
  const { ConfigModifier, ConfigModifierType, ConfigDurationType, PhaseType, PhaseScope } =
    await import('@arcadia-eternity/battle/engine')
  const { battle, debuff } = makeScenario()
  battles.push(battle)
  const catalog = new SnapshotCatalog('boundary/1')
  for (const pet of [...battle.playerA.team, ...battle.playerB.team])
    for (const skill of pet.skills) for (const effect of skill.effects) catalog.registerEffect(effect.id, effect)
  for (const effect of debuff.effects) catalog.registerEffect(effect.id, effect)
  const ready = prompt(battle),
    running = battle.startBattle().catch(error => {
      expect(error.message).toBe('Battle cancelled')
    })
  await ready
  battle.configSystem.registerConfig('phase-live', 10)
  const remove = battle.configSystem.addPhaseTypeConfigModifier(
    'phase-live',
    new ConfigModifier(ConfigDurationType.phaseType, 'next-turn', 5, ConfigModifierType.delta, 0),
    { phaseType: PhaseType.Turn, scope: PhaseScope.Next },
  )
  expect(() => snapshotBattle(battle, catalog)).toThrow('phase-bound')
  remove()
  battle.timerManager.updateConfig({ enabled: true })
  expect(() => snapshotBattle(battle, catalog)).toThrow('timer runtime')
  battle.timerManager.updateConfig({ enabled: false })
  expect(snapshotBattle(battle, catalog).format).toBe('arcadia.v1.battle-snapshot')
  await battle.cleanup()
  await running
})

it('uses stable checkpoint identities when class names are minified', async () => {
  const { battle, debuff } = makeScenario()
  battles.push(battle)
  const catalog = new SnapshotCatalog('renamed/1')
  for (const pet of [...battle.playerA.team, ...battle.playerB.team])
    for (const skill of pet.skills) for (const effect of skill.effects) catalog.registerEffect(effect.id, effect)
  for (const effect of debuff.effects) catalog.registerEffect(effect.id, effect)
  const ready = prompt(battle),
    run = battle.startBattle().catch(() => {})
  await ready
  const constructors = [
    battle.phaseManager.getCurrentPhase()!.constructor,
    battle.playerA.activePet.attributeSystem.constructor,
  ]
  const names = constructors.map(ctor => Object.getOwnPropertyDescriptor(ctor, 'name')!)
  try {
    constructors.forEach((ctor, index) =>
      Object.defineProperty(ctor, 'name', { value: `min${index}`, configurable: true }),
    )
    expect(battle.isSnapshotBoundary()).toBe(true)
    const payload = JSON.parse(JSON.stringify(snapshotBattle(battle, catalog)))
    expect(
      payload.nodes.some(
        (node: { kind: string; fields: { type?: string } }) =>
          node.kind === 'attribute' && node.fields.type === 'PetAttributeSystem',
      ),
    ).toBe(true)
    await battle.cleanup()
    await run
    const restored = restoreBattle(payload, catalog)
    battles.push(restored)
    expect(restored.playerA.activePet.stat.atk).toBe(55)
  } finally {
    constructors.forEach((ctor, index) => Object.defineProperty(ctor, 'name', names[index]))
  }
})

it('rejects missing factories and malformed value recipes before publishing a snapshot', async () => {
  const { Modifier, DurationType, derived, describeValue, Signal } = await import('@arcadia-eternity/battle/engine')
  const { battle, debuff } = makeScenario()
  battles.push(battle)
  const catalog = new SnapshotCatalog('factories/1')
  for (const pet of [...battle.playerA.team, ...battle.playerB.team])
    for (const skill of pet.skills) for (const effect of skill.effects) catalog.registerEffect(effect.id, effect)
  for (const effect of debuff.effects) catalog.registerEffect(effect.id, effect)
  const ready = prompt(battle),
    run = battle.startBattle().catch(() => {})
  await ready
  const other = new SnapshotCatalog(catalog.revision).registerValue('custom', () => new Signal(3))
  const value = other.describeValue(
    derived(() => 3),
    'custom',
    null,
  )
  const remove = battle.playerA.activePet.attributeSystem.addModifier(
    'atk',
    new Modifier(DurationType.binding, 'custom-recipe', value, 'delta', 0),
  )
  expect(() => snapshotBattle(battle, catalog)).toThrow('Missing snapshot value factory')
  catalog.registerValue('custom', () => new Signal(3))
  expect(() => snapshotBattle(battle, catalog)).not.toThrow()
  describeValue(value, { type: 'project', input: new Signal(3), operation: 'unknown', operand: 1 })
  expect(() => snapshotBattle(battle, catalog)).toThrow('Invalid snapshot value binding')
  describeValue(value, { type: 'combine', inputs: [3] })
  expect(() => snapshotBattle(battle, catalog)).toThrow('Invalid snapshot value binding')
  remove()
  await battle.cleanup()
  await run
})

it('rejects payloads that reintroduce unsupported timer or phase bindings during restore', async () => {
  const { Modifier, DurationType, ConfigModifier, ConfigModifierType, ConfigDurationType, AttributeSystem } =
    await import('@arcadia-eternity/battle/engine')
  const { battle, debuff } = makeScenario()
  battles.push(battle)
  const catalog = new SnapshotCatalog('tampered-boundary/1')
  for (const pet of [...battle.playerA.team, ...battle.playerB.team])
    for (const skill of pet.skills) for (const effect of skill.effects) catalog.registerEffect(effect.id, effect)
  for (const effect of debuff.effects) catalog.registerEffect(effect.id, effect)
  const ready = prompt(battle),
    run = battle.startBattle().catch(() => {})
  await ready
  battle.playerA.activePet.attributeSystem.addModifier(
    'atk',
    new Modifier(DurationType.binding, 'saved-attribute', 1, 'delta', 0),
  )
  battle.configSystem.registerConfig('saved-config', 10)
  battle.configSystem.addScopedConfigModifier(
    'saved-config',
    new ConfigModifier(ConfigDurationType.binding, 'saved-config', 1, ConfigModifierType.delta, 0),
  )
  const payload = snapshotBattle(battle, catalog)
  await battle.cleanup()
  await run
  const memory = AttributeSystem.getGlobalMemoryStats()
  const timed = JSON.parse(JSON.stringify(payload))
  const root = timed.nodes[timed.root.ref]
  timed.nodes[root.fields.timerConfig.ref].fields.enabled = true
  expect(() => restoreBattle(timed, catalog)).toThrow('enabled timers')
  for (const kind of ['Modifier', 'ConfigModifier']) {
    const forged = JSON.parse(JSON.stringify(payload))
    const modifier = forged.nodes.find(
      (node: { kind: string; fields: { id?: string } }) =>
        node.kind === kind && node.fields.id === (kind === 'Modifier' ? 'saved-attribute' : 'saved-config'),
    )
    modifier.fields.durationType = 'phaseType'
    expect(() => restoreBattle(forged, catalog)).toThrow('phase-bound')
    expect(AttributeSystem.getGlobalMemoryStats()).toEqual(memory)
  }
  const restored = restoreBattle(payload, catalog)
  battles.push(restored)
  expect(restored.playerA.activePet.stat.atk).toBe(56)
  expect(restored.configSystem.get('saved-config')).toBe(11)
})
