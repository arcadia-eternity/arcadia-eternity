import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import {
  addMark,
  removeMark,
  transferMarks,
  AddMarkContext,
  BaseMark,
  BattleMessageType,
  Effect,
  EffectContext,
  EffectTrigger,
  RemoveMarkContext,
  SnapshotCatalog,
  TurnContext,
  restoreBattle,
  setGlobalLogger,
  snapshotBattle,
  type Battle,
  type baseMarkId,
  type effectId,
} from '../../engine'
import { defineEffectState, getEffectState, setEffectState } from '../../engine'
import { markCounters } from '../../authoring'
import { makeScenario } from './scenario'

const battles: Battle[] = []
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})
function fixture() {
  const result = makeScenario(242, undefined, false, undefined, undefined, { enabled: false })
  battles.push(result.battle)
  return result
}
function context(battle: Battle, source: EffectContext<EffectTrigger>['source'] = battle.playerA.activePet.skills[0]) {
  return new EffectContext(new TurnContext(battle), EffectTrigger.TurnEnd, source)
}
const hits = defineEffectState({ id: 'test:hit-count', type: 'number', default: 0 })

it('keeps scalar state in an exact entity scope, isolated across instances and battles', () => {
  const a = fixture(),
    b = fixture(),
    ctx = context(a.battle)
  const other = context(a.battle, a.a.team[1].skills[0])
  setEffectState(ctx, hits, 2)
  expect(getEffectState(ctx, hits)).toBe(2)
  expect(getEffectState(other, hits)).toBe(0)
  expect(getEffectState(context(b.battle), hits)).toBe(0)
  // @ts-expect-error A caller cannot select another skill as its write target.
  expect(() => setEffectState(ctx, other.source, hits, 9)).toThrow(/state/i)
  expect(getEffectState(other, hits)).toBe(0)
  expect(() => setEffectState(context(a.battle, b.a.activePet.skills[0]), hits, 4)).toThrow(/belong/)
})

it('validates values and rejects incompatible declarations of the same state ID', () => {
  const f = fixture(),
    ctx = context(f.battle)
  setEffectState(ctx, hits, 2)
  expect(() => setEffectState(ctx, hits, Infinity)).toThrow(/state/i)
  expect(() => setEffectState(ctx, hits, 'wrong' as never)).toThrow(/state/i)
  expect(() => setEffectState(ctx, hits, (() => 2) as never)).toThrow(/state/i)
  expect(() => defineEffectState({ id: 'test:bad', type: 'number', default: NaN })).toThrow(/state/i)
  expect(Object.isFrozen(hits)).toBe(true)
  expect(() => setEffectState(ctx, hits, ctx as never)).toThrow(/state/i)
  expect(() => defineEffectState({ id: 'unqualified', type: 'number', default: 0 })).toThrow(/ID/)
  const incompatible = defineEffectState({ id: hits.id, type: 'number', default: 1 })
  expect(() => getEffectState(ctx, incompatible)).toThrow(/conflict/i)
  const equivalent = defineEffectState({ id: hits.id, type: 'number', default: 0 })
  expect(getEffectState(ctx, equivalent)).toBe(2)
  const flag = defineEffectState({ id: 'test:used', type: 'boolean', default: false })
  const label = defineEffectState({ id: 'test:stage', type: 'string', default: 'idle' })
  setEffectState(ctx, flag, true)
  setEffectState(ctx, label, 'active')
  expect(getEffectState(ctx, flag)).toBe(true)
  expect(getEffectState(ctx, label)).toBe('active')
})

it('round trips state through a fresh battle snapshot and retains definition conflict checks', async () => {
  const f = fixture(),
    ctx = context(f.battle)
  setEffectState(ctx, hits, 3)
  const catalog = new SnapshotCatalog('state-test')
  for (const pet of [...f.a.team, ...f.b.team])
    for (const skill of pet.skills) for (const effect of skill.effects) catalog.registerEffect(effect.id, effect)
  for (const effect of f.debuff.effects) catalog.registerEffect(effect.id, effect)
  const saved = JSON.parse(JSON.stringify(snapshotBattle(f.battle, catalog, { boundary: 'initial' })))
  await f.battle.cleanup()
  const restored = restoreBattle(saved, catalog)
  battles.push(restored)
  const next = context(restored)
  expect(getEffectState(next, hits)).toBe(3)
  setEffectState(next, hits, 4)
  expect(getEffectState(next, hits)).toBe(4)
  expect(() => getEffectState(next, defineEffectState({ id: hits.id, type: 'number', default: 1 }))).toThrow(
    /conflict/i,
  )
  const invalid = structuredClone(saved)
  for (const node of invalid.nodes)
    for (const [key, value] of Object.entries(node.fields))
      if (value === JSON.stringify(['number', 0])) node.fields[key] = JSON.stringify(['number', 'wrong'])
  await restored.cleanup()
  expect(() => restoreBattle(invalid, catalog)).toThrow(/state/i)
})

