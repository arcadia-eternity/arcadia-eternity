import { applyEffect } from '../../src/engine/phase/effectExecution'
import { attributeModifierPoints, stageDelta } from '@arcadia-eternity/battle/authoring'
import { afterEach, beforeAll, expect, it } from 'vitest'
import {
  addMark,
  effectAuthoring,
  AddMarkContext,
  BaseMark,
  EffectContext,
  EffectTrigger,
  TurnContext,
  setGlobalLogger,
  type Battle,
  type baseMarkId,
} from '@arcadia-eternity/battle/engine'
import { makeScenario } from './scenario'
const { compileEffect, defineEffect, defineEffects, numberParam, booleanParam, targets, ops } = effectAuthoring
const battles: Battle[] = []
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})
function fixture() {
  const f = makeScenario()
  battles.push(f.battle)
  return f
}
it('compiles an immutable effect group using its keys as effect IDs', () => {
  const triggers: (EffectTrigger.TurnStart | EffectTrigger.TurnEnd)[] = [EffectTrigger.TurnStart]
  const group = defineEffects({
    start: { triggers, apply() {} },
    end: { triggers: [EffectTrigger.TurnEnd], apply() {} },
  })
  triggers.push(EffectTrigger.TurnEnd)

  expect(group.start.id).toBe('start')
  expect(group.end.id).toBe('end')
  expect(group.start.triggers).toEqual([EffectTrigger.TurnStart])
  expect(Object.keys(group)).toEqual(['start', 'end'])
  expect(Object.isFrozen(group)).toBe(true)
  expect(Object.isFrozen(group.start)).toBe(true)
})
it('indexes both branches and paid actions without running queries or changing nested targets', () => {
  const { actions, contexts, hasOperation, operationsOf } = effectAuthoring
  const shared = ops.heal(10)
  const effect = compileEffect({
    id: 'operations',
    triggers: [EffectTrigger.TurnStart],
    operations: [{ operation: 'heal', target: 'self' }],
    apply: actions.sequence(
      targets.ownerPet.apply(shared),
      actions.choose(
        () => {
          throw new Error('condition must not run')
        },
        targets.opponentMarks.byMarkId('orb').apply(ops.consumeStacks(1, targets.ownerPet.apply(ops.addRage(5)))),
        targets.opponentActive.apply(shared),
      ),
      contexts.skillUse.apply(ops.setSureHit()),
    ),
  })
  expect(operationsOf(effect)).toEqual([
    { effectId: 'operations', operation: 'heal', target: 'self' },
    { effectId: 'operations', operation: 'consumeStacks', target: 'opponent' },
    { effectId: 'operations', operation: 'addRage', target: 'self' },
    { effectId: 'operations', operation: 'heal', target: 'opponent' },
    { effectId: 'operations', operation: 'setSureHit' },
  ])
  expect(hasOperation('setSureHit')(effect)).toBe(true)
  expect(hasOperation({ operation: 'setSureHit', target: 'self' })(effect)).toBe(false)
  expect(operationsOf(effect, 'heal')).toHaveLength(2)
  expect(operationsOf(effect, { operation: 'consumeStacks', target: 'self' })).toEqual([])
})

it('indexes distinct stage changes and declared branches without evaluating the battle', () => {
  const { actions, values, hasOperation, operationsOf } = effectAuthoring
  const effect = compileEffect({
    id: 'stage-options',
    triggers: [EffectTrigger.TurnStart],
    apply: actions.sequence(
      targets.ownerPet.apply(
        ops.changeStatStage(
          'def',
          values.choose<1 | -1>(
            () => {
              throw Error('queried a condition')
            },
            1,
            -1,
          ),
        ),
      ),
      targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
      targets.ownerPet.apply(ops.changeStatStage('atk', 2)),
      targets.ownerPet.apply(
        ops.changeStatStage('spe', targets.ownerPet.select(pet => stageDelta(pet.currentHp)).first()),
      ),
    ),
  })
  const query = { operation: 'changeStatStage', target: 'self' } as const
  expect(operationsOf(effect, query).map(row => [row.stat, row.direction])).toEqual([
    ['def', 'up'],
    ['def', 'down'],
    ['atk', 'up'],
    ['spe', undefined],
  ])
  expect(hasOperation({ ...query, stat: 'atk', direction: 'down' })(effect)).toBe(false)
  expect(hasOperation({ ...query, stat: 'spe', direction: 'up' })(effect)).toBe(false)
  expect(() => hasOperation({ ...query, stat: 'hp' as never })).toThrow(/operation/)
  expect(() => hasOperation({ ...query, direction: 'sideways' as never })).toThrow(/operation/)
  expect(() => hasOperation({ operation: 'heal', stat: 'def' } as never)).toThrow(/operation/)
})

