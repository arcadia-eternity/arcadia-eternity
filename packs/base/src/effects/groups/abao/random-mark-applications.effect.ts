import { defineEffects, selectFrom, targets } from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { markOnHit } from '../../shared/marks/apply-mark'
import { requireMark } from '../../shared/marks/mark-queries'

export const randomMarkApplicationDependencies = Object.freeze(['mark_zhaocai', 'mark_jinbao'] as const)

/** Explicit candidate only; dependency closure and production admission are separate gates. */
@effectGroup({ id: 'random-mark-applications' })
export class RandomMarkApplicationsEffects {
  static build(context: Pick<EffectLoadingContext, 'marks'>) {
    const marks = context.marks

    const choices = randomMarkApplicationDependencies.map(id => requireMark(marks, id))
    const luckyMark = selectFrom(choices).shuffled().first()
    return defineEffects({
      effect_skill_add_mark_zhaocai_or_jinbao: markOnHit(targets.ownerPet, luckyMark),
    })
  }
}
