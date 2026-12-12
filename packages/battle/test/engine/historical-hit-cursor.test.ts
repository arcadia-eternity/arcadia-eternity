import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import {
  EffectTrigger,
  TurnContext,
  UseSkillContext,
  SkillPhase,
  AttackTargetOpinion,
  Category,
  defineNativeEffect,
  setGlobalLogger,
  type Battle,
  type effectId,
} from '@arcadia-eternity/battle/engine'
import { makeScenario } from './scenario'
const battles: Battle[] = []
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const b of battles.splice(0)) await b.cleanup()
})
const cases = [
  { name: 'zero', total: 0, hits: [], misses: [], cursor: 1, resolved: 0 },
  { name: 'negative', total: -1, hits: [], misses: [], cursor: 1, resolved: -1 },
  { name: 'one', total: 1, hits: [1], misses: [], cursor: 2, resolved: 1 },
  { name: 'three', total: 3, hits: [1, 2, 3], misses: [], cursor: 4, resolved: 3 },
  { name: 'extend', total: 2, hits: [1, 2, 3], misses: [], cursor: 4, resolved: 3 },
  { name: 'shorten-second', total: 4, hits: [1, 2], misses: [], cursor: 3, resolved: 2 },
  { name: 'cursor-write', total: 3, hits: [1, 3], misses: [], cursor: 4, resolved: 3 },
  { name: 'all-miss', total: 3, hits: [], misses: [1, 2, 3], cursor: 4, resolved: 3 },
  { name: 'late-miss', total: 3, hits: [1], misses: [2, 3], cursor: 4, resolved: 3 },
  { name: 'disabled', total: 3, hits: [], misses: [], cursor: 1, resolved: 1 },
]
for (const spec of cases)
  it(`integer cursor and total: ${spec.name}`, () => {
    const { battle, a } = makeScenario(241)
    battles.push(battle)
    for (const p of [...battle.playerA.team, ...battle.playerB.team]) {
      p.marks.splice(0)
      for (const s of p.skills) s.effects.splice(0)
    }
    const skill = a.activePet.skills[0]
    const turn = new TurnContext(battle)
    const use = new UseSkillContext(turn, a, a.activePet, AttackTargetOpinion.opponent, skill)
    expect(use.currentHitCount).toBe(1)
    use.multihit = spec.total
    use.available = spec.name !== 'disabled'
    use.hitOverrides.push({ willHit: spec.name !== 'all-miss', priority: 1000 })
    a.currentRage = a.maxRage
    const trace: { on: string; cursor: number; total: number }[] = []
    skill.effects.push(
      defineNativeEffect({
        id: 'fixture/cursor-observer' as effectId,
        triggers: [
          EffectTrigger.BeforeUseSkillCheck,
          EffectTrigger.AfterUseSkillCheck,
          EffectTrigger.BeforeMultiHit,
          EffectTrigger.BeforeHit,
          EffectTrigger.OnHit,
          EffectTrigger.OnMiss,
        ],
        apply(ctx) {
          const u = ctx.parent
          trace.push({ on: ctx.trigger, cursor: u.currentHitCount, total: u.multihitResult })
          if (ctx.trigger === EffectTrigger.OnHit) {
            if (spec.name === 'extend' && u.currentHitCount === 1) u.multihitResult++
            if (spec.name === 'shorten-second' && u.currentHitCount === 2) u.multihitResult = 2
            if (spec.name === 'cursor-write' && u.currentHitCount === 1) u.currentHitCount = 2
            if (spec.name === 'late-miss') u.setSureMiss(1001)
          }
        },
      }),
    )
    const phase = new SkillPhase(use)
    phase.initialize()
    phase.execute()
    expect(trace[0]).toEqual({ on: 'BeforeUseSkillCheck', cursor: 1, total: 1 })
    expect(trace.filter(e => e.on === 'BeforeMultiHit')).toEqual(
      spec.name === 'disabled' ? [] : [{ on: 'BeforeMultiHit', cursor: 1, total: spec.total }],
    )
    expect(trace.filter(e => e.on === 'OnHit').map(e => e.cursor)).toEqual(spec.hits)
    expect(trace.filter(e => e.on === 'OnMiss').map(e => e.cursor)).toEqual(spec.misses)
    expect(use.currentHitCount).toBe(spec.cursor)
    expect(use.multihitResult).toBe(spec.resolved)
    if (spec.name === 'three') expect(trace.filter(e => e.on === 'BeforeHit').map(e => e.total)).toEqual([3, 3, 3])
  })

