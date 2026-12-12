import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import {
  EffectTrigger,
  BaseSkill,
  BattleMessageType,
  Category,
  Element,
  type baseSkillId,
  TurnContext,
  UseSkillContext,
  SkillPhase,
  AttackTargetOpinion,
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
  { name: 'initial-miss', total: 3, hits: [], misses: [1, 2, 3], cursor: 4, resolved: 3 },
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
    use.hitOverrides.push({ willHit: spec.name !== 'initial-miss', priority: 1000 })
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

it('rolls each strike independently and reports cast-level success even when the final strike misses', () => {
  const lead = new BaseSkill(
    'fixture/mixed-hits' as baseSkillId,
    Category.Physical,
    Element.Normal,
    1,
    50,
    0,
    0,
    AttackTargetOpinion.opponent,
    4,
    false,
  )
  const { battle, a } = makeScenario(241, undefined, false, undefined, undefined, undefined, lead)
  battles.push(battle)
  const skill = a.activePet.skills[0]
  const use = new UseSkillContext(new TurnContext(battle), a, a.activePet, skill.target, skill)
  use.critRate = 50
  const random = vi.spyOn(battle, 'random').mockReturnValue(0.5)
  const rollHit = use.updateHitResult.bind(use)
  const rollCrit = use.updateCritResult.bind(use)
  const hits = vi.spyOn(use, 'updateHitResult').mockImplementation(() => {
    random.mockReturnValueOnce([0.9, 0.1, 0.1, 0.9][use.currentHitCount - 1])
    rollHit()
  })
  const crits = vi.spyOn(use, 'updateCritResult').mockImplementation(() => {
    random.mockReturnValueOnce([0.1, 0.1, 0.9, 0.1][use.currentHitCount - 1])
    rollCrit()
  })
  const damage: boolean[] = []
  let misses = 0
  battle.registerListener(message => {
    if (message.type === BattleMessageType.Damage) damage.push(message.data.isCrit)
    if (message.type === BattleMessageType.SkillMiss) misses++
  })

  expect(battle.phaseManager.run(new SkillPhase(use)).success).toBe(true)
  expect(hits).toHaveBeenCalledTimes(4)
  expect(crits).toHaveBeenCalledTimes(4)
  expect(damage).toEqual([true, false])
  expect(misses).toBe(2)
  expect(use.damageSummary?.hits).toHaveLength(2)
  expect(use.hitResult).toBe(true)
  expect(use.crit).toBe(true)
  expect(use.currentHitCount).toBe(5)
})
