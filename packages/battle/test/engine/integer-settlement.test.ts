import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import {
  AttackTargetOpinion,
  BattleMessageType,
  Category,
  DamageContext,
  DamageType,
  EffectContext,
  EffectTrigger,
  HealContext,
  RageContext,
  SkillPhase,
  TurnPhase,
  TurnContext,
  UseSkillContext,
  changeRage,
  dealDamage,
  defineNativeEffect,
  effectAuthoring,
  executeTurnOperation,
  heal,
  setGlobalLogger,
  type Battle,
  type BattleMessage,
  type effectId,
} from '@arcadia-eternity/battle/engine'
import { calculateSkillDamage } from '../../src/engine/phase/skill'
import type { NumericModifierTerm } from '../../src/engine/modifierMath'
import { makeScenario } from './scenario'

const battles: Battle[] = []
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

function fixture() {
  const { a, b, battle } = makeScenario(65)
  battles.push(battle)
  for (const pet of [...a.team, ...b.team]) {
    pet.marks.splice(0)
    for (const skill of pet.skills) skill.effects.splice(0)
  }
  const caster = a.team[1]!
  a.activePet = caster
  const target = b.activePet
  const skill = caster.skills[0]!
  const turn = new TurnContext(battle)
  const cast = new UseSkillContext(turn, a, caster, AttackTargetOpinion.opponent, skill)
  const effect = new EffectContext(cast, EffectTrigger.OnHit, skill)
  const messages: BattleMessage[] = []
  battle.registerListener(message => messages.push(message))
  return { a, battle, caster, target, skill, turn, cast, effect, messages }
}

it('settles damage after modifiers and preserves overkill against an odd HP balance', () => {
  const { target, effect, messages } = fixture()
  target.attributeSystem.updateBaseValue('maxHp', 21.5)
  target.currentHp = 21.5
  const damage = DamageContext.fromEffect(effect, target, 21.5, {})
  damage.addModified(10, 0.5)
  dealDamage(damage)

  expect(damage.result).toMatchObject({
    originalDamage: 21,
    modifiedDamage: 24,
    dealtDamage: 24,
    hpBefore: 21,
    hpAfter: 0,
    hpLoss: 21,
    trace: [{ before: 21, after: 24 }],
  })
  expect(target.currentHp).toBe(0)
  expect(messages.find(message => message.type === BattleMessageType.Damage)?.data).toMatchObject({
    damage: 24,
    currentHp: 0,
    maxHp: 21,
  })
})

it.each([
  [100, -93, 7],
  [125, -94.4, 7],
  [Number.MAX_SAFE_INTEGER, -67, 2_972_375_754_064_527],
])('preserves exact damage for %s with %s percentage points', (base, percent, expected) => {
  const { target, effect, messages } = fixture()
  target.attributeSystem.updateBaseValue('maxHp', Number.MAX_SAFE_INTEGER)
  target.currentHp = Number.MAX_SAFE_INTEGER
  const damage = DamageContext.fromEffect(effect, target, base, {})
  damage.addModified(percent, 0)
  dealDamage(damage)
  expect(damage.result).toMatchObject({ modifiedDamage: expected, dealtDamage: expected, hpLoss: expected })
  expect(messages.find(message => message.type === BattleMessageType.Damage)?.data).toMatchObject({ damage: expected })
})

it('settles the exact sum of fractional damage modifiers as one group', () => {
  const { target, effect } = fixture()
  const damage = DamageContext.fromEffect(effect, target, 5, {})
  damage.addModified(-100, 0)
  for (let index = 0; index < 10; index++) damage.addModified(0, 0.1)
  dealDamage(damage)
  expect(damage.result).toMatchObject({ modifiedDamage: 1, dealtDamage: 1, hpLoss: 1 })
})

it('awards damage rage from the exact integer quotient at large HP values', () => {
  const { target, skill, cast, messages } = fixture()
  target.attributeSystem.updateBaseValue('maxHp', Number.MAX_SAFE_INTEGER)
  target.currentHp = Number.MAX_SAFE_INTEGER
  target.owner!.currentRage = 0
  dealDamage(new DamageContext(cast, skill, target, 2_389_665_108_400_671, DamageType.Physical))

  expect(target.owner!.currentRage).toBe(12)
  expect(messages.find(message => message.type === BattleMessageType.RageChange)?.data).toMatchObject({
    reason: 'damage',
    before: 0,
    after: 12,
  })
})

