import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import {
  compileEffect,
  contexts,
  damageFraction,
  damagePoints,
  operationsOf,
  ops,
  selectFrom,
  values,
} from '@arcadia-eternity/content-sdk'
import {
  AttackTargetOpinion,
  BaseMark,
  BaseSkill,
  Category,
  createBattle,
  DamageContext,
  DamageType,
  dealDamage,
  effectAuthoring,
  EffectTrigger,
  Element,
  Nature,
  Pet,
  Player,
  StackStrategy,
  TurnContext,
  UseSkillContext,
} from '@arcadia-eternity/battle/engine'

test('the installed Content SDK checks point and fraction inputs for both import styles', () => {
  const file = fileURLToPath(new URL('./damage-prevention.effect.ts', import.meta.url))
  const source = `
import { damageFraction, damagePoints, ops, selectFrom, targets, values, type DamageFraction, type DamagePoints, type EffectModuleContext } from '@arcadia-eternity/content-sdk'

declare const raw: number
declare const mixed: 2 | -1 | 0.5
declare const valid: 0 | 3 | DamagePoints
declare const partlyValidated: DamagePoints | -1
declare const validFraction: 0 | 0.5 | 1e-7 | DamageFraction
declare const invalidFraction: DamageFraction | 1.5
declare const wrongBrand: 1 & DamagePoints
declare const branch: boolean
declare const moduleContext: EffectModuleContext
enum NumericEnum { Half = 0.5 }
const enumRatio: NumericEnum = raw

const rawValue = values.randomInt(0, 10)
const checkedValue = rawValue.map(damagePoints)
const optionalCheckedValue = targets.ownerPet.first().map(pet => damagePoints(pet.currentHp))
const literalValue = rawValue.map(roll => roll > 5 ? 2 as const : 4 as const)
const mixedValue = rawValue.map(() => mixed)

ops.preventDamagePoints(0)
ops.preventDamagePoints(17, 'all')
ops.preventDamagePoints(valid)
ops.preventDamagePoints(damagePoints(raw))
ops.preventDamagePoints(checkedValue)
ops.preventDamagePoints(optionalCheckedValue)
ops.preventDamagePoints(literalValue)
ops.preventDamagePoints(branch ? 7 : checkedValue)
moduleContext.sdk.ops.preventDamagePoints(moduleContext.sdk.damagePoints(raw))
moduleContext.sdk.ops.preventDamagePoints(checkedValue)

// @ts-expect-error widened raw numbers need validation
ops.preventDamagePoints(raw)
// @ts-expect-error number-valued selectors need validation
ops.preventDamagePoints(rawValue)
// @ts-expect-error optional number-valued selectors need validation as well
ops.preventDamagePoints(targets.ownerPet.first().map(pet => pet.currentHp))
// @ts-expect-error fractional points
ops.preventDamagePoints(0.5)
// @ts-expect-error negative points
ops.preventDamagePoints(-1)
// @ts-expect-error every union member must be legal
ops.preventDamagePoints(mixed)
// @ts-expect-error every selector result must be legal
ops.preventDamagePoints(mixedValue)
// @ts-expect-error a legal literal does not validate a separate selector branch
ops.preventDamagePoints(branch ? 7 : rawValue)
// @ts-expect-error the brand does not validate a separate negative union member
ops.preventDamagePoints(partlyValidated)
// @ts-expect-error the factory SDK also rejects number-valued selectors
moduleContext.sdk.ops.preventDamagePoints(rawValue)

const checkedFraction = rawValue.map(roll => roll / 10).map(damageFraction)
const optionalFraction = targets.ownerPet.first().map(pet => damageFraction(pet.currentRage / 100))
const literalFractions = rawValue.map(roll => roll > 5 ? 0.5 as const : 1e-7 as const)
const invalidFractions = rawValue.map(() => invalidFraction)

ops.preventDamageFraction(0)
ops.preventDamageFraction(0.5)
ops.preventDamageFraction(0.9999999999999999)
ops.preventDamageFraction(1, 'all')
ops.preventDamageFraction(1e-7)
ops.preventDamageFraction(5e-324)
ops.preventDamageFraction(5e-1)
ops.preventDamageFraction(validFraction)
ops.preventDamageFraction(damageFraction(raw))
ops.preventDamageFraction(damageFraction(enumRatio))
ops.preventDamageFraction(checkedFraction)
ops.preventDamageFraction(optionalFraction)
ops.preventDamageFraction(literalFractions)
ops.preventDamageFraction(selectFrom([0.5, 1e-7] as const).first())
ops.preventDamageFraction(selectFrom([]).first(), 1)
ops.preventDamageFraction(branch ? selectFrom([]).first() : 0.5)
ops.preventDamageFraction(branch ? 0.5 : checkedFraction)
ops.preventDamageFraction(branch ? literalFractions : optionalFraction)
moduleContext.sdk.ops.preventDamageFraction(moduleContext.sdk.damageFraction(raw))
moduleContext.sdk.ops.preventDamageFraction(checkedFraction)
moduleContext.sdk.ops.preventDamageFraction(selectFrom([]).first())

// @ts-expect-error values above one
ops.preventDamageFraction(1.5)
// @ts-expect-error even the next representable number above one is invalid
ops.preventDamageFraction(1.0000000000000002)
// @ts-expect-error positive exponents cannot disguise values above one
ops.preventDamageFraction(1e21)
// @ts-expect-error a negative exponent does not make a negative ratio legal
ops.preventDamageFraction(-1e-7)
// @ts-expect-error negative fractions
ops.preventDamageFraction(-0.5)
// @ts-expect-error a checked fraction does not validate another union member
ops.preventDamageFraction(invalidFraction)
// @ts-expect-error every query result must be legal
ops.preventDamageFraction(invalidFractions)
// @ts-expect-error an optional selector can still return an invalid literal
ops.preventDamageFraction(selectFrom([0.5, 1.5] as const).first())
// @ts-expect-error every input branch must be legal
ops.preventDamageFraction(branch ? 0.5 : invalidFractions)
// @ts-expect-error a checked query does not validate an unchecked query
ops.preventDamageFraction(branch ? checkedFraction : invalidFractions)
// @ts-expect-error an empty optional query does not validate an invalid literal branch
ops.preventDamageFraction(branch ? selectFrom([]).first() : 1.5)
// @ts-expect-error an empty optional query does not validate an invalid query branch
ops.preventDamageFraction(branch ? selectFrom([]).first() : invalidFractions)
// @ts-expect-error damage points are a distinct numeric brand
ops.preventDamageFraction(damagePoints(1))
// @ts-expect-error the wrong brand is rejected even for a legal literal
ops.preventDamageFraction(wrongBrand)
// @ts-expect-error queries preserve the wrong numeric brand
ops.preventDamageFraction(checkedValue)
// @ts-expect-error widened raw numbers need validation
ops.preventDamageFraction(raw)
// @ts-expect-error numeric enums accept widened numbers and also need validation
ops.preventDamageFraction(enumRatio)
// @ts-expect-error number-valued queries need validation
ops.preventDamageFraction(rawValue.map(roll => roll / 10))
// @ts-expect-error optional number-valued queries need validation
ops.preventDamageFraction(targets.ownerPet.first().map(pet => pet.currentRage / 100))
// @ts-expect-error the factory SDK rejects unchecked ratios too
moduleContext.sdk.ops.preventDamageFraction(1.5)

ops.preventDamage({ amount: rawValue })
ops.preventDamage({ amount: 7 })
ops.preventDamage({ fraction: 0.5 })
ops.preventDamage()
`
  const options = {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    skipLibCheck: true,
    types: [],
    noEmit: true,
  }
  const host = ts.createCompilerHost(options)
  const readFile = host.readFile.bind(host)
  host.readFile = name => (name === file ? source : readFile(name))
  const program = ts.createProgram([file], options, host)
  assert.equal(ts.formatDiagnostics(ts.getPreEmitDiagnostics(program), host), '')
})

