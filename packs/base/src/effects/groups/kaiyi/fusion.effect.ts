import {
  conditions,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  type Pet,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { onSkillHit } from '../../shared/skills/skill-events'

function isFusedKaiyi(actor: Pet) {
  return !!actor.fusion && actor.base === actor.originalSpecies && actor.base.id === 'pet_kaiyi'
}

const partnerSpecies = new Map([
  ['pet_leiyi', 'pet_kaisa'],
  ['pet_kaisa', 'pet_leiyi'],
])

const partner = targets.ownerPet
  .flatMap(actor => {
    const side = actor.owner
    if (side?.battle?.format !== 'singles' || actor.fusion || actor.base !== actor.originalSpecies) return []
    const other = partnerSpecies.get(actor.originalSpecies.id)
    if (!other) return []
    return side.team.filter(
      pet =>
        pet.base.id === other && pet.isAlive && pet.currentHp > 0 && !pet.fusion && pet.base === pet.originalSpecies,
    )
  })
  .first()

const skills = [
  'skill_baoyan_100',
  'skill_kaisazhiyan_130',
  'skill_shunleitianxian_160',
  'skill_jiguangren_140',
  'skill_leimingyanpozhan',
]

@effectGroup({ id: 'kaiyi' })
export class FusionEffects {
  static build() {
    const instantKill = numberParam({ default: 5, tags: ['mark_effect_probability'] })
    return defineEffects({
      effect_skill_require_living_thunder_fire_partner_in_singles: {
        triggers: [EffectTrigger.OnDetermineSelections, EffectTrigger.BeforeUseSkillCheck],
        when: ctx => !isFusedKaiyi(ctx.parent.pet),
        apply: targets.sourceSkill.apply(ops.requireFusionPartner(partner)),
      },
      effect_skill_fuse_thunder_fire_pair_after_hit: {
        triggers: [EffectTrigger.SkillUseEnd],
        when: ctx => conditions.selfUsesSkill(ctx) && ctx.parent.landedHitCount > 0 && !ctx.parent.pet.fusion,
        apply: targets.ownerPet.apply(
          ops.fuse(partner, (first, second) => {
            const [thunder, fire] = first.species === 'pet_leiyi' ? [first, second] : [second, first]
            const marks = ['mark_heti', 'mark_leishenjuexing']
            if (thunder.emblem === 'mark_emblem_juexing' && fire.emblem === 'mark_emblem_yangyan') {
              marks.push('mark_shunsha')
            }
            return {
              species: 'pet_kaiyi',
              skills,
              marks,
              // The engine caps HP at the new form's own maximum after applying the initiator's training.
              currentHp: Number.MAX_SAFE_INTEGER,
              rage: Math.min(first.maxRage, first.rage + 5),
            }
          }),
        ),
      },
      effect_mark_faint_both_fusion_members_on_expiry_or_defeat: {
        triggers: [EffectTrigger.OnMarkDurationEnd, EffectTrigger.OnDefeat],
        when: ctx => ctx.trigger === EffectTrigger.OnMarkDurationEnd || conditions.ownerIsDefeated(ctx),
        apply: targets.ownerPet.apply(ops.separate({ first: { hp: 0 }, second: { hp: 0 } })),
      },
      effect_mark_execute_target_on_attacking_hit_5_percent: {
        ...onSkillHit(
          targets.skillTarget.apply(ops.executeKill()),
          ctx => ctx.parent.category !== 'Status' && !!ctx.parent.actualTarget?.isAlive,
          conditions.chance(instantKill),
        ),
        parameters: { chance: instantKill },
      },
    })
  }
}