it('uses the recipient’s maximum and missing HP and skips damage-based operations without a result', () => {
  const { battle, a: owner } = fixture()
  const { actions, operationsOf, parametersOf } = effectAuthoring
  const effect = compileEffect({
    id: 'percentage-healing',
    triggers: [EffectTrigger.TurnStart],
    apply: actions.sequence(
      targets.ownerPet.apply(ops.healByMaxHp(12.5)),
      targets.ownerPet.apply(ops.healByLostHp(50)),
      targets.ownerPet.apply(ops.lifesteal(25)),
      targets.ownerPet.apply(ops.reflectDamage(150)),
    ),
  })
  const pet = owner.activePet
  pet.currentHp = 10
  const source = pet.skills[0]
  source.effects.splice(0, source.effects.length, effect)
  effectAuthoring.effectParameters(effect).install(battle.configSystem)
  expect(operationsOf(source, 'heal')).toHaveLength(1)
  expect(operationsOf(source, 'dealDamage')).toHaveLength(1)
  expect(parametersOf(source, { role: 'healMaxHpPercent' })[0]?.defaultValue).toBe(12.5)
  expect(parametersOf(source, { role: 'healLostHpPercent' })[0]?.defaultValue).toBe(50)
  expect(parametersOf(source, { role: 'reflectDamagePercent' })[0]?.defaultValue).toBe(150)
  battle.applyEffects(new TurnContext(battle), EffectTrigger.TurnStart, source)
  const afterFirstHeal = 10 + Math.floor(pet.stat.maxHp / 8)
  expect(pet.currentHp).toBe(afterFirstHeal + Math.floor((pet.stat.maxHp - afterFirstHeal) / 2))
})

it('discovers custom action inputs without executing unchosen actions or mutating shared callbacks', () => {
  const { battle, a: owner } = fixture()
  const { actions, operationsOf, parametersOf } = effectAuthoring
  const heal = targets.ownerPet.apply(ops.heal(10))
  const addRage = targets.ownerPet.apply(ops.addRage(7))
  const apply = actions.custom([heal, addRage], heal)
  const group = defineEffects({
    custom: { triggers: [EffectTrigger.TurnStart], apply },
    original: { triggers: [EffectTrigger.TurnStart], apply: heal },
  })
  expect(operationsOf(group.custom).map(row => row.operation)).toEqual(['heal', 'addRage'])
  expect(operationsOf(group.original).map(row => row.operation)).toEqual(['heal'])
  effectAuthoring.effectParameters(group.custom).install(battle.configSystem)
  const pet = owner.activePet
  const rage = pet.currentRage
  pet.currentHp = 10
  const source = pet.skills[0]
  source.effects.splice(0, source.effects.length, group.custom)
  expect(parametersOf(source, { role: 'rageGain' })).toHaveLength(1)
  battle.applyEffects(new TurnContext(battle), EffectTrigger.TurnStart, source)
  expect(pet.currentHp).toBe(20)
  expect(pet.currentRage).toBe(rage)
})

it('snapshots custom operation declarations and rejects unknown operations and targets', () => {
  const { operationsOf, hasOperation } = effectAuthoring
  const declaration: { operation: 'heal'; target: 'self' | 'opponent' } = { operation: 'heal', target: 'self' }
  const definition = defineEffect({
    id: 'custom',
    triggers: [EffectTrigger.TurnStart],
    operations: [declaration, 'addRage'],
    apply() {
      throw new Error('action must not run')
    },
  })
  const predicate = hasOperation(declaration)
  declaration.target = 'opponent'
  const effect = compileEffect(definition)
  expect(predicate(effect)).toBe(true)
  expect(operationsOf(effect)).toEqual([
    { effectId: 'custom', operation: 'heal', target: 'self' },
    { effectId: 'custom', operation: 'addRage' },
  ])
  expect(Object.isFrozen(operationsOf(effect)[0])).toBe(true)
  expect(() => compileEffect({ ...definition, operations: ['unknown' as never] })).toThrow(/operation/)
  expect(() => hasOperation({ operation: 'heal', target: 'unknown' as never })).toThrow(/target/)
  expect(() => ops.addSkillModifier({ hasOperation: 'unknown' as never }, 'power', 'delta', 5)).toThrow(/operation/)
})

