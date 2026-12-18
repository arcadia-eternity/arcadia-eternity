import { EffectTrigger as At, Pet, UseSkillContext, effectAuthoring as sdk } from '@arcadia-eternity/battle/engine'
import { gemEffect, type GemBinding } from '../gemEffects'
import type { GemOfferContext, SkillGem } from '../gems'
import {
  timedMarks,
  resourcesIn,
  resourceGemId,
  stackingMarks,
  relates,
  spentResource,
  type Resource,
} from './resourceMarks'
import { grantShield } from './shields'
import { attack } from './skillEffects'

const { targets, contexts, conditions, ops } = sdk
const holders = (res: Resource) => (res.self ? targets.ownerPet : targets.skillTarget)
const sources = (res: Resource, ctx: GemOfferContext) => (res.self ? [ctx.member] : ctx.team)
const hasSource = (ctx: GemOfferContext, res: Resource, allyOnly = false) =>
  sources(res, ctx).some(
    m =>
      (!allyOnly || m.id !== ctx.member.id) &&
      m.skills.some(move => relates(ctx, move, res, 'adds') || m.gems[resourceGemId(res)]?.includes(move)),
  )
function enabled(ctx: sdk.EffectFrame, cast: UseSkillContext, binding: GemBinding) {
  return ctx.read(targets.ownerPet.first()) === cast.pet && binding.matches(ctx, cast.skill.baseId)
}
function generate(res: Resource): SkillGem {
  const { key, name, self } = res
  const id = resourceGemId(res)
  const percent = self ? 30 : 40
  return {
    id,
    family: self ? 'supply' : 'expose',
    name: (self ? '补给' : '破绽') + '·' + name,
    rarity: 'rare',
    detail: '命中后有 ' + percent + '% 概率给' + (self ? '自己' : '对手') + '一层' + name + '，每招一次',
    accepts: attack,
    available: (move, ctx) =>
      !relates(ctx, move, res, 'adds') &&
      sources(res, ctx).some(m => m.skills.some(s => relates(ctx, s, res, 'spends'))),
    effects: gemEffect<At.AfterSkillHits>(id, binding => ({
      triggers: [At.AfterSkillHits],
      priority: -20,
      when: ctx =>
        ctx.parent.landedHitCount > 0 && conditions.selfUsesSkill(ctx) && binding.matches(ctx, ctx.parent.skill.baseId),
      apply(ctx) {
        const target = self ? ctx.parent.pet : ctx.parent.actualTarget
        if (!(target instanceof Pet) || !target.isActive() || !target.isAlive) return
        const mark = binding.mark(key)
        const active = target.marks.find(m => m.isActive && m.baseId === key)
        if (active && (!res.stackable || active.stack >= mark.config.maxStacks)) return
        if (!conditions.chance(percent)(ctx)) return
        // Max-merge resources use the requested value as a floor. Ask for
        // exactly one more than current to produce the same one-stack gain.
        const stack = active && active.config.stackStrategy === 'max' ? active.stack + 1 : 1
        holders(res).apply(ops.addMark(mark, { stack }))(ctx)
      },
    })),
  }
}