it('rolls the count once, reads live modifiers per strike and reports the whole cast to both end hooks', () => {
  const { battle, a, b } = makeScenario(241)
  battles.push(battle)
  const actor = a.activePet
  const skill = actor.skills[0]
  skill.effects.splice(0)
  skill.sureHit = false
  const use = new UseSkillContext(new TurnContext(battle), a, actor, skill.target, skill)
  use.category = Category.Physical
  use.rage = 0
  use.multihit = [3, 3]
  use.critRate = 0
  const draw = vi.spyOn(battle, 'random').mockReturnValue(0.5)
  const count = vi.spyOn(battle, 'randomInt')
  const trace: unknown[] = []
  skill.effects.push(
    defineNativeEffect({
      id: 'fixture/strike-hooks' as effectId,
      triggers: [
        EffectTrigger.BeforeMultiHit,
        EffectTrigger.BeforeHit,
        EffectTrigger.OnCritPreDamage,
        EffectTrigger.OnHit,
        EffectTrigger.OnMiss,
        EffectTrigger.AfterSkillHits,
        EffectTrigger.SkillUseEnd,
      ],
      apply({ parent, trigger }) {
        trace.push([trigger, parent.currentHitCount, parent.landedHitCount, parent.hitResult, parent.crit])
        if (trigger === EffectTrigger.BeforeMultiHit) parent.addMultihitResult(1)
        if (trigger === EffectTrigger.OnHit && parent.currentHitCount === 1) {
          parent.setAccuracy(0)
          parent.addCritRate(100)
        }
        if (trigger === EffectTrigger.OnMiss) parent.addAccuracy(100)
        if (trigger === EffectTrigger.OnHit && parent.currentHitCount === 3)
          b.activePet.attributeSystem.updateBaseValue('evasion', 100)
      },
    }),
  )
  expect(battle.phaseManager.run(new SkillPhase(use)).success).toBe(true)
  expect(count).toHaveBeenCalledExactlyOnceWith(3, 3)
  expect(count.mock.invocationCallOrder[0]).toBeGreaterThan(draw.mock.invocationCallOrder[0])
  expect(count.mock.invocationCallOrder[0]).toBeLessThan(draw.mock.invocationCallOrder[1])
  expect(draw).toHaveBeenCalledTimes(10)
  expect(trace).toEqual([
    ['BeforeMultiHit', 1, 0, true, false],
    ['BeforeHit', 1, 1, true, false],
    ['OnHit', 1, 1, true, false],
    ['OnMiss', 2, 1, false, false],
    ['BeforeHit', 3, 2, true, true],
    ['OnCritPreDamage', 3, 2, true, true],
    ['OnHit', 3, 2, true, true],
    ['OnMiss', 4, 2, false, false],
    ['AfterSkillHits', 5, 2, true, true],
    ['SkillUseEnd', 5, 2, true, true],
  ])
  expect(use.damageSummary?.hits.map(hit => hit.intent.crit)).toEqual([false, true])
})

it('preserves cast bonuses while the attacker gains accuracy and critical rate between strikes', () => {
  const { battle, a } = makeScenario(241)
  battles.push(battle)
  const actor = a.activePet
  const skill = actor.skills[0]
  skill.effects.splice(0)
  skill.sureHit = false
  actor.attributeSystem.updateBaseValue('accuracy', 0)
  actor.attributeSystem.updateBaseValue('critRate', 0)
  const use = new UseSkillContext(new TurnContext(battle), a, actor, skill.target, skill)
  use.category = Category.Physical
  use.multihit = 3
  use.rage = 0
  use.addCritRate(10)
  vi.spyOn(battle, 'random').mockReturnValue(0.55)
  skill.effects.push(
    defineNativeEffect({
      id: 'fixture/gain-accuracy' as effectId,
      triggers: [EffectTrigger.OnMiss],
      apply() {
        actor.attributeSystem.updateBaseValue('accuracy', 100)
        actor.attributeSystem.updateBaseValue('critRate', 50)
      },
    }),
  )
  expect(battle.phaseManager.run(new SkillPhase(use)).success).toBe(true)
  expect(use.damageSummary?.hits.map(hit => hit.intent.crit)).toEqual([true, true])
  expect(use.critRate).toBe(60)
})

