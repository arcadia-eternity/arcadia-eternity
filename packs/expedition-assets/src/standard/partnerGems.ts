import { DamageContext, EffectTrigger as At, effectAuthoring as sdk } from '@arcadia-eternity/battle/engine'
import { stageDelta } from '@arcadia-eternity/battle/authoring'
import { gemEffect } from '../gemEffects'
import type { PartnerGem } from '../partnerGems'
import { attack, multi } from './skillEffects'
import { resonanceGem } from './probability'

const { targets, contexts, conditions, ops } = sdk
export const standardPartnerGems: readonly PartnerGem[] = [
  resonanceGem,
  {
    id: 'resolve',
    name: '斗志',
    rarity: 'epic',
    accepts: moves => moves.some(attack),
    describe: n => '用招式直接击败对手后，若敌方仍有精灵存活，物攻和特攻各提升 ' + Math.min(6, n) + ' 级',
    effects: gemEffect<At.OnDefeat>('resolve', ({ stacks }) => ({
      triggers: [At.OnDefeat],
      when: ctx => conditions.selfUsesSkill(ctx) && stacks(ctx) > 0,
      apply(ctx) {
        const n = stacks(ctx)
        const cause = ctx.parent.parent
        if (!(cause instanceof DamageContext) || cause.origin.trigger !== 'skill') return
        const target = ctx.parent.target
        if (!n || target.owner === ctx.parent.killer?.owner || !target.owner?.team.some(m => m !== target && m.isAlive))
          return
        for (const stat of ['atk', 'spa'] as const)
          targets.ownerPet.apply(ops.changeStatStage(stat, stageDelta(Math.min(6, n))))(ctx)
      },
    })),
  },
  {
    id: 'survival',
    name: '不屈',
    rarity: 'legendary',
    accepts: () => true,
    describe: n => '每战可抵挡 ' + n + ' 次致命伤害，保留 1 点体力',
    effects: {
      ...gemEffect<At.OnMarkCreated>('survival-grant', ({ stacks }) => ({
        triggers: [At.OnMarkCreated],
        when: ctx => stacks(ctx) > 0,
        apply(ctx) {
          const n = stacks(ctx)
          if (n) targets.sourceMark.apply(ops.addStacks(n))(ctx)
        },
      })),
      ...gemEffect<At.OnDamageReplacement>('survival', ({ stacks }) => ({
        triggers: [At.OnDamageReplacement],
        priority: -1000,
        when: ctx =>
          conditions.selfBeDamaged(ctx) && stacks(ctx) > 0 && (ctx.read(targets.sourceMark.first())?.stack ?? 0) > 1,
        apply: contexts.damage.apply(ops.surviveDamage(1, 1)),
      })),
    },
  },
  {
    id: 'berserk',
    name: '暴走',
    rarity: 'epic',
    accepts: moves => moves.some(attack),
    describe: n => '出招时体力低于一半，物攻和特攻招式额外增加基础威力的 ' + n * 50 + '%',
    effects: gemEffect<At.AfterUseSkillCheck>('berserk', ({ stacks }) => ({
      triggers: [At.AfterUseSkillCheck],
      priority: 1000,
      when: ctx => conditions.selfUsesSkill(ctx) && stacks(ctx) > 0,
      apply(ctx) {
        const n = stacks(ctx)
        const { pet, skill } = ctx.parent
        if (n && attack(skill.base) && pet.currentHp * 2 < pet.stat.maxHp)
          contexts.skillUse.apply(ops.addPower((skill.base.power * n) / 2))(ctx)
      },
    })),
  },
  {
    id: 'barrage',
    name: '连击',
    rarity: 'legendary',
    accepts: moves => moves.some(multi),
    describe: n => '物攻或特攻招式判定为至少两段攻击时，追加 ' + n + ' 段',
    beforeMultiHit({ parent }, n) {
      if (multi(parent.skill.base) && parent.multihitResult >= 2) parent.multihitResult += n
    },
  },
]
