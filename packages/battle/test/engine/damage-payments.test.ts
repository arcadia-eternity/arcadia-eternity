import { afterEach, beforeAll, expect, it } from 'vitest'
import {
  AttackTargetOpinion,
  BaseMark,
  BattleMessageType,
  CreateStatStageMark,
  DamageContext,
  DamagePhase,
  DamageType,
  EffectContext,
  EffectTrigger,
  RemoveMarkContext,
  StatLevelMarkInstanceImpl,
  StatTypeWithoutHp,
  TurnContext,
  UseSkillContext,
  consumeMarkStacks,
  removeMark,
  defineNativeEffect,
  setGlobalLogger,
  type Battle,
  type baseMarkId,
  type effectId,
} from '@arcadia-eternity/battle/engine'
import { addStatStage } from '../../src/engine/phase/AddMarkPhase'
import { makeScenario } from './scenario'

const battles: Battle[] = []
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

function setup(isShield = false) {
  const { battle, a, b, debuff } = makeScenario()
  battles.push(battle)
  for (const pet of [...a.team, ...b.team]) {
    pet.marks.splice(0)
    for (const skill of pet.skills) skill.effects.splice(0)
  }
  const owner = b.activePet
  const mark = new BaseMark('fixture/payment' as baseMarkId, [], {
    ...debuff.config,
    maxStacks: 5,
    isShield,
  }).createInstance({
    stack: 5,
  })
  mark.setOwner(owner, battle.emitter)
  owner.marks.push(mark)
  const skill = a.activePet.skills[0]
  const use = new UseSkillContext(new TurnContext(battle), a, a.activePet, AttackTargetOpinion.opponent, skill)
  const damage = new DamageContext(use, skill, owner, 30, DamageType.Special)
  return { damage, skill, mark, owner, run: () => battle.phaseManager.run(new DamagePhase(damage)) }
}

it('publishes each direct debit before reactions can spend the remaining stacks', () => {
  const { damage, skill, mark } = setup()
  const trace: unknown[] = []
  damage.battle.registerListener(message => {
    if (message.type === BattleMessageType.MarkUpdate && message.data.mark.id === mark.id)
      trace.push(['balance', message.data.mark.stack])
    if (message.type === BattleMessageType.MarkDestroy && message.data.mark === mark.id) trace.push('removed')
  })
  skill.effects.push(
    defineNativeEffect({
      id: 'fixture/nested-consumption' as effectId,
      triggers: [EffectTrigger.OnConsumeStack],
      apply(ctx) {
        trace.push(['paid', ctx.parent.actualAmount, mark.stack])
        if (ctx.parent.requestedAmount === 3) trace.push(['nested', consumeMarkStacks(ctx, mark, 4)])
      },
    }),
  )
  expect(consumeMarkStacks(damage, mark, 3)).toBe(3)
  expect(trace).toEqual([['balance', 2], ['paid', 3, 2], ['balance', 0], ['paid', 2, 0], 'removed', ['nested', 2]])
})

it('lets a depleted mark react to its own payment and survive if it regains a stack', () => {
  const { damage, owner, mark } = setup()
  mark.effects.push(
    defineNativeEffect({
      id: 'fixture/refill-on-depletion' as effectId,
      triggers: [EffectTrigger.OnConsumeStack],
      when: ctx => ctx.parent.mark === ctx.source && ctx.parent.mark.stack === 0,
      apply() {
        mark.stack += 1
      },
    }),
  )
  expect(consumeMarkStacks(damage, mark, 5)).toBe(5)
  expect(mark.stack).toBe(1)
  expect(owner.marks).toContain(mark)
})

it.each(['removed', 'zero', 'veto'] as const)('skips direct consumption after a %s preflight', mode => {
  const { damage, skill, mark } = setup()
  const payments: number[] = []
  skill.effects.push(
    defineNativeEffect({
      id: 'fixture/preflight' as effectId,
      triggers: [EffectTrigger.OnBeforeConsumeStack, EffectTrigger.OnConsumeStack],
      apply(ctx) {
        if (ctx.trigger === EffectTrigger.OnConsumeStack) payments.push(ctx.parent.actualAmount)
        else if (mode === 'removed') removeMark(new RemoveMarkContext(ctx, mark))
        else if (mode === 'zero') ctx.parent.setActualAmount(0)
        else ctx.parent.available = false
      },
    }),
  )
  expect(consumeMarkStacks(damage, mark, 3)).toBe(0)
  expect(payments).toEqual([])
  expect(mark.stack).toBe(5)
})

it.each([-3, 3] as const)('consumes the magnitude of a signed stat stage (%i)', level => {
  const { damage, owner } = setup()
  const mark = CreateStatStageMark(StatTypeWithoutHp.atk, level).createInstance()
  mark.setOwner(owner, damage.battle.emitter)
  owner.marks.push(mark)
  expect(consumeMarkStacks(damage, mark, 2)).toBe(2)
  expect(mark.level).toBe(Math.sign(level))
  expect(consumeMarkStacks(damage, mark, 2)).toBe(1)
  expect(owner.marks).not.toContain(mark)
})