it('respects competing overrides and stops rolling after a lethal second strike', () => {
  const { battle, a, b } = makeScenario(241)
  battles.push(battle)
  const skill = a.activePet.skills[0]
  skill.effects.splice(0)
  const use = new UseSkillContext(new TurnContext(battle), a, a.activePet, skill.target, skill)
  use.category = Category.Physical
  use.rage = 0
  use.multihit = 4
  use.setSureMiss(2)
  use.setSureHit(1)
  use.setSureCrit(1)
  b.activePet.currentHp = 1
  const draw = vi.spyOn(battle, 'random').mockReturnValue(0.5)
  const trace: unknown[] = []
  skill.effects.push(
    defineNativeEffect({
      id: 'fixture/recover-miss' as effectId,
      triggers: [EffectTrigger.BeforeMultiHit, EffectTrigger.OnMiss, EffectTrigger.OnHit],
      apply({ trigger, parent }) {
        trace.push([trigger, parent.currentHitCount, parent.crit])
        if (trigger === EffectTrigger.OnMiss) {
          parent.setSureHit(3)
          parent.setSureNoCrit(2)
        }
      },
    }),
  )
  expect(battle.phaseManager.run(new SkillPhase(use)).success).toBe(true)
  expect(trace).toEqual([
    ['BeforeMultiHit', 1, false],
    ['OnMiss', 1, false],
    ['OnHit', 2, false],
  ])
  expect(draw).toHaveBeenCalledTimes(1)
  expect(use.currentHitCount).toBe(3)
  expect(use.defeated).toBe(true)
  expect(use.damageSummary?.totalHpLoss).toBe(1)
  expect(use.damageSummary?.hits.map(hit => hit.intent.crit)).toEqual([false])
})

it('rejects fractional counts and cursors while keeping valid signed deltas', () => {
  const { battle, a } = makeScenario(241)
  battles.push(battle)
  const use = new UseSkillContext(
    new TurnContext(battle),
    a,
    a.activePet,
    AttackTargetOpinion.opponent,
    a.activePet.skills[0],
  )
  const randomInt = battle.randomInt
  let draws = 0
  battle.randomInt = (...args) => {
    draws++
    return randomInt.apply(battle, args)
  }
  for (const invalid of [2.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    expect(() => (use.multihit = invalid)).toThrow(/safe integer/)
    expect(() => (use.multihit = [1, invalid])).toThrow(/safe integer/)
    expect(() => (use.multihitResult = invalid)).toThrow(/safe integer/)
    expect(() => (use.currentHitCount = invalid)).toThrow(/safe integer/)
  }
  expect(() => (use.multihit = [3, 1])).toThrow(/range/)
  expect(draws).toBe(0)
  use.multihit = [3, 3]
  use.updateMultihitResult()
  use.addMultihitResult(-4)
  expect(use.multihitResult).toBe(-1)
  expect(use.currentHitCount).toBe(1)
  expect(draws).toBe(1)
})

it('rejects an invalid cursor supplied by a native hit hook', () => {
  const { battle, a } = makeScenario(241)
  battles.push(battle)
  const skill = a.activePet.skills[0]
  const use = new UseSkillContext(new TurnContext(battle), a, a.activePet, AttackTargetOpinion.opponent, skill)
  const id = 'fixture/invalid-cursor' as effectId
  let failure: unknown
  use.multihit = 1
  use.setSureHit(1000)
  a.currentRage = a.maxRage
  skill.effects.push(
    defineNativeEffect({
      id,
      triggers: [EffectTrigger.BeforeHit],
      apply({ parent }) {
        try {
          parent.currentHitCount = 1.5
        } catch (error) {
          failure = error
        }
      },
    }),
  )

  battle.phaseManager.run(new SkillPhase(use))
  expect(failure).toBeInstanceOf(RangeError)
  expect(use.currentHitCount).toBe(2)
  expect(use.multihitResult).toBe(1)
})
