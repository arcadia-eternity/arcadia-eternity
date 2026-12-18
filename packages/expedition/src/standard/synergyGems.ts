import { resourceGems } from './resourceGems'
import { AddMarkContext, EffectTrigger as At, effectAuthoring as sdk } from '@arcadia-eternity/battle/engine'
import { gemEffect } from '../gemEffects'
import type { GemOfferContext, SkillGem } from '../gems'
import { attack, burned, canAmplify, strikeBonus } from './skillEffects'

const { targets, contexts, ops } = sdk
const supplies = (ctx: GemOfferContext, skill: string, id: string) =>
  ctx.relations(skill).some(r => r.markId === id && r.relationType === 'adds')
export const synergyGems: readonly SkillGem[] = [
  ...resourceGems,
  {
    id: 'scorch',
    name: '趁热',
    rarity: 'common',
    detail: '每段命中前对手已烧伤，该段威力 +30%',
    accepts: attack,
    available: (_, ctx) =>
      ctx.team.some(m => m.skills.some(k => supplies(ctx, k, 'mark_shaoshang') || m.gems.spark?.includes(k))),
    offerWhen: canAmplify,
    effects: strikeBonus('scorch', ctx => (burned(ctx) ? 0.3 : 0)),
  },
  {
    id: 'warmth',
    name: '余温',
    rarity: 'common',
    detail: '本招新造成烧伤后回复 35 怒，每招一次',
    accepts: () => true,
    available: (move, ctx) => supplies(ctx, move, 'mark_shaoshang') || ctx.member.gems.spark?.includes(move) === true,
    effects: gemEffect<At.OnAnyMarkAdded | At.AfterSkillHits>('warmth', binding => {
      // Stack refreshes do not create a new mark. Require the actual source
      // pet as well, so an unrelated reaction cannot award the caster rage.
      const ignited = new WeakSet<object>()
      return {
        triggers: [At.OnAnyMarkAdded, At.AfterSkillHits],
        priority: -100,
        apply(ctx) {
          const cast = contexts.nearestSkillUse(ctx)
          if (!cast || cast.pet !== ctx.read(targets.ownerPet.first()) || !binding.matches(ctx, cast.skill.baseId))
            return
          if (ctx.parent instanceof AddMarkContext) {
            if (
              ctx.parent.target === cast.actualTarget &&
              ctx.parent.baseMark.id === 'mark_shaoshang' &&
              (ctx.parent.parent.source === cast.skill || ctx.parent.parent.effect?.id === 'expedition/gem/spark')
            )
              ignited.add(cast)
            return
          }
          if (ignited.delete(cast) && burned(ctx)) targets.ownerPet.apply(ops.addRage(35))(ctx)
        },
      }
    }),
  },
]