test('the installed damageFraction constructor checks runtime ratios', () => {
  for (const ratio of [0, 0.5, 1, 1e-7, 5e-324]) assert.equal(damageFraction(ratio), ratio)
  for (const ratio of [-0.5, -1e-7, 1.5, 1e21, NaN, Infinity, -Infinity, '0.5', undefined]) {
    assert.throws(() => damageFraction(ratio), RangeError)
  }
})

test('point and fraction rules use the existing settlement and conditional stack costs', async t => {
  const skill = new BaseSkill(
    'test/strike',
    Category.Physical,
    Element.Normal,
    30,
    100,
    0,
    0,
    AttackTargetOpinion.opponent,
    1,
    true,
  )
  const stats = { hp: 100, atk: 50, def: 50, spa: 50, spd: 50, spe: 50 }
  const training = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
  const species = {
    id: 'test/pet',
    num: 0,
    element: Element.Normal,
    baseStats: stats,
    genderRatio: null,
    heightRange: [1, 1],
    weightRange: [1, 1],
  }
  const player = id => new Player(id, id, [new Pet(id, id, species, 50, training, training, Nature.Hardy, [skill])])
  const attacker = player('attacker'),
    defender = player('defender')
  const battle = createBattle(attacker, defender, { rngSeed: 201, timerConfig: { enabled: false } })
  t.after(() => battle.cleanup())

  const target = defender.activePet
  const stackMark = new BaseMark('test/prevention', [], {
    duration: 2,
    maxStacks: 5,
    stackable: true,
    stackStrategy: StackStrategy.refresh,
  }).createInstance({ stack: 5 })
  stackMark.setOwner(target, battle.emitter)
  target.marks.push(stackMark)

  const attach = (id, priority, operator, consumesStacks) => {
    const effect = compileEffect({
      id: `test/${id}`,
      priority,
      consumesStacks,
      triggers: [EffectTrigger.OnDamageReplacement],
      apply: contexts.damage.apply(operator),
    })
    effectAuthoring.effectParameters(effect).install(battle.configSystem)
    stackMark.effects.push(effect)
  }
  attach('points', 9, ops.preventDamagePoints(values.randomInt(7, 7).map(damagePoints)), 1)
  attach(
    'fraction',
    8,
    ops.preventDamageFraction(
      values.randomInt(1, 1).map(value => damageFraction(value / 2)),
      1,
    ),
  )
  attach('missing', 7, ops.preventDamagePoints(selectFrom([]).first().map(damagePoints)), 1)
  attach('zero', 6, ops.preventDamagePoints(0), 1)
  attach('missing-fraction', 5, ops.preventDamageFraction(selectFrom([]).first(), 1))
  attach('zero-fraction', 4, ops.preventDamageFraction(0, 1))
  assert.deepEqual(
    operationsOf(stackMark, 'preventDamagePoints').map(row => row.effectId),
    ['test/points', 'test/missing', 'test/zero'],
  )
  const use = new UseSkillContext(
    new TurnContext(battle),
    attacker,
    attacker.activePet,
    AttackTargetOpinion.opponent,
    attacker.activePet.skills[0],
  )
  const hit = () => {
    const damage = new DamageContext(use, use.skill, target, 30, DamageType.Physical)
    dealDamage(damage)
    return damage.result
  }
  const settled = hit()
  assert.equal(settled.preventedDamage, 18)
  assert.equal(settled.hpLoss, 12)
  assert.deepEqual(
    settled.payments.map(payment => payment.stacks),
    [1, 1],
  )
  assert.equal(stackMark.stack, 3)

  stackMark.effects.splice(0)
  assert.throws(() => attach('fractional-points', 5, ops.preventDamagePoints(7.5), 1), /Invalid base parameter/)
  assert.throws(() => attach('fraction-above-one', 3, ops.preventDamageFraction(1.5), 1), /Invalid base parameter/)
  assert.throws(() => attach('negative-fraction', 2, ops.preventDamageFraction(-0.5), 1), /Invalid base parameter/)
  attach('fractional-points', 5, ops.preventDamagePoints(selectFrom([7.5]).first()), 1)
  attach('unsafe-integer', 4, ops.preventDamagePoints(Number.MAX_SAFE_INTEGER + 1), 1)
  attach('fraction-above-one', 3, ops.preventDamageFraction(selectFrom([1.5]).first()), 1)
  attach('negative-fraction', 2, ops.preventDamageFraction(selectFrom([-0.5]).first()), 1)
  attach('valid-boundary', 1, ops.preventDamageFraction(1), 1)
  const withInvalidRules = hit()
  assert.equal(withInvalidRules.preventedDamage, 30)
  assert.equal(withInvalidRules.hpLoss, 0)
  assert.deepEqual(
    withInvalidRules.payments.map(payment => payment.stacks),
    [1],
  )
  assert.equal(stackMark.stack, 2)

  stackMark.effects.splice(0)
  attach('legacy-points', 1, ops.preventDamage({ amount: values.randomInt(1, 1).map(value => value * 7.5) }), 1)
  assert.equal(hit().preventedDamage, 7)
  assert.equal(stackMark.stack, 1)
})
