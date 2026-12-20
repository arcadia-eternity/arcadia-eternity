import {
  conditions,
  targets,
  EffectTrigger as T,
  defineEffectState,
  ops,
  values,
  stageDelta,
  BaseStatLevelMark,
  type CodeEffectModuleContext as Content,
  type NativeEffectContext as Frame,
  type Pet,
} from '@arcadia-eternity/battle/authoring'
import { effect, on } from '@arcadia-eternity/battle/effect-loading'
import { stats, active, gain, spend, hooks, prototype } from './hooks'

function boosts(pet: Pet) {
  return pet.marks.flatMap(m =>
    m.isActive && !m.isSuppressed && m.base instanceof BaseStatLevelMark && m.base.initialLevel > 0
      ? [{ stat: m.base.statType, amount: m.stack }]
      : [],
  )
}

@effect({ id: 'hook-on-fear', sourceKind: 'skill' })
export class FearHook {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, c: Content) {
    const t = ctx.parent.actualTarget
    if (!t || !conditions.selfUsesSkill(ctx) || !conditions.chance(30)(ctx)) return
    const fear = prototype(c, 'mark_kongju', false)
    const prev = active(t, fear.id)
    ops.addMark(fear)(ctx, [t])
    if (!prev && active(t, fear.id)) gain(ctx, c, ctx.parent.pet, 1)
  }
}
@effect({ id: 'gain-3-to-5-hooks', sourceKind: 'skill' })
export class Generate {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, c: Content) {
    if (conditions.selfUsesSkill(ctx)) gain(ctx, c, ctx.parent.pet, ctx.read(values.randomInt(3, 5)))
  }
}

const pending = defineEffectState({ id: 'expedition-phantom:pending-hooks', type: 'number', default: 0 })
@effect({ id: 'weight-bonus-hooks-per-100', sourceKind: 'skill' })
export class Fall {
  @on(T.OnBeforeCalculateDamage)
  static damage(ctx: Frame<T.OnBeforeCalculateDamage>, c: Content) {
    const self = ctx.read(targets.ownerPet.first())
    if (self && conditions.selfUsesSkill(ctx) && ctx.parent.origin.trigger !== 'effect' && hooks(c, self) < 7)
      ops.modifyDamage({ percent: 0, delta: Math.floor(ctx.parent.target.weight ?? 0) })(ctx, [ctx.parent])
  }
  @on(T.SkillUseEnd)
  static count(ctx: Frame<T.SkillUseEnd>) {
    if (conditions.selfUsesSkill(ctx))
      ctx.ops.setEffectState(
        pending,
        ctx.getEffectState(pending) + Math.floor((ctx.parent.damageSummary?.totalHpLoss ?? 0) / 100),
      )
  }
  @on(T.TurnEnd)
  static settle(ctx: Frame<T.TurnEnd>, c: Content) {
    const self = ctx.read(targets.ownerPet.first())
    if (self && ctx.getEffectState(pending)) {
      gain(ctx, c, self, ctx.getEffectState(pending))
      ctx.ops.setEffectState(pending, 0)
    }
  }
}
@effect({ id: 'steal-mirrored-boosts-per-hook', sourceKind: 'skill' })
export class Mirror {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>, c: Content) {
    const { pet, actualTarget: t } = ctx.parent
    if (!t || !conditions.selfUsesSkill(ctx) || hooks(c, pet) < 4) return
    const mirror = { atk: 'spa', spa: 'atk', def: 'spd', spd: 'def', spe: 'spe' } as const
    const pool = boosts(t)
    const paid = spend(ctx, c, pet, 4)
    for (let i = 0; i < paid && pool.length; i++) {
      const [{ stat, amount }] = pool.splice(ctx.read(values.randomInt(0, pool.length - 1)), 1)
      ops.clearStatStages({ strategy: 'positive', stats: [stat] })(ctx, [t])
      ops.changeStatStage(mirror[stat], stageDelta(amount))(ctx, [pet])
    }
  }
}
@effect({ id: 'trap-next-entry-per-hook', sourceKind: 'skill' })
export class Trap {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, c: Content) {
    const { pet, actualTarget: t } = ctx.parent
    const stack = hooks(c, pet)
    if (t && stack && conditions.selfUsesSkill(ctx))
      ops.addMark(prototype(c, 'mark_anyingzhuizong'), { stack })(ctx, [t])
  }
}

