import { afterEach, beforeAll, expect, it } from 'vitest'
import {
  addMark,
  AddMarkContext,
  BaseMark,
  defineNativeEffect,
  DurationType,
  EffectContext,
  EffectTrigger,
  effectAuthoring,
  MarkUpdatePhase,
  Modifier,
  setGlobalLogger,
  StackStrategy,
  StatTypeWithoutHp,
  TurnContext,
  type Battle,
  type baseMarkId,
  type effectId,
} from '@arcadia-eternity/battle/engine'
import { addStatStage } from '../../src/engine/phase/AddMarkPhase'
import { addMarkStacks } from '../../src/engine/phase/MarkStackPhase'
import { transferMarks } from '../../src/engine/phase/MarkTransferPhase'
import { makeScenario } from './scenario'

const battles: Battle[] = []
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

function fixture() {
  const { battle, a, b, debuff } = makeScenario()
  battles.push(battle)
  const turn = new TurnContext(battle)
  const skill = a.activePet.skills[0]
  const effect = new EffectContext(turn, EffectTrigger.TurnStart, skill)
  const config = { ...debuff.config, maxStacks: 5, stackable: true, stackStrategy: StackStrategy.extend }
  return { battle, turn, skill, effect, config, owner: a.activePet, opponent: b.activePet }
}

it.each([1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1])('rejects invalid configured counts (%s)', count => {
  const { effect, config, owner } = fixture()
  const id = 'fixture/invalid-count' as baseMarkId
  expect(() => new BaseMark(id, [], { ...config, duration: count })).toThrow(/Base mark duration.*safe integer/)
  expect(() => new BaseMark(id, [], { ...config, maxStacks: count })).toThrow(/Base mark maxStacks.*safe integer/)
  const base = new BaseMark(id, [], config)
  expect(() => new AddMarkContext(effect, owner, base, count)).toThrow(/Mark application stack.*safe integer/)
  expect(() => base.createInstance({ duration: count })).toThrow(/Mark duration.*safe integer/)
})

it('rejects a fractional pre-add proposal before removing a mutex mark or allocating a mark ID', () => {
  const { battle, skill, effect, config, owner } = fixture()
  const existing = new BaseMark('fixture/existing' as baseMarkId, [], { ...config, mutexGroup: 'count-test' })
  const incoming = new BaseMark('fixture/incoming' as baseMarkId, [], { ...config, mutexGroup: 'count-test' })
  addMark(new AddMarkContext(effect, owner, existing, 1))
  const mark = owner.marks.find(entry => entry.base === existing)!
  const sequence = Reflect.get(battle, 'eventSequence')
  const seen: number[] = []
  skill.effects.push(
    defineNativeEffect({
      id: 'fixture/fractional-duration' as effectId,
      triggers: [EffectTrigger.OnBeforeAddMark],
      priority: 1,
      apply({ parent }) {
        parent.duration = 0.5
      },
    }),
    defineNativeEffect({
      id: 'fixture/read-duration' as effectId,
      triggers: [EffectTrigger.OnBeforeAddMark],
      apply({ parent }) {
        seen.push(parent.duration)
      },
    }),
  )

  expect(() => addMark(new AddMarkContext(effect, owner, incoming, 1))).toThrow(/Mark duration.*safe integer/)
  expect(owner.marks).toContain(mark)
  expect(mark.isActive).toBe(true)
  expect(Reflect.get(battle, 'eventSequence')).toBe(sequence)
  expect(seen).toEqual([config.duration])
})

it('rejects a fractional stack hook without changing either mark during transfer', () => {
  const { skill, effect, config, owner, opponent } = fixture()
  const base = new BaseMark('fixture/transfer' as baseMarkId, [], config)
  addMark(new AddMarkContext(effect, owner, base, 2))
  addMark(new AddMarkContext(effect, opponent, base, 1))
  const source = owner.marks.find(entry => entry.base === base)!
  const target = opponent.marks.find(entry => entry.base === base)!
  const seen: number[] = []
  skill.effects.push(
    defineNativeEffect({
      id: 'fixture/fractional-stack' as effectId,
      triggers: [EffectTrigger.OnStackBefore],
      priority: 1,
      apply({ parent }) {
        parent.updateStacksAfter(1.5)
      },
    }),
    defineNativeEffect({
      id: 'fixture/read-stacks' as effectId,
      triggers: [EffectTrigger.OnStackBefore],
      apply({ parent }) {
        seen.push(parent.stacksAfter)
      },
    }),
  )

  expect(() => transferMarks(effect, opponent, source)).toThrow(/Stack hook mark stack.*safe integer/)
  expect(owner.marks).toContain(source)
  expect(source.owner).toBe(owner)
  expect(source.stack).toBe(2)
  expect(target.stack).toBe(1)
  expect(target.duration).toBe(config.duration)
  expect(seen).toEqual([3])
})

