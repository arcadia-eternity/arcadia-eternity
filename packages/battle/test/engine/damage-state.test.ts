import { afterEach, expect, it } from 'vitest'
import {
  dealDamage,
  BaseMark,
  BattleMessageType,
  Category,
  DamageContext,
  DamageType,
  EffectContext,
  EffectTrigger,
  SkillPhase,
  TurnContext,
  UseSkillContext,
  defineNativeEffect,
  effectAuthoring,
  type Battle,
  type baseMarkId,
  type effectId,
} from '@arcadia-eternity/battle/engine'
import { ExecuteLowHealthEffects } from '../../../../packs/base/src/effects/shared/damage/execute-low-health.effect'
import { engineEffect, makeScenario } from './scenario'

const battles: Battle[] = []
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

function fixture() {
  const { battle, a, b } = makeScenario(872)
  battles.push(battle)
  const actor = a.activePet,
    target = b.activePet,
    skill = actor.skills[0]
  skill.effects.splice(0)
  const turn = new TurnContext(battle)
  const defeated: string[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.PetDefeated) defeated.push(message.data.pet)
  })
  return { battle, a, actor, target, skill, turn, defeated }
}

it('commits a non-skill knockout exactly once and attributes it without an enclosing skill action', () => {
  const f = fixture()
  const cause = new EffectContext(f.turn, EffectTrigger.TurnEnd, f.skill)
  const damage = () => dealDamage(new DamageContext(cause, f.actor, f.target, 9999, DamageType.Effect))
  const reported: unknown[] = []
  f.skill.effects.push(
    defineNativeEffect({
      id: 'fixture/faint-observer' as effectId,
      triggers: [EffectTrigger.OnDefeat],
      apply: ctx => reported.push([ctx.parent.target.id, ctx.parent.killer?.id, ctx.parent.target.isAlive]),
    }),
  )
  damage()
  damage()
  expect(f.defeated).toEqual([f.target.id])
  expect(reported).toEqual([[f.target.id, f.actor.id, false]])
  expect(f.battle.lastKiller).toBe(f.a)
})

it('allows a zero-HP response before confirming a defeat and uses HP loss for rage after overkill', () => {
  const f = fixture()
  const cause = new EffectContext(f.turn, EffectTrigger.TurnEnd, f.skill)
  f.target.currentHp = Math.floor(f.target.stat.maxHp / 2)
  f.target.owner!.currentRage = 0
  const hpBefore = f.target.currentHp
  const checkpoint: unknown[] = []
  f.skill.effects.push(
    defineNativeEffect({
      id: 'fixture/dying-response' as effectId,
      triggers: [EffectTrigger.PostDamage],
      apply: ctx => {
        checkpoint.push([ctx.parent.target.currentHp, ctx.parent.target.isAlive, ctx.parent.result?.hpLoss])
        ctx.parent.target.currentHp = 8
      },
    }),
  )
  dealDamage(new DamageContext(cause, f.skill, f.target, 9999, DamageType.Special))
  expect(checkpoint).toEqual([[0, true, hpBefore]])
  expect(f.target.currentHp).toBe(8)
  expect(f.target.isAlive).toBe(true)
  expect(f.defeated).toEqual([])
  expect(f.target.owner!.currentRage).toBe(Math.floor((hpBefore * 49) / f.target.stat.maxHp))
})

it('stops a multi-hit skill after its confirmed knockout and credits the skill instance', () => {
  const f = fixture()
  const use = new UseSkillContext(f.turn, f.a, f.actor, f.skill.target, f.skill)
  use.category = Category.Physical
  use.power = 300
  use.multihit = 4
  f.target.currentHp = 1
  const credits: string[] = []
  f.skill.effects.push(
    defineNativeEffect({
      id: 'fixture/skill-ko' as effectId,
      triggers: [EffectTrigger.OnDefeat],
      apply: ctx => {
        if (ctx.parent.skill) credits.push(ctx.parent.skill.id)
      },
    }),
  )
  const phase = new SkillPhase(use)
  expect(f.battle.phaseManager.run(phase).success).toBe(true)
  expect(f.defeated).toEqual([f.target.id])
  expect(f.turn.appledContexts[0]).toBe(use)
  expect(use.defeated).toBe(true)
  expect(use.currentHitCount).toBe(2)
  expect(credits).toEqual([f.skill.id])
})

