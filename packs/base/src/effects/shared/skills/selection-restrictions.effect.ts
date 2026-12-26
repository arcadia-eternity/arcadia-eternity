import { Category, compileEffect, EffectTrigger, ops, targets } from '@arcadia-eternity/battle/authoring'
import { effectGroup } from '@arcadia-eternity/battle/effect-loading'

@effectGroup({ id: 'selection-restrictions' })
export class SelectionRestrictionEffects {
  static build() {
    const ownerPet = targets.ownerPet.first()
    return compileEffect({
      id: 'effect_mark_disable_owner_status_skill_selection',
      triggers: [EffectTrigger.OnDetermineSelections],
      when: ctx => ctx.parent.pet === ctx.read(ownerPet),
      apply: targets.selfPlayer.apply(
        ops.disableSelections(
          (option, player) =>
            option.type === 'use-skill' &&
            player.team.some(pet =>
              pet.skills.some(skill => skill.id === option.skill && skill.category === Category.Status),
            ),
        ),
      ),
    })
  }
}