it.each(['stack', 'duration'] as const)(
  'preserves both marks when the destination %s chain rejects a transfer',
  key => {
    const { effect, config, owner, opponent } = fixture()
    const base = new BaseMark('fixture/modified-transfer' as baseMarkId, [], config)
    addMark(new AddMarkContext(effect, owner, base, 1, 1))
    addMark(new AddMarkContext(effect, opponent, base, 4, 5))
    const source = owner.marks.find(mark => mark.base === base)!
    const destination = opponent.marks.find(mark => mark.base === base)!
    destination.attributeSystem.addModifier(
      key,
      new Modifier(DurationType.binding, 'fixture/reduce-count', key === 'stack' ? -3 : -4, 'delta', 0),
    )
    expect(destination[key]).toBe(1)
    const ownerMarks = [...owner.marks]
    const opponentMarks = [...opponent.marks]
    const sourceBases = source.attributeSystem.exportSnapshotState().base
    const destinationBases = destination.attributeSystem.exportSnapshotState().base
    const destinationCounts = [destination.stack, destination.duration]

    expect(() => transferMarks(effect, opponent, source)).toThrow(`Attribute '${key}' is below its minimum count`)
    expect(owner.marks).toEqual(ownerMarks)
    expect(opponent.marks).toEqual(opponentMarks)
    expect(source.owner).toBe(owner)
    expect(destination.owner).toBe(opponent)
    expect(source.attributeSystem.exportSnapshotState().base).toEqual(sourceBases)
    expect(destination.attributeSystem.exportSnapshotState().base).toEqual(destinationBases)
    expect([source.stack, source.duration]).toEqual([1, 1])
    expect([destination.stack, destination.duration]).toEqual(destinationCounts)
  },
)

it('keeps -1 through extension and ticking and applies signed integer stack deltas', () => {
  const { battle, turn, effect, config, owner } = fixture()
  const base = new BaseMark('fixture/infinite-duration' as baseMarkId, [], { ...config, duration: -1 })
  addMark(new AddMarkContext(effect, owner, base, 2))
  addMark(new AddMarkContext(effect, owner, base, 1, 2))
  const mark = owner.marks.find(entry => entry.base === base)!
  expect(mark.duration).toBe(-1)
  expect(mark.stack).toBe(3)
  expect(() => addMarkStacks(mark, -0.5)).toThrow(/Mark stack delta.*safe integer/)
  expect(mark.stack).toBe(3)
  addMarkStacks(mark, -2)
  expect(mark.stack).toBe(1)
  battle.phaseManager.run(new MarkUpdatePhase(battle, turn, mark))
  expect(mark.duration).toBe(-1)
  expect(mark.isActive).toBe(true)
})

it('reads a negative stat stage as a positive stack count through the SDK', () => {
  const { battle, turn, skill, effect, owner } = fixture()
  const { compileEffect, defineEffect, targets } = effectAuthoring
  const stack = targets.ownerMarks
    .where(mark => mark.baseId === 'stat_stage_atk_down')
    .first()
    .attribute('stack')
  const observed: Array<number | undefined> = []
  skill.effects.push(
    compileEffect(
      defineEffect({
        id: 'fixture/read-stage-stack',
        triggers: [EffectTrigger.TurnStart],
        apply(ctx) {
          observed.push(ctx.read(stack))
        },
      }),
    ),
  )

  addStatStage(effect, owner, StatTypeWithoutHp.atk, -3)
  battle.applyEffects(turn, EffectTrigger.TurnStart, skill)
  addStatStage(effect, owner, StatTypeWithoutHp.atk, 1)
  battle.applyEffects(turn, EffectTrigger.TurnStart, skill)
  expect(observed).toEqual([3, 2])
})
