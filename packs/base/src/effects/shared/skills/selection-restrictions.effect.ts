import { Category, compileEffect, EffectTrigger, targets } from '@arcadia-eternity/battle/authoring'
import { effectGroup } from '@arcadia-eternity/battle/effect-loading'

@effectGroup({ id: 'selection-restrictions' })
export class SelectionRestrictionEffects {
  static build() {
    const ownerPet = targets.ownerPet.first()
    return compileEffect({
      id: 'effect_mark_disable_owner_status_skill_selection',
      triggers: [EffectTrigger.OnDetermineSelections],
      when: ctx => ctx.parent.player.activePet === ctx.read(ownerPet),
      apply: ctx => {
        const skills = ctx.parent.player.activePet.skills.filter(skill => skill.category === Category.Status)
        ctx.ops.disableSelections(
          option => option.type === 'use-skill' && skills.some(skill => skill.id === option.skill),
        )
      },
    })
  }
}
