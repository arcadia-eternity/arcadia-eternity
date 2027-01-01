import {
  Element,
  Nature,
  floorBattleInteger,
  individualValueSpread,
  type petId,
  type speciesId,
} from '@arcadia-eternity/const'
import {
  AttributeModifierInvariantError,
  AttributeSystem,
  DurationType,
  Modifier,
  ModifierHelpers,
  Pet,
  Signal,
  TurnContext,
  UseSkillContext,
  executeTurnOperation,
  type Battle,
  type LevelAttributes,
} from '@arcadia-eternity/battle/engine'
import { afterEach, expect, it } from 'vitest'
import { makeScenario } from './scenario'

const battles: Battle[] = []
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

function fixture() {
  const result = makeScenario()
  battles.push(result.battle)
  return result
}

it('preserves fractions below a floor boundary and resolves 50 at a 66% stage to 33', () => {
  const justBelow33 = 33 - 2 ** -47
  expect(floorBattleInteger(justBelow33)).toBe(32)
  expect(floorBattleInteger(-1 - Number.EPSILON)).toBe(-2)
  expect(floorBattleInteger(50 * 0.66)).toBe(33)

  const { a } = fixture()
  const attributes = a.activePet.attributeSystem
  attributes.updateBaseValue('atk', 50)
  const remove = attributes.addModifier('atk', new Modifier(DurationType.binding, 'two-thirds', -34, 'percent', 0))
  expect(a.activePet.stat.atk).toBe(33)
  remove()
  const removeBelow = attributes.addModifier(
    'atk',
    new Modifier(DurationType.binding, 'below', -34 - 2 ** -46, 'percent', 0),
  )
  expect(a.activePet.stat.atk).toBe(32)
  removeBelow()
  attributes.updateBaseValue('atk', Number.MAX_SAFE_INTEGER - 1)
  const removeUnchanged = attributes.addModifier(
    'atk',
    new Modifier(DurationType.binding, 'unchanged', 0, 'percent', 0),
  )
  expect(a.activePet.stat.atk).toBe(Number.MAX_SAFE_INTEGER - 1)
  removeUnchanged()
  attributes.updateBaseValue('atk', Number.MAX_SAFE_INTEGER)
  const removeLarge = attributes.addModifier('atk', new Modifier(DurationType.binding, 'large', -67, 'percent', 0))
  expect(a.activePet.stat.atk).toBe(2_972_375_754_064_527)
  removeLarge()
  attributes.updateBaseValue('atk', 125)
  attributes.addModifier('atk', new Modifier(DurationType.binding, 'fractional-negative', -94.4, 'percent', 0))
  expect(a.activePet.stat.atk).toBe(7)
})

it('resolves each mark modifier link and keeps signed stages and permanent duration', () => {
  const { battle, debuff } = fixture()
  const instance = debuff.createInstance({ stack: 5, duration: -1 })
  instance.registerBattle(battle)
  const mark = instance.attributeSystem
  mark.addModifier('stack', new Modifier(DurationType.binding, 'halve', -50, 'percent', 2))
  mark.addModifier('stack', new Modifier(DurationType.binding, 'double', 100, 'percent', 1))
  expect(instance.stack).toBe(4)

  expect(() => mark.addModifier('stack', new Modifier(DurationType.binding, 'negative', -5, 'delta', 0))).toThrow(
    AttributeModifierInvariantError,
  )
  const fractional = new Signal(0.5)
  expect(() =>
    mark.addModifier('stack', new Modifier(DurationType.binding, 'fractional', fractional, 'override', 0)),
  ).toThrow(AttributeModifierInvariantError)
  expect(instance.stack).toBe(4)

  mark.addModifier('duration', new Modifier(DurationType.binding, 'extend', 3, 'delta', 2))
  mark.addModifier('duration', new Modifier(DurationType.binding, 'minimum', 0, 'clampMin', 1))
  expect(instance.duration).toBe(-1)
  mark.addModifier('duration', new Modifier(DurationType.binding, 'set-turns', 2, 'override', 0))
  expect(instance.duration).toBe(2)

  const stage = new AttributeSystem<LevelAttributes>(undefined, 'stage')
  stage.setBattleId(battle.id)
  stage.registerBaseAttribute('level', -3)
  stage.addModifier('level', new Modifier(DurationType.binding, 'halve', -50, 'percent', 2))
  stage.addModifier('level', new Modifier(DurationType.binding, 'double', 100, 'percent', 1))
  expect(stage.getCurrentValue('level')).toBe(-4)
})

it('finalizes training stats and explicit max HP before battle starts', () => {
  const pet = new Pet(
    'Fixture',
    'fixture/trained' as petId,
    {
      id: 'fixture/trained' as speciesId,
      num: 0,
      element: Element.Normal,
      baseStats: individualValueSpread(73),
      genderRatio: null,
      heightRange: [1.1, 1.2],
      weightRange: [2.1, 2.2],
    },
    100,
    individualValueSpread(3),
    individualValueSpread(0),
    Nature.Adamant,
    [],
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    249,
  )
  expect(pet.calculateStats()).toMatchObject({ atk: 166, maxHp: 249, height: 1.2, weight: 2.2 })

  const decimalNature = new Pet(
    'Fixture',
    'fixture/decimal-nature' as petId,
    { ...pet.originalSpecies, baseStats: individualValueSpread(42.5) },
    100,
    individualValueSpread(0),
    individualValueSpread(0),
    pet.nature,
    [],
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    individualValueSpread(0.7),
  )
  expect(decimalNature.calculateStats().atk).toBe(63)
})

