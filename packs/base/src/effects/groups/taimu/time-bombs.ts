import {
  actions,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  type BaseMark,
} from '@arcadia-eternity/battle/authoring'
import { changeDamageAmount } from '../../shared/damage/damage-actions'
import { ownerHasMark } from '../../shared/marks/mark-queries'

export function buildTimeBombs(resolved: ReadonlyMap<string, BaseMark>) {
  function damageBonusOrBomb(amount: number, bombId: string) {
    const hasTimeLaw = ownerHasMark('mark_shijianfaze')
    return {
      triggers: [EffectTrigger.OnBeforeCalculateDamage, EffectTrigger.OnDamage] as const,
      markRelations: [{ operation: 'check', target: 'self', markId: 'mark_shijianfaze' }] as const,
      when: conditions.all(conditions.selfUsesSkill, ctx =>
        ctx.trigger === EffectTrigger.OnBeforeCalculateDamage
          ? hasTimeLaw(ctx)
          : !conditions.thisEffectModifiedDamage(ctx),
      ),
      apply: actions.choose(
        ctx => ctx.trigger === EffectTrigger.OnBeforeCalculateDamage,
        changeDamageAmount(amount),
        contexts.damage.select(event => event.target).apply(ops.addMark(resolved.get(bombId)!)),
      ),
    }
  }
  return defineEffects({
    effect_skill_add_damage_100_or_add_mark_shijianzhadan: damageBonusOrBomb(100, 'mark_shijianzhadan'),
    effect_skill_add_damage_50_or_add_mark_dingshizhadan: damageBonusOrBomb(50, 'mark_dingshizhadan'),
  })
}