it('snapshots declaration defaults and parameter tables before compilation', () => {
  const f = fixture()
  const numberOptions = { default: 10 },
    booleanOptions = { default: true }
  const params = { amount: numberParam(numberOptions), enabled: booleanParam(booleanOptions) }
  const observed: unknown[] = []
  const definition = defineEffect({
    id: 'parameter-snapshot',
    triggers: [EffectTrigger.TurnStart],
    parameters: params,
    apply(ctx, p) {
      observed.push(ctx.read(p.amount), ctx.read(p.enabled))
    },
  })
  params.amount = numberParam({ default: 50 })
  numberOptions.default = Infinity
  booleanOptions.default = false
  const effect = compileEffect(definition)
  effectAuthoring.effectParameters(effect).install(f.battle.configSystem)
  const source = f.a.activePet.skills[0]
  source.effects.splice(0, source.effects.length, effect)
  f.battle.applyEffects(new TurnContext(f.battle), EffectTrigger.TurnStart, source)
  expect(observed).toEqual([10, true])
})
it.each(['heal', 'stage', 'assign', 'consume', 'add-stacks'] as const)(
  'rejects cross-battle %s without mutating either battle',
  kind => {
    const f = fixture(),
      other = fixture()
    const target = other.a.activePet
    target.currentHp = 10
    const source = f.a.activePet.skills[0]
    const base = new BaseMark('foreign-mark' as baseMarkId, [], { ...other.debuff.config, maxStacks: 3 })
    const setup = new EffectContext(new TurnContext(other.battle), EffectTrigger.TurnStart, target.skills[0])
    addMark(new AddMarkContext(setup, target, base, 2))
    const mark = target.marks.find(m => m.base === base)!
    const selected = targets.ownerPet.select(() => target)
    const action =
      kind === 'heal'
        ? selected.apply(ops.heal(5))
        : kind === 'stage'
          ? selected.apply(ops.changeStatStage('def', 1))
          : kind === 'assign'
            ? selected.property('currentHp').apply(ops.assign(5))
            : targets.ownerPet.select(() => mark).apply(kind === 'consume' ? ops.consumeStacks(1) : ops.addStacks(1))
    const effect = compileEffect(
      defineEffect({ id: 'cross-battle', triggers: [EffectTrigger.TurnStart], apply: action }),
    )
    const context = new EffectContext(new TurnContext(f.battle), EffectTrigger.TurnStart, source, effect)
    const before = target.stat.def
    expect(() => f.battle.executionBudget.run(f.battle.currentTurn, () => applyEffect(effect, context))).toThrow(
      'Cross-battle',
    )
    expect(target.currentHp).toBe(10)
    expect(target.stat.def).toBe(before)
    expect(mark.stack).toBe(2)
  },
)

it('snapshots binding operation and per-step capture options', () => {
  const f = fixture()
  const pet = f.a.activePet
  pet.attributeSystem.updateBaseValue('spe', 300)
  f.b.activePet.attributeSystem.updateBaseValue('def', 40)
  const step: { key: string; scope: 'binding' | 'input' } = { key: 'def', scope: 'input' }
  const plan = targets.opponentActive
    .first()
    .follow({ key: 'opponent' })
    .attribute('def')
    .capture(step)
    .map(attributeModifierPoints)
  const options = {
    key: 'speed',
    attribute: 'spe' as const,
    operation: 'delta' as 'delta' | 'override',
    value: plan,
    lifetime: 'sourceMark' as const,
    missing: 'detach' as const,
  }
  const effect = compileEffect(
    defineEffect({
      id: 'binding-options',
      triggers: [EffectTrigger.OnMarkCreated],
      apply: targets.ownerPet.apply(ops.bindAttribute(options)),
    }),
  )
  options.operation = 'override'
  step.scope = 'binding'
  step.key = 'mutated'
  const base = new BaseMark('binding-source' as baseMarkId, [effect], f.debuff.config)
  const context = new EffectContext(new TurnContext(f.battle), EffectTrigger.TurnStart, pet.skills[0])
  addMark(new AddMarkContext(context, pet, base))
  expect(pet.stat.spe).toBe(340)
  f.b.team[1].attributeSystem.updateBaseValue('def', 80)
  f.b.activePet = f.b.team[1]
  expect(pet.stat.spe).toBe(380)
})