@effect({ id: 'despair-per-hook', sourceKind: 'skill' })
export class Despair {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, c: Content) {
    const { pet, actualTarget: t } = ctx.parent
    if (!t || !conditions.selfUsesSkill(ctx)) return
    const duration = spend(ctx, c, pet, 5)
    if (duration) ops.addMark(prototype(c, 'mark_juewang'), { duration })(ctx, [t])
  }
}
@effect({ id: 'pay-half-lower-all', sourceKind: 'skill' })
export class Sacrifice {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>, c: Content) {
    const { pet, actualTarget: t } = ctx.parent
    if (!t || !conditions.selfUsesSkill(ctx)) return
    const before = pet.currentHp
    targets.ownerPet.property('currentHp').apply(ops.add(-Math.min(500, Math.floor(before / 2))))(ctx)
    for (const stat of stats) ops.changeStatStage(stat, -1)(ctx, [t])
    gain(ctx, c, pet, Math.floor((before - pet.currentHp) / 100))
  }
}
@effect({ id: 'gain-hooks-per-knockout', sourceKind: 'skill' })
export class Fallen {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, c: Content) {
    if (!conditions.selfUsesSkill(ctx)) return
    const players = [ctx.parent.origin, ctx.read(targets.opponentPlayer.first())]
    const lost = players.reduce((sum, p) => sum + (p?.team.filter(m => !m.isAlive).length ?? 0), 0)
    gain(ctx, c, ctx.parent.pet, Math.min(8, 2 + lost))
  }
}
@effect({ id: 'exhaust-per-hook', sourceKind: 'skill' })
export class Exhaust {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, c: Content) {
    const { pet, actualTarget: t } = ctx.parent
    if (!t || !conditions.selfUsesSkill(ctx)) return
    const paid = spend(ctx, c, pet, 10)
    if (paid && conditions.chance(10 * paid)(ctx))
      ops.addMark(prototype(c, 'mark_lijie', false), { duration: 1 })(ctx, [t])
  }
}
@effect({ id: 'boost-if-over-240', sourceKind: 'skill' })
export class Verdict {
  @on(T.SkillUseEnd)
  static apply(ctx: Frame<T.SkillUseEnd>) {
    if (conditions.selfUsesSkill(ctx) && (ctx.parent.damageSummary?.totalHpLoss ?? 0) > 240)
      for (const stat of ['atk', 'def', 'spd'] as const) ops.changeStatStage(stat, 1)(ctx, [ctx.parent.pet])
  }
}
@effect({ id: 'lost-hp-bonus-hook-drain', sourceKind: 'skill' })
export class Spear {
  @on(T.OnBeforeCalculateDamage)
  static damage(ctx: Frame<T.OnBeforeCalculateDamage>) {
    const self = ctx.read(targets.ownerPet.first())
    if (self && conditions.selfUsesSkill(ctx) && ctx.parent.origin.trigger !== 'effect')
      ops.modifyDamage({ percent: 0, delta: Math.floor((self.stat.maxHp - self.currentHp) / 2) })(ctx, [ctx.parent])
  }
  @on(T.SkillUseEnd)
  static recover(ctx: Frame<T.SkillUseEnd>, c: Content) {
    if (!conditions.selfUsesSkill(ctx)) return
    const pet = ctx.parent.pet
    const amount = Math.floor((hooks(c, pet) * (ctx.parent.damageSummary?.totalHpLoss ?? 0)) / 20)
    if (amount > 0) ops.heal(amount)(ctx, [pet])
  }
}
@effect({ id: 'strike-per-hook', sourceKind: 'skill' })
export class MultiHit {
  @on(T.BeforeMultiHit)
  static apply(ctx: Frame<T.BeforeMultiHit>, c: Content) {
    if (!conditions.selfUsesSkill(ctx)) return
    const hits = spend(ctx, c, ctx.parent.pet, 7)
    if (hits > 1) ops.addMultihitResult(([0, 0, 1, 2, 3, 4, 5, 6] as const)[hits])(ctx, [ctx.parent])
  }
}
@effect({ id: 'despair-if-boost-cleared', sourceKind: 'skill' })
export class Dispel {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>, c: Content) {
    const t = ctx.parent.actualTarget
    if (!t || !conditions.selfUsesSkill(ctx)) return
    const before = boosts(t).length
    ops.clearStatStages({ strategy: 'positive' })(ctx, [t])
    if (boosts(t).length < before) ops.addMark(prototype(c, 'mark_juewang'), { duration: 4 })(ctx, [t])
  }
}
@effect({ id: 'weaken-per-hook-pair', sourceKind: 'skill' })
export class Weaken {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>, c: Content) {
    const { pet, actualTarget: t } = ctx.parent
    if (!t || !conditions.selfUsesSkill(ctx)) return
    const count = Math.floor(hooks(c, pet) / 2)
    for (let i = 0; i < count; i++) {
      const stat = stats[ctx.read(values.randomInt(0, stats.length - 1))]
      const level = () =>
        t.marks.reduce(
          (n, m) =>
            m.isActive && m.base instanceof BaseStatLevelMark && m.base.statType === stat
              ? n + m.stack * Math.sign(m.base.initialLevel)
              : n,
          0,
        )
      const before = level()
      ops.changeStatStage(stat, -1)(ctx, [t])
      if (level() < before) spend(ctx, c, pet, 1)
    }
  }
}
@effect({ id: 'minimum-200-direct-damage', sourceKind: 'skill' })
export class Minimum {
  @on(T.OnBeforeCalculateDamage)
  static apply(ctx: Frame<T.OnBeforeCalculateDamage>) {
    if (conditions.selfUsesSkill(ctx) && ctx.parent.origin.trigger !== 'effect')
      ops.setDamageThreshold({ min: 200 })(ctx, [ctx.parent])
  }
}
