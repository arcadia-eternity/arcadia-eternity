import { EffectTrigger as At, Pet, UseSkillContext, effectAuthoring as sdk } from '@arcadia-eternity/battle/engine'
import { gemEffect, type GemBinding } from '../gemEffects'
import type { SkillGem } from '../gems'
import { resourcesIn, stackingMarks, relates, spentResource, type Resource } from './resourceMarks'

const { targets, contexts, conditions, ops } = sdk
function enabled(ctx: sdk.EffectFrame, cast: UseSkillContext, binding: GemBinding) {
  return ctx.read(targets.ownerPet.first()) === cast.pet && binding.matches(ctx, cast.skill.baseId)
}

function retain(resources: Resource[]): SkillGem {
  const byKey = new Map(resources.map(r => [r.key, r]))
  return {
    id: 'mark-retain',
    name: '残留',
    rarity: 'rare',
    detail: '每次出招结束时，有 40% 概率向原持有者返还本次最先消耗的资源印记 1 层',
    accepts: () => true,
    available: (move, ctx) =>
      ctx.relations(move).some(relation => {
        const res = byKey.get(relation.markId)
        if (!res || !relates(ctx, move, res, 'spends')) return false
        return (res.self ? [ctx.member] : ctx.team).some(m => m.skills.some(k => relates(ctx, k, res, 'adds')))
      }),
    effects: gemEffect<At.OnConsumeStack | At.AfterSkillHits>('mark-retain', binding => {
      const payments = new WeakMap<object, { target: Pet; res: Resource }>()
      return {
        triggers: [At.OnConsumeStack, At.AfterSkillHits],
        priority: 20,
        when(ctx) {
          if (ctx.trigger === At.AfterSkillHits) return payments.has(ctx.parent) && conditions.selfUsesSkill(ctx)
          const spent = spentResource(ctx)
          return !!spent && byKey.has(spent.key) && enabled(ctx, spent.cast, binding)
        },
        apply(ctx) {
          if (ctx.trigger !== At.AfterSkillHits) {
            const spent = spentResource(ctx)
            if (spent && !payments.has(spent.cast))
              payments.set(spent.cast, { target: spent.target, res: byKey.get(spent.key)! })
            return
          }
          const entry = payments.get(ctx.parent)
          payments.delete(ctx.parent)
          if (!entry || !ctx.parent.pet.isAlive) return
          const { target, res } = entry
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

function imprint(marks: ReturnType<typeof stackingMarks>): SkillGem {
  const byKey = new Map(marks.map(r => [r.key, r]))
  return {
    id: 'imprint',
    name: '加印',
    rarity: 'rare',
    detail: '出招结束时，首个增加层数的可叠加印记再加 1 层。护盾、特性、纹章和异常状态除外',
    accepts: () => true,
    available: (move, ctx) =>
      ctx.relations(move).some(relation => {
        if (relation.relationType !== 'adds') return false
        const res = byKey.get(relation.markId)
        if (!res) return false
        const eligible =
          relation.target === 'self'
            ? res.self !== false
            : res.self !== true && ['skillTarget', 'opponent', 'hitTarget'].includes(relation.target ?? '')
        if (!eligible) return false
        const config = ctx.mark(res.key).config
        const max = config?.maxStacks ?? 1
        return relation.stackAmounts?.some(value => {
          const stacks = value === 'default' ? (config?.defaultStacks ?? max) : value
          return stacks > 0 && stacks < max
        })
      }),
    effects: gemEffect<At.OnAnyMarkAdded | At.OnStack | At.AfterSkillHits>('imprint', binding => {
      const gains = new WeakMap<object, { key: string; target: Pet }>()
      return {
        triggers: [At.OnAnyMarkAdded, At.OnStack, At.AfterSkillHits],
        priority: -40,
        when(ctx) {
          if (ctx.trigger === At.AfterSkillHits)
            return conditions.selfUsesSkill(ctx) && binding.matches(ctx, ctx.parent.skill.baseId)
          const event = ctx.trigger === At.OnStack ? ctx.parent.parent : ctx.parent
          const res = byKey.get(event.baseMark.id)
          const cast = contexts.nearestSkillUse(ctx)
          if (
            !res ||
            !(cast instanceof UseSkillContext) ||
            event.parent.source !== cast.skill ||
            !enabled(ctx, cast, binding)
          )
            return false
          return event.target === cast.pet
            ? res.self !== false
            : res.self !== true && event.target === cast.actualTarget
        },
        apply(ctx) {
          if (ctx.trigger !== At.AfterSkillHits) {
            const cast = contexts.nearestSkillUse(ctx)
            const event = ctx.trigger === At.OnStack ? ctx.parent.parent : ctx.parent
            const added = ctx.trigger === At.OnStack ? ctx.parent.stackChange : ctx.parent.stack
            if (cast && event.target instanceof Pet && added > 0 && !gains.has(cast))
              gains.set(cast, { key: event.baseMark.id, target: event.target })
            return
          }
          const added = gains.get(ctx.parent)
          gains.delete(ctx.parent)
          if (!added || !added.target.isActive() || !added.target.isAlive) return
          const mark = added.target.marks.find(m => m.isActive && m.baseId === added.key)
          if (mark && mark.stack < (mark.config.maxStacks ?? 1)) ops.addStacks(1)(ctx, [mark])
        },
      }
    }),
  }
}
export function resourceGems(...args: Parameters<typeof resourcesIn>): readonly SkillGem[] {
  return [retain(resourcesIn(...args)), imprint(stackingMarks(...args))]
}
