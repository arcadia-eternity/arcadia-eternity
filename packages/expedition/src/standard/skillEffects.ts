import {
  AttackTargetOpinion,
  Category,
  EffectTrigger as At,
  effectAuthoring as sdk,
  defineEffectState,
  UseSkillContext,
  sha256Hex,
} from '@arcadia-eternity/battle/engine'
import type { Move, SkillGem } from '../gems'
import { gemEffect, type GemBinding } from '../gemEffects'

const { conditions, contexts, targets, ops } = sdk
export const attack = (s: Pick<Move, 'power' | 'category' | 'target'>) =>
  s.power > 0 &&
  s.target !== AttackTargetOpinion.self &&
  (s.category === Category.Physical || s.category === Category.Special)
const multi = (s: Move) => attack(s) && (Array.isArray(s.multihit) ? s.multihit[1] : (s.multihit ?? 1)) > 1
const plain = (s: Parameters<NonNullable<SkillGem['offerWhen']>>[0]) => !s.effect?.length && !s.behaviors?.length
export const bound = ({ skills }: GemBinding) =>
  contexts.skillUse.condition(
    (ctx, uses) => conditions.selfUsesSkill(ctx) && uses.some(c => skills(ctx).includes(c.skill.baseId)),
  )
const spent = (key: string, id: string) =>
  defineEffectState({ id: 'expedition:' + key + '/' + sha256Hex(id), type: 'boolean', default: false })
const stages = ['atk', 'spa', 'spe', 'def', 'spd'] as const
const defenses = ['def', 'spd'] as const
const burn = 'mark_shaoshang'
export const burned = targets.skillTargetMarks.byMarkId(burn).condition((_, list) => list.some(m => m.isActive))

export const advancedGems: readonly SkillGem[] = [
  {
    id: 'breakthrough',
    name: '破势',
    detail: '抢先命中时削弱目标最高的正能力等级 1 级',
    rarity: 'rare',
    accepts: s => attack(s) && (s.priority ?? 0) > 0,
    effects: gemEffect<At.BeforeHit>('breakthrough', binding => ({
      triggers: [At.BeforeHit],
      when: conditions.all(bound(binding), conditions.firstSkillThisTurn),
      apply(ctx) {
        if (ctx.parent.landedHitCount !== 1) return
        let high = 0,
          stat: (typeof stages)[number] | undefined
        const marks = ctx.read(targets.skillTargetMarks.all())
        for (const key of stages) {
          const mark = marks.find(m => m.isActive && m.baseId === 'stat_stage_' + key + '_up')
          if (mark && 'level' in mark && typeof mark.level === 'number' && mark.level > high) {
            high = mark.level
            stat = key
          }
        }
        if (stat) targets.skillTarget.apply(ops.changeStatStage(stat, -1))(ctx)
      },
    })),
  },
  {
    id: 'pressure',
    name: '步步紧逼',
    detail: '第二段起每段威力递增 10%，最高 +40%',
    rarity: 'rare',
    accepts: multi,
    offerWhen: plain,
    effects: gemEffect<At.BeforeHit | At.OnHit>('pressure', binding => {
      // The cast carries power through misses. Undo only our strike-local delta after the hit.
      const bonus = new WeakMap<object, number>()
      return {
        triggers: [At.BeforeHit, At.OnHit],
        when: bound(binding),
        apply(ctx) {
          const cast = ctx.parent
          const amount =
            ctx.trigger === At.BeforeHit
              ? (cast.power * Math.min(4, cast.currentHitCount - 1)) / 10
              : -(bonus.get(cast) ?? 0)
          if (ctx.trigger === At.BeforeHit) bonus.set(cast, amount)
          else bonus.delete(cast)
          if (amount) contexts.skillUse.apply(ops.addPower(amount))(ctx)
        },
      }
    }),
  },
  {
    id: 'all-in',
    name: '孤注一掷',
    detail: '必杀威力 +35%，使用后双防各降 1 级',
    rarity: 'epic',
    accepts: s => s.category === Category.Climax && s.power > 0,
    adjustments: [{ attribute: 'power', mode: 'percent', value: 35 }],
    effects: gemEffect<At.SkillUseEnd>('all-in', binding => ({
      triggers: [At.SkillUseEnd],
      when: bound(binding),
      apply(ctx) {
        for (const stat of defenses) targets.ownerPet.apply(ops.changeStatStage(stat, -1))(ctx)
      },
    })),
  },
  {
    id: 'spark',
    name: '火种',
    detail: '每段命中有 15% 概率烧伤，已有烧伤不刷新',
    rarity: 'rare',
    accepts: multi,
    offerWhen: plain,
    effects: gemEffect<At.OnHit>('spark', binding => ({
      triggers: [At.OnHit],
      when: ctx => bound(binding)(ctx) && !burned(ctx) && conditions.chance(15)(ctx),
      apply: targets.skillTarget.apply(ops.addMark(binding.mark(burn))),
    })),
  },
  {
    id: 'overload',
    name: '过载',
    detail: '威力翻倍，每战只能出招一次',
    rarity: 'legendary',
    accepts: s => attack(s) && !s.priority && !multi(s),
    offerWhen: plain,
    exclusive: 'initiative',
    adjustments: [{ attribute: 'power', mode: 'percent', value: 100 }],
    effects: {
      ...gemEffect<At.AfterUseSkillCheck>('overload', binding => ({
        triggers: [At.AfterUseSkillCheck],
        when: bound(binding),
        apply(ctx) {
          ctx.ops.setEffectState(spent('overload', ctx.parent.skill.baseId), true)
        },
      })),
      ...gemEffect<At.OnDetermineSelections>('overload-lock', binding => ({
        triggers: [At.OnDetermineSelections],
        apply(ctx) {
          const pet = ctx.read(targets.ownerPet.first())
          if (!pet || ctx.parent.player.activePet !== pet) return
          const used = binding.skills(ctx).filter(id => ctx.getEffectState(spent('overload', id)))
          ctx.ops.disableSelections(
            o => o.type === 'use-skill' && pet.skills.some(m => m.id === o.skill && used.includes(m.baseId)),
          )
        },
      })),
    },
  },
  {
    id: 'echo',
    name: '回响',
    detail: '每战首次主动命中且双方仍在场时，免怒再用一次',
    rarity: 'legendary',
    accepts: attack,
    offerWhen: plain,
    effects: gemEffect<At.SkillUseEnd>('echo', binding => ({
      triggers: [At.SkillUseEnd],
      when: bound(binding),
      apply(ctx) {
        const cast = ctx.parent
        if (
          !(cast instanceof UseSkillContext) ||
          cast.triggered ||
          !cast.landedHitCount ||
          !cast.pet.isAlive ||
          !cast.pet.isActive() ||
          !cast.actualTarget?.isAlive ||
          !cast.actualTarget.isActive()
        )
          return
        const flag = spent('echo', cast.skill.baseId)
        if (ctx.getEffectState(flag)) return
        ctx.ops.setEffectState(flag, true)
        contexts.skillUse.apply(
          ops.castSkill(contexts.skillUse.select(use => use.skill).first(), { target: 'same', rageCost: 'free' }),
        )(ctx)
      },
    })),
  },
]