it('settles the combined heal once, then applies the HP cap', () => {
  const { target, skill, effect, messages } = fixture()
  target.attributeSystem.updateBaseValue('maxHp', 21.5)
  target.currentHp = 17.9

  const restoration = new HealContext(effect, skill, target, target.stat.maxHp / 4)
  restoration.addModified(50, 0.5)
  restoration.addModified(-25, -0.25)
  heal(restoration)
  expect(restoration.baseHeal).toBe(5.25)
  expect(restoration.healResult).toBe(6)
  expect(target.currentHp).toBe(21)
  expect(messages.find(message => message.type === BattleMessageType.Heal)?.data).toMatchObject({ amount: 6 })

  target.currentHp = 17
  const subpoint = new HealContext(effect, skill, target, 0.9)
  heal(subpoint)
  expect(subpoint.healResult).toBe(0)
  expect(target.currentHp).toBe(17)
})

it('accumulates fractional heal percentages from the initial tuple and successive modifiers', () => {
  const { target, skill, effect, messages } = fixture()
  target.currentHp = 10
  const restoration = new HealContext(effect, skill, target, 100, [-100, 0])
  for (let index = 0; index < 10; index++) restoration.addModified(0.1, 0)
  expect(restoration.modified[0]).toBeLessThan(-99)

  heal(restoration)

  expect(restoration.healResult).toBe(1)
  expect(target.currentHp).toBe(11)
  expect(messages.find(message => message.type === BattleMessageType.Heal)?.data).toMatchObject({ amount: 1 })
})

it('accumulates fractional rage deltas across direct edits to the public percentage slot', () => {
  const { a, effect, messages } = fixture()
  a.currentRage = 10
  const addition = new RageContext(effect, a, 'effect', 'add', 50)
  for (let index = 0; index < 5; index++) addition.addModified(0, 0.1)
  addition.modified[0] = -100
  for (let index = 0; index < 5; index++) addition.addModified(0, 0.1)
  expect(addition.modified[1]).toBeLessThan(1)

  changeRage(addition)

  expect(addition.rageChangeResult).toBe(1)
  expect(a.currentRage).toBe(11)
  expect(messages.find(message => message.type === BattleMessageType.RageChange)?.data).toMatchObject({ after: 11 })
})

it('uses a replacement modifier tuple as the new group on an existing context', () => {
  const { target, skill, effect } = fixture()
  target.currentHp = 10
  const restoration = new HealContext(effect, skill, target, 20)
  restoration.addModified(50, 5)
  const replacement: [number, number] = [-50, 2]
  restoration.modified = replacement
  replacement[1] = 3

  heal(restoration)

  expect(restoration.healResult).toBe(13)
  expect(target.currentHp).toBe(23)
})

it('preserves the fractional heal proposal until the heal modifier has applied', () => {
  const { target, skill, cast, messages } = fixture()
  target.currentHp = 11
  skill.effects.push(
    defineNativeEffect({
      id: 'fixture/converted-heal' as effectId,
      triggers: [EffectTrigger.OnDamageReplacement, EffectTrigger.OnBeforeHeal],
      apply: ctx => {
        if (ctx.trigger === EffectTrigger.OnDamageReplacement)
          ctx.parent.addRule({ id: 'convert', change: { kind: 'heal', source: ctx, fraction: 0.5 } })
        else ctx.parent.addModified(20, 0)
      },
    }),
  )
  const damage = new DamageContext(cast, skill, target, 5.9)
  dealDamage(damage)
  expect(damage.result).toMatchObject({ status: 'replaced', modifiedDamage: 5, hpLoss: 0, hpBefore: 11, hpAfter: 14 })
  expect(messages.find(message => message.type === BattleMessageType.Heal)?.data).toMatchObject({ amount: 3 })
})

it('applies signed fractional HP adjustments by magnitude through authored property writes', () => {
  const { battle, caster, skill, cast } = fixture()
  const { actions, compileEffect, defineEffect, ops, targets } = effectAuthoring
  const hp = targets.ownerPet.property('currentHp')
  skill.effects.push(
    compileEffect(
      defineEffect({
        id: 'fixture/signed-hp',
        triggers: [EffectTrigger.OnHit],
        apply: actions.sequence(hp.apply(ops.assign(11.9)), hp.apply(ops.add(-2.9)), hp.apply(ops.add(0.9))),
      }),
    ),
  )

  battle.applyEffects(cast, EffectTrigger.OnHit)
  expect(caster.currentHp).toBe(9)
})