it('resolves every effective link and preserves fractional probability and measurement links', () => {
  const { a } = fixture()
  const pet = a.activePet
  const attributes = pet.attributeSystem
  attributes.updateBaseValue('atk', 101)
  attributes.addModifier('atk', new Modifier(DurationType.binding, 'cut', -50, 'percent', 2))
  attributes.addModifier('atk', new Modifier(DurationType.binding, 'double', 100, 'percent', 1))
  expect(pet.actualStat.atk).toBe(100)
  const remove = attributes.addModifier('atk', new Modifier(DurationType.binding, 'exact-cut', -71, 'percent', 0))
  expect(attributes.getAttribute$('atk').value).toBe(29)
  remove()
  attributes.addModifier('atk', new Modifier(DurationType.binding, 'extreme-cut', -93, 'percent', 0))
  expect(attributes.getAttribute$('atk').value).toBe(7)

  attributes.updateBaseValue('accuracy', 99.5)
  attributes.addModifier('accuracy', new Modifier(DurationType.binding, 'accuracy', 0.25, 'delta', 0))
  attributes.addModifier('weight', new Modifier(DurationType.binding, 'weight', 0.25, 'delta', 0))
  expect(pet.actualStat).toMatchObject({ accuracy: 99.75, weight: 1.25 })
})

it('rejects invalid operands and intermediate overflow before a later clamp or override can hide them', () => {
  const { a } = fixture()
  const attributes = a.activePet.attributeSystem
  attributes.addModifier('atk', new Modifier(DurationType.binding, 'later', 120, 'clampMax', 0))
  // Programmatic inputs can reach the engine with types that only runtime can verify.
  const invalidOperands: unknown[] = [0.5, Infinity, '5', Number.MAX_SAFE_INTEGER + 1]
  for (const raw of invalidOperands)
    expect(() =>
      attributes.addModifier('atk', new Modifier(DurationType.binding, 'invalid', raw as number, 'delta', 1)),
    ).toThrow(AttributeModifierInvariantError)

  expect(() => attributes.addModifier('atk', ModifierHelpers.createClamp('bounds', 0, Number.NaN))).toThrow(
    AttributeModifierInvariantError,
  )

  const before = attributes.getCurrentValue('atk')
  expect(() =>
    attributes.addModifier('atk', new Modifier(DurationType.binding, 'overflow', Number.MAX_SAFE_INTEGER, 'delta', 1)),
  ).toThrow(AttributeModifierInvariantError)
  expect(() => attributes.updateBaseValue('atk', Infinity)).toThrow(AttributeModifierInvariantError)
  expect(attributes.getCurrentValue('atk')).toBe(before)
  expect(attributes.getModifierInfo().atk?.count).toBe(1)
})

it('surfaces dynamic invalid links, publishes no invalid values, and recovers on valid input', () => {
  const { a } = fixture()
  const attributes = a.activePet.attributeSystem
  const delta = new Signal(1)
  attributes.addModifier('atk', new Modifier(DurationType.binding, 'dynamic', delta, 'delta', 1))
  attributes.addModifier('atk', new Modifier(DurationType.binding, 'later', 120, 'clampMax', 0))
  const observed: unknown[] = []
  const subscription = attributes.getAttribute$('atk').subscribe(value => observed.push(value))
  expect(() => delta.next(0.5)).toThrow(AttributeModifierInvariantError)
  expect(() => attributes.getCurrentValue('atk')).toThrow(AttributeModifierInvariantError)
  expect(() => delta.next(Number.MAX_SAFE_INTEGER)).toThrow(AttributeModifierInvariantError)
  expect(() => attributes.getAttribute$('atk').value).toThrow(AttributeModifierInvariantError)
  expect(attributes.getCurrentFallbackValue('atk')).toBe(56)
  delta.next(3)
  expect(observed).toEqual([56, 58])
  subscription.unsubscribe()
})

it('samples discrete skill values and balances and keeps turn order stable on a finalized speed tie', () => {
  const { battle, a, b } = fixture()
  for (const player of [a, b]) {
    const pet = player.activePet
    pet.attributeSystem.updateBaseValue('spe', 166)
    pet.attributeSystem.addModifier(
      'spe',
      new Modifier(DurationType.binding, 'speed', player === a ? 0.1 : 0.5, 'percent', 0),
    )
    expect(pet.actualStat.spe).toBe(166)
    const skill = pet.skills[0]!
    skill.effects.splice(0)
    skill.power = 1.9
    skill.rage = 2.9
    skill.priority = -0.1
    skill.accuracy = 99.5
    pet.currentHp = 100.75
    player.currentRage = 10.75
    expect([pet.currentHp, player.currentRage, skill.power, skill.rage, skill.priority, skill.accuracy]).toEqual([
      100, 10, 1, 2, -1, 99.5,
    ])
    player.selection = { type: 'use-skill', player: player.id, skill: skill.id, target: skill.target }
  }
  const turn = new TurnContext(battle)
  executeTurnOperation(turn, battle)
  expect(
    turn.appledContexts.filter(context => context instanceof UseSkillContext).map(context => context.origin),
  ).toEqual([a, b])
})

it('keeps full flat penalties in ordinary low-level battles', () => {
  const { a } = fixture()
  const pet = a.activePet
  expect(pet.level).toBe(50)
  pet.attributeSystem.updateBaseValue('atk', 100)
  pet.attributeSystem.addModifier('atk', new Modifier(DurationType.binding, 'loss', -50, 'delta', 0))
  expect(pet.stat.atk).toBe(50)
})
