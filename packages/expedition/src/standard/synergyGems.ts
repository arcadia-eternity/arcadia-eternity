import { EffectTrigger as At, effectAuthoring as sdk } from '@arcadia-eternity/battle/engine'
import { gemEffect } from '../gemEffects'
import type { GemOfferContext, SkillGem } from '../gems'
import { attack, bound, burned } from './skillEffects'

const { targets, contexts, conditions, ops } = sdk
const supplies = (ctx: GemOfferContext, skill: string, id: string) =>
  ctx.relations(skill).some(r => r.markId === id && r.relationType === 'adds')
const uses = (ctx: GemOfferContext, skill: string, id: string, self: boolean) =>
  ctx
    .relations(skill)
    .some(
      r =>
        r.markId === id &&
        r.relationType === 'consumes' &&
        (self ? r.target === 'self' : ['skillTarget', 'opponent', 'hitTarget'].some(t => r.target === t)),
    )

// The selected resource is part of the saved gem identity. Removing a teammate
// later cannot retarget an existing gem or an already purchased upgrade.
function generator(key: string, resource: string, label: string, self: boolean): SkillGem {
  const percent = self ? 30 : 40
  return {
    id: key,
    name: (self ? '补给' : '破绽') + '·' + label,
    rarity: 'rare',
    accepts: attack,
    detail: '命中后有 ' + percent + '% 概率给' + (self ? '自己' : '对手') + '一层' + label + '，每招一次',
    available(move, ctx) {
      if (supplies(ctx, move, resource)) return false
      const pool = self ? ctx.moves : ctx.team.flatMap(m => m.skills)
      return pool.some(skill => uses(ctx, skill, resource, self))
    },
    effects: gemEffect<At.AfterSkillHits>(key, binding => ({
      triggers: [At.AfterSkillHits],
      when: ctx => bound(binding)(ctx) && ctx.parent.landedHitCount > 0,
      apply(ctx) {
        const target = self ? ctx.parent.pet : ctx.parent.actualTarget
        const mark = binding.mark(resource)
        if (
          !target?.isAlive ||
          target.marks.some(m => m.isActive && m.baseId === resource && m.stack >= mark.config.maxStacks)
        )
          return
        if (conditions.chance(percent)(ctx))
          (self ? targets.ownerPet : targets.skillTarget).apply(ops.addMark(mark, { stack: 1 }))(ctx)
      },
    })),
  }
}

export const synergyGems: readonly SkillGem[] = [
  generator('weakness', 'mark_ruodianjihao', '弱点记号', false),
  generator('honeycomb', 'mark_fengwen', '蜂纹', false),
  generator('ripple', 'mark_shuiwenzhenji', '水纹震击', true),
  {
    id: 'scorch',
    name: '趁热',
    rarity: 'common',
    detail: '每段命中前对手已烧伤，该段威力 +30%',
    accepts: attack,
    available: (_, ctx) =>
      ctx.team.some(m => m.skills.some(k => supplies(ctx, k, 'mark_shaoshang') || m.gems.spark?.includes(k))),
    effects: gemEffect<At.BeforeHit | At.OnHit>('scorch', binding => {
      const bonus = new WeakMap<object, number>()
      return {
        triggers: [At.BeforeHit, At.OnHit],
        when: bound(binding),
        priority: 100,
        apply(ctx) {
          const cast = ctx.parent
          if (ctx.trigger === At.BeforeHit) {
            if (!burned(ctx)) return
            const amount = cast.power * 0.3
            bonus.set(cast, amount)
            contexts.skillUse.apply(ops.addPower(amount))(ctx)
          } else {
            const amount = bonus.get(cast)
            if (amount) contexts.skillUse.apply(ops.addPower(-amount))(ctx)
            bonus.delete(cast)
          }
        },
      }
    }),
  },
  {
    id: 'warmth',
    name: '余温',
    rarity: 'common',
    detail: '本招新造成烧伤后回复 35 怒，每招一次',
    accepts: () => true,
    available: (move, ctx) => supplies(ctx, move, 'mark_shaoshang') || ctx.member.gems.spark?.includes(move) === true,
    effects: gemEffect<At.BeforeMultiHit | At.AfterSkillHits>('warmth', binding => {
      const already = new WeakSet<object>()
      return {
        triggers: [At.BeforeMultiHit, At.AfterSkillHits],
        when: bound(binding),
        priority: -100,
        apply(ctx) {
          if (ctx.trigger === At.BeforeMultiHit) {
            if (burned(ctx)) already.add(ctx.parent)
            return
          }
          if (ctx.parent.landedHitCount && !already.has(ctx.parent) && burned(ctx))
            targets.ownerPet.apply(ops.addRage(35))(ctx)
        },
      }
    }),
  },
]
