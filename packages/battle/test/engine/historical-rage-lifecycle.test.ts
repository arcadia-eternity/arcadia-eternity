import { RageAssignmentGeneratedEffects } from '../../../../packs/base/src/effects/shared/rage/rage-assignment.effect'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import {
  changeRage,
  BattleMessageType,
  EffectTrigger,
  RageContext,
  TurnContext,
  defineNativeEffect,
  effectAuthoring,
  setGlobalLogger,
  type Battle,
  type effectId,
} from '@arcadia-eternity/battle/engine'
import { engineEffect, installEffectParameters, makeScenario } from './scenario'

const battles: Battle[] = []
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const b of battles.splice(0)) await b.cleanup()
})
function fixture() {
  const f = makeScenario(241)
  battles.push(f.battle)
  for (const p of [...f.a.team, ...f.b.team]) {
    p.marks.splice(0)
    for (const s of p.skills) s.effects.splice(0)
  }
  f.a.currentRage = 40
  return f
}
for (const kind of ['add', 'reduce'] as const)
  for (const cancel of [false, true])
    it(`${kind} dispatches modification before settlement, observation afterward; cancel=${cancel}`, () => {
      const { battle, a } = fixture()
      const before = kind === 'add' ? EffectTrigger.BeforeRageGain : EffectTrigger.BeforeRageLoss
      const after = kind === 'add' ? EffectTrigger.OnRageGain : EffectTrigger.OnRageLoss
      const trace: unknown[] = []
      a.activePet.skills[0].effects.push(
        defineNativeEffect({
          id: 'fixture/rage-lifecycle' as effectId,
          triggers: [before, after],
          apply(ctx) {
            trace.push([ctx.trigger, a.currentRage, ctx.parent.rageChangeResult])
            if (ctx.trigger === before) {
              ctx.parent.modified[0] += 50
              if (cancel) ctx.parent.available = false
            } else ctx.parent.modified[0] += 100
          },
        }),
      )
      battle.registerListener(m => {
        if (m.type === BattleMessageType.RageChange) trace.push(['message', m.data.before, m.data.after])
      })
      const rage = new RageContext(new TurnContext(battle), a, 'effect', kind, 10)
      changeRage(rage)
      const final = kind === 'add' ? 55 : 25
      expect(trace).toEqual(
        cancel
          ? [[before, 40, 0]]
          : [
              [before, 40, 0],
              [after, final, 15],
              ['message', 40, final],
            ],
      )
      expect(rage.rageChangeResult).toBe(cancel ? 0 : 15)
      expect(a.currentRage).toBe(cancel ? 40 : final)
    })
it('before hooks can re-enable a context initially marked unavailable, as in later V1', () => {
  const { battle, a } = fixture()
  a.activePet.skills[0].effects.push(
    defineNativeEffect({
      id: 'fixture/reenable-rage' as effectId,
      triggers: [EffectTrigger.BeforeRageGain],
      apply(ctx) {
        ctx.parent.available = true
      },
    }),
  )
  const rage = new RageContext(new TurnContext(battle), a, 'effect', 'add', 10)
  rage.available = false
  changeRage(rage)
  expect(a.currentRage).toBe(50)
})
it.each([true, false])('setting bypasses gain/loss hooks and commits only when available=%s', available => {
  const { battle, a } = fixture()
  const observeHook = vi.fn()
  a.activePet.skills[0].effects.push(
    defineNativeEffect({
      id: 'fixture/setting-hooks' as effectId,
      triggers: [
        EffectTrigger.BeforeRageGain,
        EffectTrigger.BeforeRageLoss,
        EffectTrigger.OnRageGain,
        EffectTrigger.OnRageLoss,
      ],
      apply: observeHook,
    }),
  )
  const changes: unknown[] = []
  battle.registerListener(m => {
    if (m.type === BattleMessageType.RageChange) changes.push([m.data.before, m.data.after])
  })
  const rage = new RageContext(new TurnContext(battle), a, 'effect', 'setting', 17)
  rage.available = available
  changeRage(rage)
  expect(a.currentRage).toBe(available ? 17 : 40)
  expect(observeHook).not.toHaveBeenCalled()
  expect(changes).toEqual(available ? [[40, 17]] : [])
  expect(rage.result).toMatchObject({ status: available ? 'committed' : 'cancelled', spent: 0 })
})

it.each(['add', 'reduce', 'setting'] as const)(
  'cancels %s after the authored before hook without undoing prior writes',
  operation => {
    const { battle, a } = fixture()
    const { compileEffect, contexts, ops } = effectAuthoring
    const triggers = [EffectTrigger.BeforeRageSet, EffectTrigger.BeforeRageGain, EffectTrigger.BeforeRageLoss] as const
    a.activePet.skills[0].effects.push(
      defineNativeEffect({
        id: 'fixture/earlier-write' as effectId,
        triggers: [...triggers],
        priority: 10,
        apply({ parent }) {
          parent.pet.currentRage = 35
        },
      }),
      compileEffect({
        id: 'fixture/cancel-rage',
        triggers: [...triggers],
        apply: contexts.rage.apply(ops.disableContext()),
      }),
    )
    const changes: unknown[] = []
    battle.registerListener(m => {
      if (m.type === BattleMessageType.RageChange) changes.push(m.data)
    })
    const rage = new RageContext(new TurnContext(battle), a, 'effect', operation, 20)
    changeRage(rage)
    expect(rage.result).toEqual({ before: 35, after: 35, spent: 0, operation, status: 'cancelled' })
    expect(a.currentRage).toBe(35)
    expect(changes).toEqual([])
  },
)
it('a discount larger than the requested loss spends zero rage', () => {
  const { battle, a } = fixture()
  const loss = new RageContext(new TurnContext(battle), a, 'effect', 'reduce', 3, [0, -5])
  changeRage(loss)
  expect([a.currentRage, loss.rageChangeResult, loss.rageSpent]).toEqual([40, 0, 0])
})

it('settles the rage floor in one event and charges only the amount actually lost', () => {
  const { battle, a, b } = fixture()
  const floor = RageAssignmentGeneratedEffects.build().effect_ability_keep_rage_at_least_25
  installEffectParameters(battle.configSystem, { floor })
  a.activePet.skills[0].effects.push(engineEffect(floor))
  const changes: unknown[] = []
  battle.registerListener(m => {
    if (m.type === BattleMessageType.RageChange) changes.push([m.data.before, m.data.after])
  })
  const turn = new TurnContext(battle)
  const loss = new RageContext(turn, a, 'effect', 'reduce', 30)
  changeRage(loss)
  expect(loss.rageChangeResult).toBe(15)
  expect(loss.rageSpent).toBe(15)
  changeRage(new RageContext(turn, a, 'effect', 'setting', 0))
  b.currentRage = 40
  changeRage(new RageContext(turn, b, 'effect', 'reduce', 30))
  expect(changes).toEqual([
    [40, 25],
    [25, 25],
    [40, 10],
  ])
})