it('publishes only opted-in numeric mark state on change without spending stacks', () => {
  const f = fixture()
  const changes: unknown[] = []
  f.battle.registerListener(message => {
    if (message.type === BattleMessageType.MarkUpdate) changes.push(message.data.mark)
  })
  addMark(new AddMarkContext(context(f.battle), f.a.activePet, f.debuff))
  const mark = f.a.activePet.marks.find(mark => mark.base === f.debuff)!
  const ctx = context(f.battle, mark)
  const initial = mark.toMessage()
  setEffectState(ctx, hits, 20)
  expect(mark.toMessage()).toEqual(initial)
  expect(initial).not.toHaveProperty('counters')
  setEffectState(ctx, markCounters.storedDamage, 120)
  setEffectState(ctx, markCounters.storedDamage, 120)
  setEffectState(ctx, markCounters.storedDamage, 0)
  expect(changes).toEqual([
    { ...initial, counters: { storedDamage: 120 } },
    { ...initial, counters: { storedDamage: 0 } },
  ])
  expect(getEffectState(ctx, hits)).toBe(20)
  expect(mark.stack).toBe(initial.stack)
  expect(() => setEffectState(ctx, markCounters.pendingDamage, -1)).toThrow(/counter/)
  expect(() => setEffectState(ctx, markCounters.pendingSpeedDrop, 0.5)).toThrow(/counter/)
  expect(() => setEffectState(context(f.battle), markCounters.storedDamage, 1)).toThrow(/counter/)
  removeMark(new RemoveMarkContext(ctx, mark))
  addMark(new AddMarkContext(context(f.battle), f.a.activePet, f.debuff))
  const replacement = f.a.activePet.marks.find(m => m.base === f.debuff)!
  expect(replacement.toMessage()).not.toHaveProperty('counters')
})

it('releases a destroyed mark scope and does not transfer its state to a replacement instance', () => {
  const f = fixture(),
    ctx = context(f.battle),
    pet = f.a.activePet
  addMark(new AddMarkContext(ctx, pet, f.debuff))
  const mark = pet.marks.find(mark => mark.base === f.debuff)!
  setEffectState(context(f.battle, mark), hits, 3)
  removeMark(new RemoveMarkContext(ctx, mark))
  expect(() => getEffectState(context(f.battle, mark), hits)).toThrow(/belong/)
  expect(f.battle.configSystem.exportSnapshotState().scopedBase.has(mark)).toBe(false)
  addMark(new AddMarkContext(ctx, pet, f.debuff))
  const replacement = pet.marks.find(mark => mark.base === f.debuff)!
  expect(replacement).not.toBe(mark)
  expect(getEffectState(context(f.battle, replacement), hits)).toBe(0)
})

it('makes state available during creation and releases it when creation fails', () => {
  const f = fixture(),
    ctx = context(f.battle),
    pet = f.a.activePet
  const base = new BaseMark(
    'state/created' as baseMarkId,
    [
      new Effect<EffectTrigger>(
        'state/initialize' as effectId,
        [EffectTrigger.OnMarkCreated],
        frame => {
          expect(getEffectState(frame, hits)).toBe(0)
          setEffectState(frame, hits, 5)
        },
        0,
      ),
    ],
    f.debuff.config,
  )
  addMark(new AddMarkContext(ctx, pet, base))
  expect(
    getEffectState(
      context(
        f.battle,
        pet.marks.find(mark => mark.base === base)!,
      ),
      hits,
    ),
  ).toBe(5)
  const failing = new BaseMark(
    'state/failed' as baseMarkId,
    [
      new Effect<EffectTrigger>(
        'state/initialize-failure' as effectId,
        [EffectTrigger.OnMarkCreated],
        frame => {
          setEffectState(frame, hits, 9)
        },
        0,
      ),
    ],
    f.debuff.config,
  )
  const mark = failing.createInstance()
  vi.spyOn(failing, 'createInstance').mockReturnValue(mark)
  const apply = f.battle.applyEffects.bind(f.battle)
  const spy = vi.spyOn(f.battle, 'applyEffects').mockImplementation((parent, trigger, ...sources) => {
    if (trigger === EffectTrigger.OnAnyMarkAdded) throw new Error('creation failed')
    return apply(parent, trigger, ...sources)
  })
  try {
    expect(() => addMark(new AddMarkContext(ctx, pet, failing))).toThrow('creation failed')
    expect(f.battle.configSystem.exportSnapshotState().scopedBase.has(mark)).toBe(false)
  } finally {
    spy.mockRestore()
  }
})

it('keeps state on direct transfer and releases the absorbed instance on merge', () => {
  const f = fixture(),
    ctx = context(f.battle),
    source = f.a.activePet,
    next = f.a.team[1],
    target = f.b.activePet
  addMark(new AddMarkContext(ctx, source, f.debuff))
  addMark(new AddMarkContext(ctx, target, f.debuff))
  const incoming = source.marks.find(mark => mark.base === f.debuff)!,
    existing = target.marks.find(mark => mark.base === f.debuff)!
  const incomingContext = context(f.battle, incoming)
  const existingContext = context(f.battle, existing)
  setEffectState(incomingContext, hits, 3)
  setEffectState(existingContext, hits, 7)
  transferMarks(ctx, next, incoming)
  expect(getEffectState(incomingContext, hits)).toBe(3)
  expect(next.marks).toContain(incoming)
  transferMarks(ctx, target, incoming)
  expect(getEffectState(existingContext, hits)).toBe(7)
  expect(() => getEffectState(incomingContext, hits)).toThrow(/belong/)
  expect(f.battle.configSystem.exportSnapshotState().scopedBase.has(incoming)).toBe(false)
})

// Compile-time author contract: the scalar tag determines both default and write type.
function stateTypeContract(ctx: EffectContext<EffectTrigger>) {
  // @ts-expect-error A numeric field cannot have a string default.
  defineEffectState({ id: 'test:type', type: 'number', default: 'wrong' })
  // @ts-expect-error A numeric field cannot receive a boolean.
  setEffectState(ctx, hits, true)
  const value: number = getEffectState(ctx, hits)
  void value
}
void stateTypeContract
