import {
  changeRage,
  DamageContext,
  heal,
  HealContext,
  RageContext,
  UseSkillContext,
  EffectTrigger as At,
  defineEffectState,
  effectAuthoring as sdk,
} from '@arcadia-eternity/battle/engine'
import { stageDelta } from '@arcadia-eternity/battle/authoring'
import { gemEffect } from '../gemEffects'
import type { Move } from '../gems'
import type { PartnerGem } from '../partnerGems'
import { attack, multi } from './skillEffects'
import { partnerRules } from './partnerRules'
import { resonanceGem } from './probability'

const focused = (moves: readonly Move[]) => {
  const attacks = moves.filter(attack)
  return attacks.length >= 2 && new Set(attacks.map(s => s.category)).size === 1
}
const elements = (moves: readonly Move[]) => new Set(moves.filter(attack).map(s => s.element)).size
const diverse = (moves: readonly Move[]) => elements(moves) >= 2

const { targets, contexts, conditions, ops } = sdk
const firstStrike = defineEffectState({ id: 'expedition:first-strike', type: 'boolean', default: false })
export const standardPartnerGems: readonly PartnerGem[] = [
  ...partnerRules,
  resonanceGem,
  {
    id: 'resolve',
    name: '斗志',
    rarity: 'epic',
    accepts: moves => moves.some(attack),
    describe: n => '直接击败对手且有后续敌人时，双攻各升 ' + n + ' 级',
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
    id: 'swift',
    name: '神速',
    rarity: 'epic',
    accepts: moves => moves.some(attack),
    describe: n => '每战首次主动攻击先制 +' + n,
    effects: gemEffect<At.BeforeSort | At.AfterUseSkillCheck>('swift', ({ stacks }) => ({
      triggers: [At.BeforeSort, At.AfterUseSkillCheck],
      when: ctx => conditions.selfUsesSkill(ctx) && stacks(ctx) > 0,
      apply(ctx) {
        const n = stacks(ctx)
        if (
          !n ||
          !(ctx.parent instanceof UseSkillContext) ||
          ctx.parent.triggered ||
          !attack(ctx.parent.skill.base) ||
          ctx.getEffectState(firstStrike)
        )
          return
        if (ctx.trigger === At.BeforeSort) contexts.skillUse.property('priority').apply(ops.add(n))(ctx)
        else ctx.ops.setEffectState(firstStrike, true)
      },
    })),
  },
  {
    id: 'berserk',
    name: '暴走',
    rarity: 'epic',
    accepts: moves => moves.some(attack),
    describe: n => '出招时体力低于一半，攻击威力 +' + n * 50 + '%',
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
    id: 'flow',
    name: '气流',
    rarity: 'rare',
    accepts: () => true,
    describe: n => '在场时回合末回复 ' + n * 10 + ' 怒',
    turnEnd(ctx, pet, n) {
      if (pet.owner) changeRage(new RageContext(ctx, pet.owner, 'effect', 'add', n * 10))
    },
  },
  {
    id: 'renewal',
    name: '再生',
    rarity: 'rare',
    accepts: () => true,
    describe: n => '在场时回合末回复 ' + n * 5 + '% 最大体力',
    turnEnd(ctx, pet, n) {
      if (pet.currentHp < pet.stat.maxHp) heal(new HealContext(ctx, ctx.source, pet, (pet.stat.maxHp * n) / 20))
    },
  },
  {
    id: 'drain',
    name: '吸取',
    rarity: 'epic',
    accepts: moves => moves.some(attack),
    describe: n => '攻击后回复实际伤害的 ' + n * 10 + '%',
    afterCast(ctx, n) {
      const cast = ctx.parent
      const pet = cast.pet
      if (
        !cast.actualTarget ||
        cast.actualTarget.owner === pet.owner ||
        !attack(cast.skill.base) ||
        pet.currentHp >= pet.stat.maxHp ||
        !cast.damageSummary
      )
        return
      const amount = (cast.damageSummary.totalHpLoss * n) / 10
      if (amount > 0) heal(new HealContext(ctx, ctx.source, pet, amount))
    },
  },
  {
    id: 'barrage',
    name: '连击',
    rarity: 'legendary',
    accepts: moves => moves.some(multi),
    describe: n => '多段攻击确定至少两段时追加 ' + n + ' 段',
    beforeMultiHit({ parent }, n) {
      if (multi(parent.skill.base) && parent.multihitResult >= 2) parent.multihitResult += n
    },
  },
  {
    id: 'focus',
    name: '专注',
    rarity: 'rare',
    accepts: focused,
    describe: n => '至少两招攻击且同为物攻或特攻时威力 +' + n * 30 + '%',
    powerPercent: move => (attack(move) ? 30 : 0),
  },
  {
    id: 'variety',
    name: '博学',
    rarity: 'rare',
    accepts: diverse,
    detail: '招式中至少有两种攻击属性时，每种攻击属性使攻击威力 +10%',
    describe: (n, skills) => elements(skills) + ' 种攻击属性，威力 +' + elements(skills) * 10 * n + '%',
    powerPercent: (move, skills) => (attack(move) ? elements(skills) * 10 : 0),
  },
]
