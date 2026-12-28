import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import {
  defineEffects,
  EffectTrigger,
  conditions,
  numberParam,
  ops,
  targets,
  values,
  type Condition,
  type Trigger,
} from '@arcadia-eternity/battle/authoring'
import { ownerHasMark } from '../marks/mark-queries'
import { skillDefeatsOpponent } from '../skills/skill-events'

function healing<T extends Trigger>(on: T, divisor: number, when: Condition<T> = conditions.selfUsesSkill) {
  const parameters = { divisor: numberParam({ default: divisor }) }
  const amount = values.combine(targets.ownerPet.first().attribute('maxHp'), parameters.divisor, (hp, divisor) =>
    Math.floor(hp / divisor),
  )
  return {
    triggers: [on] as const,
    priority: 0,
    parameters,
    when,
    apply: targets.ownerPet.apply(ops.heal(amount)),
  }
}

/** Finite divisions retain legacy flooring; a zero divisor is rejected by the shared numeric action boundary. */
@effectGroup({ id: 'fractional-healing' })
export class FractionalHealingEffects {
  static build() {
    return defineEffects({
      effect_skill_heal_self_1_6_max_hp: healing(EffectTrigger.OnHit, 6),
      effect_skill_heal_quarter_if_guanghuilingyu: healing(
        EffectTrigger.OnHit,
        4,
        conditions.all(conditions.selfUsesSkill, ownerHasMark('mark_guanghuilingyu')),
      ),
      effect_skill_heal_self_1_6_max_hp_on_defeat_opponent: healing(EffectTrigger.OnDefeat, 6, skillDefeatsOpponent),
    })
  }
}
