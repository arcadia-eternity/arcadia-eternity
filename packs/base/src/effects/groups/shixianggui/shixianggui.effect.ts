import {
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { physicalOrSpecialDamage, specialDamage } from '../../shared/damage/damage-conditions'
import { preventedBySourceMark } from '../../shared/damage/damage-result'
import { markOnHit } from '../../shared/marks/apply-mark'
import { ownerHasActiveMark, requireMark, sourceMarkOnLastTurn } from '../../shared/marks/mark-queries'
import { afterSkillCheck, beforeSkillHit } from '../../shared/skills/skill-events'
import { actualSkillTarget } from '../../shared/skills/skill-queries'

const STONE_FORM = 'mark_shixiangxingtai'
const DEMON_FORM = 'mark_mohuaxingtai'
const DEMON_SKIN = 'mark_mohuapifu'
const DEMON_STONE = 'mark_ability_moshi'
const PETRIFICATION = 'mark_shihua'

const hasStoneForm = ownerHasActiveMark(STONE_FORM)
const hasDemonForm = ownerHasActiveMark(DEMON_FORM)
const hasDemonStone = ownerHasActiveMark(DEMON_STONE)
const demonFormCountsAsStone = conditions.all(hasDemonForm, hasDemonStone)
const benefitsFromStoneForm = conditions.any(hasStoneForm, demonFormCountsAsStone)
const petrification = numberParam({ default: 50, tags: ['skill_effect_probability'] })
const incomingSpecialAttack = conditions.all(
  conditions.selfBeDamaged,
  specialDamage,
  contexts.damage.condition((_, hits) => hits.some(hit => hit.origin.trigger !== 'effect')),
)

@effectGroup({ id: 'shixianggui' })
export class ShixiangguiEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const stoneForm = requireMark(marks, STONE_FORM)
    const demonForm = requireMark(marks, DEMON_FORM)
    const demonSkin = requireMark(marks, DEMON_SKIN)
    const petrified = requireMark(marks, PETRIFICATION)

    return defineEffects({
      effect_skill_add_mark_shixiangxingtai: markOnHit(targets.ownerPet, stoneForm),
      effect_skill_add_mark_mohuaxingtai: markOnHit(targets.ownerPet, demonForm),
      effect_skill_add_mark_mohuapifu: markOnHit(targets.ownerPet, demonSkin),
      effect_skill_set_multihit_4_if_shixiangxingtai_or_moshi_mohuaxingtai: afterSkillCheck(
        contexts.skillUse.apply(ops.setMultihit(4)),
        benefitsFromStoneForm,
      ),
      effect_skill_add_power_50_per_shixiangxingtai_and_moshi_mohuaxingtai: afterSkillCheck(ctx => {
        const bothFormsCount = hasStoneForm(ctx) && demonFormCountsAsStone(ctx)
        contexts.skillUse.apply(ops.addPower(bothFormsCount ? 100 : 50))(ctx)
      }, benefitsFromStoneForm),
      effect_skill_raise_def_1_stage_per_shixiangxingtai_and_moshi_mohuaxingtai: beforeSkillHit(ctx => {
        const bothFormsCount = hasStoneForm(ctx) && demonFormCountsAsStone(ctx)
        targets.ownerPet.apply(ops.changeStatStage('def', bothFormsCount ? 2 : 1))(ctx)
      }, benefitsFromStoneForm),
      effect_skill_add_mark_opponent_shihua_50_percent_if_mohuaxingtai: {
        triggers: [EffectTrigger.OnHit],
        parameters: { petrification },
        when: conditions.all(conditions.selfUsesSkill, hasDemonForm, conditions.chance(petrification)),
        apply: actualSkillTarget.apply(ops.addMark(petrified)),
      },
      effect_mark_reduce_incoming_attack_damage_25_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, physicalOrSpecialDamage),
        apply: changeDamagePercent(-25),
      },
      effect_mark_reduce_incoming_attack_damage_35_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, physicalOrSpecialDamage),
        apply: changeDamagePercent(-35),
      },
      effect_mark_heal_owner_10_percent_max_hp_at_turn_end: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.ownerIsActive,
        apply: targets.ownerPet.apply(ops.heal(targets.ownerPet.first().map(pet => Math.floor(pet.stat.maxHp / 10)))),
      },
      effect_mark_heal_both_active_pets_25_percent_max_hp_on_last_turn: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.all(conditions.ownerIsActive, sourceMarkOnLastTurn),
        apply: ctx => {
          targets.ownerPet.apply(ops.heal(targets.ownerPet.first().map(pet => Math.floor(pet.stat.maxHp / 4))))(ctx)
          targets.opponentActive.apply(
            ops.heal(targets.opponentActive.first().map(pet => Math.floor(pet.stat.maxHp / 4))),
          )(ctx)
        },
      },
      effect_mark_prevent_special_attack_damage_50_percent: {
        triggers: [EffectTrigger.OnDamageReplacement],
        when: incomingSpecialAttack,
        apply: contexts.damage.apply(ops.preventDamage({ fraction: 0.5 })),
      },
      effect_mark_reflect_prevented_special_attack_damage: {
        triggers: [EffectTrigger.OnDamagePrevented],
        when: conditions.selfBeDamaged,
        apply: ctx => {
          const prevented = preventedBySourceMark(ctx)
          if (prevented > 0) targets.damageOriginPet.apply(ops.dealDamage(prevented))(ctx)
        },
      },
      effect_emblem_immune_mark_shihua: {
        triggers: [EffectTrigger.OnBeforeAddMark],
        when: conditions.all(
          conditions.ownerReceivesMark,
          contexts.addMark.condition((_, events) => events[0]?.baseMark.id === PETRIFICATION),
        ),
        apply: contexts.addMark.apply(ops.disableContext()),
      },
    })
  }
}