it('settles a skill-end heal from direct HP loss across a shield, recoil damage and a lethal hit', () => {
  const { battle, a, actor, target, skill, turn } = fixture()
  const use = new UseSkillContext(turn, a, actor, skill.target, skill)
  use.category = Category.Physical
  use.multihit = 4
  const shield = new BaseMark('fixture/shield' as baseMarkId, []).createInstance({
    stack: 10,
    config: { maxStacks: 10, isShield: true },
  })
  shield.setOwner(target, battle.emitter)
  target.marks.push(shield)
  target.currentHp = 50
  actor.currentHp -= 40
  const before = actor.currentHp
  const heals: number[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.Heal) heals.push(message.data.amount)
  })
  const { compileEffect, targets, ops } = effectAuthoring
  skill.effects.push(
    defineNativeEffect({
      id: 'fixture/fixed-hits' as effectId,
      triggers: [EffectTrigger.PreDamage],
      apply({ parent }) {
        parent.baseDamage = [10, 20, 60][parent.currentHitCount - 1]
        parent.randomFactor = 1
      },
    }),
    defineNativeEffect({
      id: 'fixture/reflect' as effectId,
      triggers: [EffectTrigger.OnDamage],
      when: ctx => ctx.parent.target === target,
      apply: ctx => {
        dealDamage(new DamageContext(ctx, target, actor, 3))
      },
    }),
    compileEffect({
      id: 'fixture/heal-half-total',
      triggers: [EffectTrigger.SkillUseEnd],
      apply(ctx) {
        const summary = ctx.parent.damageSummary!
        targets.ownerPet.apply(ops.heal(Math.floor(summary.totalHpLoss / 2)))(ctx)
      },
    }),
  )
  battle.phaseManager.run(new SkillPhase(use))
  expect(use.damageSummary?.hits.map(hit => [hit.hpLoss, hit.dealtDamage, hit.shieldAbsorbed])).toEqual([
    [0, 0, 10],
    [20, 20, 0],
    [30, 60, 0],
  ])
  expect(use.damageSummary?.totalHpLoss).toBe(50)
  expect(heals).toEqual([25])
  expect(actor.currentHp).toBe(before - 6 + 25)
  expect(Object.isFrozen(use.damageSummary?.hits)).toBe(true)
})

it('keeps recoil and a free follow-up outside a partially missed cast', () => {
  const { battle, a, actor, target, skill, turn } = fixture()
  const use = new UseSkillContext(turn, a, actor, skill.target, skill)
  use.category = Category.Physical
  use.power = 1
  use.multihit = 3
  use.followUpCasts.push({ skill, freeRage: true })
  const before = actor.currentHp
  const events: string[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.SkillUse) events.push(`cost ${message.data.rage}`)
    if (message.type === BattleMessageType.SkillMiss) events.push(`miss ${message.data.strike}`)
    if (message.type === BattleMessageType.SkillUseEnd) events.push(`landed ${message.data.landedHitCount}`)
  })
  skill.effects.push(
    defineNativeEffect({
      id: 'fixture/skip-middle' as effectId,
      triggers: [EffectTrigger.OnHit, EffectTrigger.OnMiss],
      apply({ parent, trigger }) {
        if (parent !== use) return
        if (trigger === EffectTrigger.OnHit) parent.setSureMiss(1)
        else parent.setSureHit(2)
      },
    }),
    defineNativeEffect({
      id: 'fixture/partial-reflect' as effectId,
      triggers: [EffectTrigger.OnDamage],
      when: ctx => ctx.parent.target === target,
      apply: ctx => dealDamage(new DamageContext(ctx, target, actor, 3)),
    }),
  )
  expect(battle.phaseManager.run(new SkillPhase(use)).success).toBe(true)
  expect(events).toEqual(['cost 5', 'miss 2', 'landed 2', 'cost 0', 'landed 1'])
  expect(actor.currentHp).toBe(before - 6)
  expect(use.damageSummary?.hits).toHaveLength(2)
  expect(use.damageSummary?.totalHpLoss).toBe(target.stat.maxHp - target.currentHp)
})