it('rejects a fractional stat-stage debit and combines the remaining signed integer stage', () => {
  const { damage, owner, skill } = setup()
  const context = new EffectContext(new TurnContext(damage.battle), EffectTrigger.TurnStart, skill)
  addStatStage(context, owner, StatTypeWithoutHp.atk, -3)
  const stage = owner.marks.find(mark => mark instanceof StatLevelMarkInstanceImpl)!
  expect(() => consumeMarkStacks(damage, stage, 1.5)).toThrow(/safe integer/)
  expect(stage.level).toBe(-3)
  expect(consumeMarkStacks(damage, stage, 2)).toBe(2)
  expect(stage.level).toBe(-1)

  addStatStage(context, owner, StatTypeWithoutHp.atk, 2)
  const replacement = owner.marks.find(mark => mark instanceof StatLevelMarkInstanceImpl)!
  expect(replacement.base.initialLevel).toBe(1)
  expect(replacement.level).toBe(1)
})

it.each([1.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1])(
  'rejects an invalid stack amount from a preflight hook (%s)',
  amount => {
    const { damage, skill, mark, owner } = setup()
    const seen: number[] = []
    skill.effects.push(
      defineNativeEffect({
        id: 'fixture/invalid-cost' as effectId,
        triggers: [EffectTrigger.OnBeforeConsumeStack],
        priority: 1,
        apply({ parent }) {
          parent.setActualAmount(amount)
        },
      }),
      defineNativeEffect({
        id: 'fixture/read-cost' as effectId,
        triggers: [EffectTrigger.OnBeforeConsumeStack],
        apply({ parent }) {
          seen.push(parent.actualAmount)
        },
      }),
    )
    expect(() => consumeMarkStacks(damage, mark, 3)).toThrow(/Actual stack debit.*safe integer/)
    expect(damage.reserveModifierCost(mark, 3)).toBe(false)
    expect(mark.stack).toBe(5)
    expect(owner.marks).toContain(mark)
    expect(seen).toEqual([3, 3])
  },
)

it('requires exact successful costs but lets a shield spend a smaller authorized amount', () => {
  const { skill, mark, owner, damage, run } = setup(true)
  const hpBefore = owner.currentHp
  const observed: (number | string)[][] = []
  const preflight: string[] = []
  skill.effects.push(
    defineNativeEffect({
      id: 'fixture/cost-maximum' as effectId,
      triggers: [EffectTrigger.OnBeforeConsumeStack],
      apply(ctx) {
        preflight.push(ctx.parent.reason)
        ctx.parent.setActualAmount(2)
      },
    }),
    defineNativeEffect({
      id: 'fixture/after-payment' as effectId,
      triggers: [EffectTrigger.OnConsumeStack],
      apply(ctx) {
        observed.push([ctx.parent.reason, ctx.parent.actualAmount, mark.stack, owner.currentHp])
      },
    }),
  )
  damage.addRule({ id: 'costly-prevention', cost: { mark, stacks: 3 }, change: { kind: 'prevent' } })
  run()
  expect(preflight).toEqual(['rule', 'shield', 'rule'])
  expect(mark.stack).toBe(3)
  expect(owner.currentHp).toBe(hpBefore - 28)
  expect(observed).toEqual([['shield', 2, 3, hpBefore - 28]])
  expect(damage.result?.payments).toEqual([{ markId: mark.id, stacks: 2, reason: 'shield' }])
})

it.each(['detached', 'suppressed'] as const)('rejects the entire hit when a reserved mark becomes %s', state => {
  const { damage, skill, mark, owner, run } = setup()
  const hpBefore = owner.currentHp
  skill.effects.push(
    defineNativeEffect({
      id: 'fixture/veto-cost' as effectId,
      triggers: [EffectTrigger.OnBeforeConsumeStack],
      apply(ctx) {
        ctx.parent.available = false
      },
    }),
  )
  expect(damage.reserveModifierCost(mark, 1)).toBe(false)
  skill.effects.splice(0)
  expect(damage.reserveModifierCost(setup().mark, 1)).toBe(false)
  expect(damage.reserveModifierCost(mark, 'all')).toBe(true)
  if (state === 'detached') {
    owner.marks = owner.marks.filter(member => member !== mark)
    mark.owner = null
  } else mark.isSuppressed = true
  run()
  expect(damage.result).toMatchObject({ status: 'failed', reason: 'payment-unavailable', payments: [] })
  expect(owner.currentHp).toBe(hpBefore)
  expect(mark.stack).toBe(5)
})

it('releases numeric and replacement reservations together when a proposal is vetoed', () => {
  const { damage, skill, mark, owner, run } = setup()
  const hpBefore = owner.currentHp
  expect(damage.reserveModifierCost(mark, 3)).toBe(true)
  expect(damage.reserveModifierCost(mark, 3)).toBe(false)
  damage.addRule({ id: 'reduce', cost: { mark, stacks: 1 }, change: { kind: 'prevent', amount: 1 } })
  const amounts: number[] = []
  skill.effects.push(
    defineNativeEffect({
      id: 'fixture/veto-reduced-hit' as effectId,
      triggers: [EffectTrigger.OnDamageReplacement],
      apply({ parent }) {
        amounts.push(parent.damageResult)
        if (parent.damageResult < 30) parent.available = false
      },
    }),
  )
  run()
  expect(amounts).toEqual([30, 29])
  expect(damage.result).toMatchObject({ status: 'cancelled', payments: [] })
  expect(owner.currentHp).toBe(hpBefore)
  expect(mark.stack).toBe(5)
})
