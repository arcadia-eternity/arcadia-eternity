import { defineEffects, ops, targets } from '@arcadia-eternity/battle/authoring'
import { effectGroup } from '@arcadia-eternity/battle/effect-loading'

import { ownerPetValues } from '../attributes/pet-values'
import { onSkillHit } from '../skills/skill-events'
import { healingOnHit } from './healing-on-hit'

const owner = targets.ownerPet
const maxHp = owner.first().attribute('maxHp')
/** Native candidates share context lookup, target queries and action-time value reads. */
export const officialHealingEffects = defineEffects({
  effect_skill_heal_self_90_hp: healingOnHit(90),
  effect_skill_heal_self_quarter_if_hp_below_half: onSkillHit(
    owner.apply(ops.healByMaxHp(25)),
    ownerPetValues.hpBelowFraction(2),
  ),
  effect_skill_heal_self_quarter: healingOnHit(maxHp.map(hp => Math.floor(hp / 4))),
})

@effectGroup({ id: 'healing' })
export class HealingEffects {
  static build() {
    return officialHealingEffects
  }
}