type Payment = At.OnConsumeStack | At.AfterSkillHits
function spending(res: Resource, refund: boolean): SkillGem {
  const family = refund ? 'retain' : 'recycle'
  const id = family + '-' + res.id
  return {
    id,
    family: refund ? 'mark-retain' : family,
    name: (refund ? '残留' : '回收') + '·' + res.name,
    rarity: refund ? 'rare' : 'common',
    detail: refund
      ? '消耗后有 40% 概率返还一层' + res.name + '，每招一次'
      : '消耗首层' + res.name + '回 20 怒，后续每层多 10 怒，最多 50 怒',
    accepts: () => true,
    available: (move, ctx) => relates(ctx, move, res, 'spends') && hasSource(ctx, res),
    effects: gemEffect<Payment>(id, binding => {
      // A cast is synchronous, including nested payment phases. A follow-up
      // gets a new identity and cannot inherit the first cast's ledger.
      const ledger = new WeakMap<object, { target: Pet; amount: number }>()
      return {
        triggers: [At.OnConsumeStack, At.AfterSkillHits],
        priority: 20,
        when(ctx) {
          if (ctx.trigger === At.AfterSkillHits) return ledger.has(ctx.parent) && conditions.selfUsesSkill(ctx)
          if (ctx.parent.mark.baseId !== res.key) return false
          const spent = spentResource(ctx)
          return !!spent && enabled(ctx, spent.cast, binding)
        },
        apply(ctx) {
          if (ctx.trigger !== At.AfterSkillHits) {
            const spent = spentResource(ctx)
            if (spent) {
              const previous = ledger.get(spent.cast)
              if (!previous || spent.target === previous.target)
                ledger.set(spent.cast, { target: spent.target, amount: (previous?.amount ?? 0) + spent.amount })
            }
            return
          }
          const entry = ledger.get(ctx.parent)
          ledger.delete(ctx.parent)
          if (!entry || !ctx.parent.pet.isAlive) return
          if (!refund) {
            targets.ownerPet.apply(ops.addRage(Math.min(50, 10 + entry.amount * 10)))(ctx)
            return
          }
          const target = entry.target
          if (!target.isAlive || !target.isActive()) return
          const existing = target.marks.find(m => m.isActive && m.baseId === res.key)
          if (existing && (!res.stackable || existing.stack >= (existing.config.maxStacks ?? 1))) return
          if (!conditions.chance(40)(ctx)) return
          if (existing) ops.addStacks(1)(ctx, [existing])
          else ops.addMark(binding.mark(res.key), { stack: 1 })(ctx, [target])
        },
      }
    }),
  }
}

function assist(res: Resource): SkillGem {
  const id = 'assist-' + res.id
  return {
    id,
    family: 'assist',
    name: '策应·' + res.name,
    rarity: 'common',
    detail: '出招时目标带有队友施加的' + res.name + '，威力 +25%',
    accepts: attack,
    available: (move, ctx) =>
      (relates(ctx, move, res, 'spends') || relates(ctx, move, res, 'checks')) && hasSource(ctx, res, true),
    effects: gemEffect<At.AfterUseSkillCheck>(id, binding => ({
      triggers: [At.AfterUseSkillCheck],
      priority: 100,
      when: ctx => {
        const { skill, pet, actualTarget } = ctx.parent
        return (
          conditions.selfUsesSkill(ctx) &&
          binding.matches(ctx, skill.baseId) &&
          !!actualTarget?.marks.some(
            m =>
              m.isActive &&
              !m.isSuppressed &&
              m.baseId === res.key &&
              !!m.appliedBy?.petId &&
              m.appliedBy.playerId === pet.owner?.id &&
              m.appliedBy.petId !== pet.id,
          )
        )
      },
      apply: ctx => contexts.skillUse.apply(ops.addPower(ctx.parent.skill.base.power / 4))(ctx),
    })),
  }
}