it('floors both signs of authored rage changes by magnitude and reports settled balances', () => {
  const { a, battle, skill, effect, messages } = fixture()
  const { compileEffect, defineEffect, ops, targets } = effectAuthoring
  a.currentRage = 10
  const loss = compileEffect(
    defineEffect({
      id: 'fixture/signed-rage',
      triggers: [EffectTrigger.OnHit],
      apply: targets.ownerPet.apply(ops.addRage(-2.9)),
    }),
  )
  effectAuthoring.effectParameters(loss).install(battle.configSystem)
  skill.effects.push(loss)
  expect(effectAuthoring.skillParameters(skill, { role: 'rageLoss' })).toMatchObject([{ defaultValue: 2.9 }])
  const addition = new RageContext(effect, a, 'effect', 'add', 2.9)
  changeRage(addition)
  expect(addition.rageChangeResult).toBe(2)
  battle.applyEffects(effect.parent, EffectTrigger.OnHit)
  const subpointLoss = new RageContext(effect, a, 'effect', 'reduce', 0.9)
  changeRage(subpointLoss)
  expect(subpointLoss.rageSpent).toBe(0)
  changeRage(new RageContext(effect, a, 'effect', 'setting', 5.9))

  expect(a.currentRage).toBe(5)
  expect(
    messages
      .filter(message => message.type === BattleMessageType.RageChange)
      .map(({ data }) => [data.before, data.after]),
  ).toEqual([
    [10, 12],
    [12, 10],
    [10, 10],
    [10, 5],
  ])
})

it('uses one settled skill cost for eligibility, publication and payment', () => {
  const { a, battle, caster, target, skill, cast, messages } = fixture()
  a.currentRage = 5
  vi.spyOn(battle, 'random').mockReturnValue(0.9)
  skill.effects.push(
    defineNativeEffect({
      id: 'fixture/cast-cost' as effectId,
      triggers: [EffectTrigger.BeforeUseSkillCheck],
      apply: ({ parent }) => {
        parent.rage = 5.9
      },
    }),
    defineNativeEffect({
      id: 'fixture/cast-power' as effectId,
      triggers: [EffectTrigger.BeforeHit],
      apply: ({ parent }) => {
        parent.power = 101.5
        parent.addPower(0.4)
      },
    }),
  )
  battle.phaseManager.run(new SkillPhase(cast))

  expect(cast.rage).toBe(5)
  expect(messages.find(message => message.type === BattleMessageType.SkillUse)?.data).toMatchObject({ rage: 5 })
  expect(
    messages.filter(message => message.type === BattleMessageType.RageChange).map(({ data }) => data),
  ).toContainEqual(expect.objectContaining({ reason: 'skill', before: 5, after: 0 }))
  expect(cast.damageSummary?.hits).toHaveLength(1)
  const ratio = caster.actualStat.atk / target.getEffectiveStat(false, cast.ignoreStageStrategy).def
  const scale = (((2 * target.level) / 5 + 2) * ratio) / 50
  const base = Math.floor(scale * 101 + 2)
  expect(Math.floor(scale * cast.power + 2)).toBe(base + 1)
  const hit = cast.damageSummary!.hits[0]!
  expect(hit.intent.baseDamage).toBe(Math.floor(base * cast.typeMultiplier * 1.5))
  expect(hit.intent.randomFactor).toBeCloseTo(0.985)
})

it.each([
  [Category.Physical, 'def', DamageType.Physical],
  [Category.Special, 'spd', DamageType.Special],
  [Category.Climax, 'def', DamageType.Physical],
  [Category.Climax, 'spd', DamageType.Special],
] as const)('uses one for zero %s defense (%s) only in the damage divisor', (category, stat, damageType) => {
  const { battle, cast, caster, target } = fixture()
  caster.attributeSystem.updateBaseValue(stat === 'def' ? 'atk' : 'spa', 100)
  cast.category = category
  const calculate = (defense: number) => {
    target.attributeSystem.updateBaseValue(stat, defense)
    return calculateSkillDamage(battle, caster, target, cast)
  }
  const one = calculate(1)
  expect(one.damageType).toBe(damageType)
  expect(calculate(2).baseDamage).toBeLessThan(one.baseDamage)
  expect(calculate(0).baseDamage).toBe(one.baseDamage)
  expect(target.actualStat[stat]).toBe(0)
})