it('redirects the first damage event without retargeting the next hit of the skill', () => {
  const { battle, a, actor, target, skill, turn } = fixture()
  const use = new UseSkillContext(turn, a, actor, skill.target, skill)
  use.category = Category.Physical
  use.power = 1
  use.multihit = 2
  skill.effects.push(
    defineNativeEffect({
      id: 'fixture/first-hit-redirect' as effectId,
      triggers: [EffectTrigger.OnDamageReplacement],
      when: () => use.currentHitCount === 1,
      apply: ({ parent }) => parent.addRule({ id: 'first-hit', change: { kind: 'redirect', target: actor } }),
    }),
  )
  const targets: unknown[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.Damage)
      targets.push([message.data.result?.intent.targetId, message.data.target])
  })
  battle.phaseManager.run(new SkillPhase(use))
  expect(targets).toEqual([
    [target.id, actor.id],
    [target.id, target.id],
  ])
})

it('credits the official on-hit execution once even though the status move dealt no damage', () => {
  const f = fixture()
  const use = new UseSkillContext(f.turn, f.a, f.actor, f.skill.target, f.skill)
  f.target.currentHp = 10
  const execute = engineEffect(ExecuteLowHealthEffects.build().effect_skill_execute_opponent_hp_under_75_hit_or_miss)
  effectAuthoring.effectParameters(execute).install(f.battle.configSystem)
  f.skill.effects.push(execute)
  const phase = new SkillPhase(use)
  expect(f.battle.phaseManager.run(phase).success).toBe(true)
  expect(f.defeated).toEqual([f.target.id])
  expect(use.defeated).toBe(true)
  expect(f.battle.lastKiller).toBe(f.a)
  expect(use.damageSummary).toEqual({ hits: [], totalHpLoss: 0 })
})

it('attributes a nested lethal hit to its own source after the first hit was survived', () => {
  const f = fixture()
  const childActor = f.a.team[1]
  const cause = new EffectContext(f.turn, EffectTrigger.TurnEnd, f.skill)
  const credits: unknown[] = []
  f.skill.effects.push(
    defineNativeEffect({
      id: 'fixture/revive-then-hit' as effectId,
      triggers: [EffectTrigger.PostDamage, EffectTrigger.OnDefeat],
      apply: ctx => {
        if (ctx.trigger === EffectTrigger.OnDefeat) {
          credits.push(ctx.parent.killer?.id)
        } else {
          f.target.currentHp = 1
          dealDamage(new DamageContext(ctx, childActor, f.target, 1, DamageType.Effect))
        }
      },
    }),
  )
  dealDamage(new DamageContext(cause, f.skill, f.target, 9999, DamageType.Special))
  expect(credits).toEqual([childActor.id])
  expect(f.defeated).toEqual([f.target.id])
})

it.each([false, true])('a bench knockout preserves the existing active-pet switch reward (prior KO %s)', priorKo => {
  const { battle, a, actor, target, skill, turn, defeated } = fixture()
  const cause = new EffectContext(turn, EffectTrigger.TurnEnd, skill)
  if (priorKo) dealDamage(new DamageContext(cause, actor, target, 9999, DamageType.Effect))
  const bench = a.team[1]
  const counterSource = target.owner!.team[1]
  dealDamage(new DamageContext(cause, counterSource, bench, 9999, DamageType.Effect))
  expect(defeated).toEqual(priorKo ? [target.id, bench.id] : [bench.id])
  expect(battle.lastKiller).toBe(priorKo ? a : undefined)
  expect(battle.faintSwitchPlayer).toBe(priorKo ? a : undefined)
})

it('does not award hit rage when a knockout before the first hit ends the attack', () => {
  const f = fixture()
  const use = new UseSkillContext(f.turn, f.a, f.actor, f.skill.target, f.skill)
  use.category = Category.Physical
  f.target.currentHp = 1
  f.skill.effects.push(
    defineNativeEffect({
      id: 'fixture/before-multihit-hit' as effectId,
      triggers: [EffectTrigger.BeforeMultiHit],
      apply: ctx => {
        dealDamage(new DamageContext(ctx, f.skill, f.target, 1))
      },
    }),
  )
  const reasons: string[] = []
  f.battle.registerListener(event => {
    if (event.type === BattleMessageType.RageChange) reasons.push(event.data.reason)
  })
  const phase = new SkillPhase(use)
  expect(f.battle.phaseManager.run(phase).success).toBe(true)
  expect(f.defeated).toEqual([f.target.id])
  expect(reasons).toEqual(['skill'])
})
