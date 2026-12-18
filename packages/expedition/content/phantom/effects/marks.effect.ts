import {
  conditions,
  contexts,
  ops,
  targets,
  EffectTrigger as T,
  BaseStatLevelMark,
  stageDelta,
  type CodeEffectModuleContext as Content,
  type NativeEffectContext as Frame,
} from '@arcadia-eternity/battle/authoring'
import { effect, on } from '@arcadia-eternity/battle/effect-loading'
import { active, gain, prototype } from './hooks'

@effect({ id: 'gain-hook-when-hit', sourceKind: 'petMark' })
export class GainOnHit {
  @on(T.OnHit)
  static gain(ctx: Frame<T.OnHit>, content: Content) {
    const self = ctx.read(targets.ownerPet.first())
    if (self && conditions.ownerIsHitTarget(ctx) && ctx.parent.pet.owner !== self.owner) gain(ctx, content, self, 1)
  }
}

@effect({ id: 'attack-and-guard-per-hook', sourceKind: 'petMark' })
export class HookBonus {
  @on(T.OnBeforeCalculateDamage)
  static modify(ctx: Frame<T.OnBeforeCalculateDamage>) {
    if (ctx.parent.origin.trigger === 'effect') return
    const n = ctx.read(targets.sourceMark.first())?.stack ?? 0
    const sign = conditions.selfBeDamaged(ctx) ? -1 : conditions.selfUsesSkill(ctx) ? 1 : 0
    if (sign) ops.modifyDamage({ percent: 0, delta: n * 10 * sign })(ctx, [ctx.parent])
  }
}

@effect({ id: 'deal-50-per-hook-on-entry', sourceKind: 'petMark' })
export class Pursuit {
  @on(T.OnOwnerSwitchIn)
  static settle(ctx: Frame<T.OnOwnerSwitchIn>) {
    const { switchInPet: incoming } = ctx.parent
    const source = ctx.read(targets.sourceMark.first())
    if (!source) return
    // Attacking elements whose attack is resisted by Shadow in the base chart.
    if (!['Bug', 'Flying', 'Ground', 'Dragon'].includes(incoming.element))
      ops.dealDamage(source.stack * 50)(ctx, [incoming])
    ops.removeMark()(ctx, [source])
  }
}

@effect({ id: 'invert-boosts-and-prevent-healing', sourceKind: 'petMark' })
export class Despair {
  @on(T.OnBeforeAddMark)
  static invert(ctx: Frame<T.OnBeforeAddMark>) {
    const m = ctx.parent.baseMark
    if (conditions.ownerReceivesMark(ctx) && m instanceof BaseStatLevelMark && m.initialLevel > 0) {
      // Reissue a negative stage so the icon and snapshot use the down ID too.
      ops.disableContext()(ctx, [ctx.parent])
      targets.ownerPet.apply(ops.changeStatStage(m.statType, stageDelta(-m.initialLevel)))(ctx)
    }
  }
  @on(T.OnBeforeHeal)
  static deny(ctx: Frame<T.OnBeforeHeal>) {
    if (conditions.selfBeHealed(ctx)) ops.disableContext()(ctx, [ctx.parent])
  }
}

function enter(ctx: Frame, content: Content) {
  const self = ctx.read(targets.ownerPet.first())
  if (self && conditions.ownerIsActive(ctx) && !active(self, content.id('mark_jianlingyu')))
    ops.addMark(prototype(content, 'mark_jianlingyu'))(ctx, [self])
}
@effect({ id: 'grant-darkness-on-entry', sourceKind: 'petMark' })
export class GrantDomain {
  @on(T.OnBattleStart)
  static start(ctx: Frame<T.OnBattleStart>, c: Content) {
    enter(ctx, c)
  }
  @on(T.OnOwnerSwitchIn)
  static switch(ctx: Frame<T.OnOwnerSwitchIn>, c: Content) {
    enter(ctx, c)
  }
}

function refresh(ctx: Frame, c: Content) {
  const self = ctx.read(targets.ownerPet.first())
  if (!self) return
  const defense = prototype(c, 'mark_dark_guard')
  const prior = active(self, defense.id)
  if (self.currentHp * 2 < self.stat.maxHp && self.isAlive) {
    if (!prior) ops.addMark(defense)(ctx, [self])
  } else if (prior) ops.removeMark()(ctx, [prior])
}
@effect({ id: 'boost-evasion-defenses-below-half', sourceKind: 'petMark' })
export class Domain {
  @on(T.OnMarkCreated)
  static attach(ctx: Frame<T.OnMarkCreated>, c: Content) {
    refresh(ctx, c)
  }
  @on(T.OnOwnerSwitchIn)
  static transfer(ctx: Frame<T.OnOwnerSwitchIn>, c: Content) {
    refresh(ctx, c)
  }
  @on(T.OnDamage)
  static damage(ctx: Frame<T.OnDamage>, c: Content) {
    if (conditions.selfBeDamaged(ctx)) refresh(ctx, c)
  }
  @on(T.OnHeal)
  static recover(ctx: Frame<T.OnHeal>, c: Content) {
    if (conditions.selfBeHealed(ctx)) refresh(ctx, c)
  }
  @on(T.SkillUseEnd)
  static paid(ctx: Frame<T.SkillUseEnd>, c: Content) {
    if (conditions.selfUsesSkill(ctx)) refresh(ctx, c)
  }
  @on(T.AfterUseSkillCheck)
  static evade(ctx: Frame<T.AfterUseSkillCheck>, c: Content) {
    refresh(ctx, c)
    const self = ctx.read(targets.ownerPet.first())
    if (
      self &&
      conditions.ownerIsSkillTarget(ctx) &&
      self.currentHp * 2 < self.stat.maxHp &&
      self.owner !== ctx.parent.pet.owner
    )
      contexts.skillUse.property('evasion').apply(ops.add(15))(ctx)
  }
  @on(T.OnMarkDestroy)
  static clear(ctx: Frame<T.OnMarkDestroy>, c: Content) {
    targets.ownerMarks.byMarkId(c.id('mark_dark_guard')).apply(ops.removeMark())(ctx)
  }
}
@effect({ id: 'raise-defenses-15-percent', sourceKind: 'petMark' })
export class DarkGuard {
  @on(T.OnMarkCreated)
  static defend(ctx: Frame<T.OnMarkCreated>) {
    for (const stat of ['def', 'spd'] as const)
      targets.ownerPet.apply(ops.addAttributeModifier(stat, 'percent', 15))(ctx)
  }
}