it.each([-1, 0.5, NaN, Infinity])('rejects an invalid defense of %s', defense => {
  const { battle, caster, target, cast } = fixture()
  vi.spyOn(target, 'getEffectiveStat').mockReturnValue({ ...target.actualStat, def: defense })
  expect(() => calculateSkillDamage(battle, caster, target, cast)).toThrow('Effective defense must be a safe integer')
})

it('rejects invalid and overflowing arithmetic before committing a combat event', () => {
  const { a, battle, caster, target, skill, effect, cast, messages } = fixture()
  const damage = DamageContext.fromEffect(effect, target, 10, {})
  damage.addThreshold(0, 50)
  expect(() => damage.addModified(NaN, 0)).toThrow(/non-finite/i)
  expect(() => damage.addModified(Number.MAX_VALUE, Number.MAX_VALUE)).toThrow(/non-finite/i)
  expect(damage.modified).toEqual([0, 0])

  const hp = target.currentHp
  const malformed = { type: 'replace', value: 0 } as unknown as NumericModifierTerm
  damage.proposal.modifiers.push(malformed)
  expect(() => dealDamage(damage)).toThrow('Invalid event modifier operation')
  expect(target.currentHp).toBe(hp)

  const brokenHeal = new HealContext(effect, skill, target, Number.MAX_VALUE)
  brokenHeal.addModified(100, 0)
  expect(() => heal(brokenHeal)).toThrow(/non-finite/i)
  expect(target.currentHp).toBe(hp)

  const rage = a.currentRage
  const brokenRage = new RageContext(effect, a, 'effect', 'add', Number.MAX_VALUE, [100, 0])
  brokenRage.limitGain(1)
  expect(() => changeRage(brokenRage)).toThrow(/non-finite/i)
  expect(a.currentRage).toBe(rage)

  const power = cast.power
  expect(() => cast.addPower(Infinity)).toThrow(/non-finite/i)
  expect(cast.power).toBe(power)
  expect(() => calculateSkillDamage(battle, caster, target, { ...cast, power: NaN })).toThrow(/non-finite/i)
  expect(messages).toEqual([])
})

it('rejects a turn beyond the safe range before publishing its start', async () => {
  const { a, battle, turn, messages } = fixture()
  a.selection = { type: 'do-nothing', player: a.id }
  battle.playerB.selection = { type: 'do-nothing', player: battle.playerB.id }
  battle.currentTurn = Number.MAX_SAFE_INTEGER

  expect(() => executeTurnOperation(turn, battle)).toThrow('Battle turn must be a safe integer')
  await expect(battle.phaseManager.runAsync(new TurnPhase(battle))).rejects.toThrow(
    'Battle turn must be a safe integer',
  )
  expect(battle.currentTurn).toBe(Number.MAX_SAFE_INTEGER)
  expect(messages).toEqual([])
})

it('rejects a strike before committing it if total skill HP loss would leave the safe range', () => {
  const { battle, cast, target, skill, messages } = fixture()
  const max = Number.MAX_SAFE_INTEGER
  target.attributeSystem.updateBaseValue('maxHp', max)
  target.currentHp = max
  cast.multihit = 2
  vi.spyOn(battle, 'random').mockReturnValue(0.9)
  skill.effects.push(
    defineNativeEffect({
      id: 'fixture/overflowing-total-hp-loss' as effectId,
      triggers: [EffectTrigger.PreDamage, EffectTrigger.OnHit],
      apply(ctx) {
        if (ctx.trigger === EffectTrigger.PreDamage) {
          ctx.parent.randomFactor = 1
          ctx.parent.baseDamage = ctx.parent.currentHitCount === 1 ? max - 1 : 2
        } else if (ctx.parent.currentHitCount === 1) {
          heal(new HealContext(ctx, skill, target, max - 1))
        }
      },
    }),
  )

  expect(() => battle.phaseManager.run(new SkillPhase(cast))).toThrow('Total skill HP loss must be a safe integer')
  expect(target.currentHp).toBe(max)
  expect(cast.damageSummary?.totalHpLoss).toBe(max - 1)
  expect(messages.filter(message => message.type === BattleMessageType.Damage)).toHaveLength(1)
})