type Applied = At.OnAnyMarkAdded | At.OnStack | At.AfterSkillHits
function gain(res: ReturnType<typeof stackingMarks>[number], shield: boolean): SkillGem {
  const family = shield ? 'storage' : 'imprint'
  const id = family + '-' + res.id
  return {
    id,
    family,
    name: (shield ? '储能' : '加印') + '·' + res.name,
    rarity: 'rare',
    detail: shield
      ? '新增至少三层' + res.name + '时获得最大体力 10% 的护盾'
      : '实际增加' + res.name + '后额外增加一层，每招一次',
    exclusive: shield ? 'shield' : undefined,
    accepts: () => true,
    available(move, ctx) {
      if (!shield && ctx.member.gems[resourceGemId(res)]?.includes(move)) return true
      const config = ctx.mark(res.key).config
      const max = config?.maxStacks ?? 1
      if (!config?.stackable || max < (shield ? 3 : 2)) return false
      const adds = ctx
        .relations(move)
        .filter(
          relation =>
            relation.markId === res.key &&
            relation.relationType === 'adds' &&
            (relation.target === 'self'
              ? res.self !== false
              : !shield &&
                res.self !== true &&
                ['skillTarget', 'opponent', 'hitTarget'].includes(relation.target ?? '')),
        )
      return adds.some(relation =>
        relation.stackAmounts?.some(value => {
          const stacks = value === 'default' ? (config.defaultStacks ?? max) : value
          return shield ? stacks >= 3 : stacks > 0 && stacks < max
        }),
      )
    },
    effects: gemEffect<Applied>(id, binding => {
      const gains = new WeakMap<object, { target: Pet; amount: number }>()
      return {
        triggers: [At.OnAnyMarkAdded, At.OnStack, At.AfterSkillHits],
        priority: shield ? -50 : -40,
        when(ctx) {
          // The queue is gathered before generators at priority -20 run.
          // Recheck actual gains inside apply, including nested mark creation.
          if (ctx.trigger === At.AfterSkillHits)
            return conditions.selfUsesSkill(ctx) && binding.matches(ctx, ctx.parent.skill.baseId)
          const event = ctx.trigger === At.OnStack ? ctx.parent.parent : ctx.parent
          if (event.baseMark.id !== res.key) return false
          const cast = contexts.nearestSkillUse(ctx)
          if (!(cast instanceof UseSkillContext) || !enabled(ctx, cast, binding)) return false
          return (
            (event.target === cast.pet
              ? res.self !== false
              : !shield && res.self !== true && event.target === cast.actualTarget) &&
            (event.parent.source === cast.skill || event.parent.effect?.id === 'expedition/gem/' + resourceGemId(res))
          )
        },
        apply(ctx) {
          if (ctx.trigger !== At.AfterSkillHits) {
            const cast = contexts.nearestSkillUse(ctx)
            const target = ctx.trigger === At.OnStack ? ctx.parent.existingMark.owner : ctx.parent.target
            const added =
              ctx.trigger === At.OnStack
                ? ctx.parent.stackChange
                : Math.min(ctx.parent.stack, ctx.parent.baseMark.config.maxStacks)
            if (cast && target instanceof Pet && added > 0)
              gains.set(cast, { target, amount: added + (gains.get(cast)?.amount ?? 0) })
            return
          }
          const added = gains.get(ctx.parent)
          gains.delete(ctx.parent)
          if (!added || !added.target.isActive() || !added.target.isAlive) return
          if (shield) {
            if (added.amount >= 3) grantShield(ctx, binding, added.target, 'storage', added.target.stat.maxHp / 10)
            return
          }
          const mark = added.target.marks.find(m => m.isActive && m.baseId === res.key)
          if (mark && mark.stack < (mark.config.maxStacks ?? 1)) ops.addStacks(1)(ctx, [mark])
        },
      }
    }),
  }
}

function prolong({ key, id, name, self }: ReturnType<typeof timedMarks>[number]): SkillGem {
  return {
    id,
    family: 'extend',
    name: '延续·' + name,
    rarity: 'common',
    detail: '施加' + name + '的持续时间 +1 回合',
    accepts: () => true,
    available: (move, ctx) =>
      relates(ctx, move, { key, self }, 'adds') ||
      (key === 'mark_shaoshang' && !!ctx.member.gems.spark?.includes(move)),
    effects: gemEffect<At.OnBeforeAddMark>(id, binding => ({
      triggers: [At.OnBeforeAddMark],
      when(ctx) {
        const event = ctx.parent
        if (
          event.baseMark.id !== key ||
          event.duration <= 0 ||
          event.baseMark.config.persistent ||
          event.baseMark.config.isShield
        )
          return false
        const cast = contexts.nearestSkillUse(ctx)
        return (
          cast instanceof UseSkillContext &&
          enabled(ctx, cast, binding) &&
          event.target === (self ? cast.pet : cast.actualTarget) &&
          (event.parent.source === cast.skill || event.parent.effect?.id === 'expedition/gem/spark')
        )
      },
      apply(ctx) {
        contexts.addMark.apply(ops.setMarkDuration(ctx.parent.duration + 1))(ctx)
      },
    })),
  }
}
export function resourceGems(...args: Parameters<typeof resourcesIn>): readonly SkillGem[] {
  const resources = resourcesIn(...args)
  const stackable = stackingMarks(...args)
  return [
    ...resources.map(generate),
    ...resources.flatMap(r => [spending(r, false), spending(r, true)]),
    ...stackable.map(r => gain(r, false)),
    ...stackable.filter(r => r.self !== false).map(r => gain(r, true)),
    ...resources.filter(r => !r.self).map(assist),
    ...timedMarks(...args).map(prolong),
  ]
}
