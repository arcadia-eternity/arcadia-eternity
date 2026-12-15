import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { attributeModifierPoints, compileEffect, numberParam, ops } from '@arcadia-eternity/battle/authoring'
import { modifySkills } from '../../shared/skills/skill-modifiers'

@effectGroup({ id: 'emblem-skill-cost' })
export class EmblemSkillCostEffects {
  static build() {
    const reduction = numberParam({ default: 5 })
    return compileEffect({
      id: 'effect_emblem_yinji_reduce_rage_cost_xinzhiyinji',
      parameters: { reduction },
      ...modifySkills(
        ['skill_xinzhiyinji', 'skill_xuehongyinji'],
        ops.addSkillAttributeModifier(
          'rage',
          'delta',
          reduction.map(amount => attributeModifierPoints(-amount)),
        ),
      ),
    })
  }
}
