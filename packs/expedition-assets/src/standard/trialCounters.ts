import {
  effectAuthoring as sdk,
  EffectTrigger as At,
  type ContentPrototypeData,
  type TrustedEffectFactory,
  type effectId,
} from '@arcadia-eternity/battle/engine'
import { spentResource } from './resourceMarks'

export const markId = (resource: string) => 'expedition/trial/' + resource
export const counter = 'expedition/trial-debit' as effectId
type Spend = At.OnConsumeStack

// The first stack is a non-spendable anchor. The normal host snapshot owns
// these totals until settlement, so a reconnect never replays an old debit.
export function createTrialCounters(resources: ReadonlySet<string>) {
  const markIds = [...resources].map(markId)
  return {
    markIds,
    effectIds: [counter],
    extend(base: ContentPrototypeData): ContentPrototypeData {
      return {
        ...base,
        marks: [
          ...base.marks,
          ...markIds.map(id => ({
            id,
            scope: 'pet' as const,
            config: {
              persistent: true,
              destroyable: false,
              keepOnSwitchOut: true,
              defaultStacks: 1,
              maxStacks: Number.MAX_SAFE_INTEGER,
            },
            effect: [counter],
          })),
        ],
      }
    },
    effects(parent: TrustedEffectFactory): TrustedEffectFactory {
      return marks => {
        const original = parent(marks)
        const effects = new Map(original.effects)
        if (effects.has(counter)) throw Error('Duplicate trial counter')
        effects.set(
          counter,
          sdk.compileEffect<Spend>({
            id: counter,
            triggers: [At.OnConsumeStack],
            apply(ctx) {
              const debit = spentResource(ctx)
              if (!debit) return
              const source = ctx.read(sdk.targets.sourceMark.first())
              if (source?.owner === debit.cast.pet && source.baseId === markId(debit.key))
                sdk.targets.sourceMark.apply(sdk.ops.addStacks(debit.amount))(ctx)
            },
          }),
        )
        return { ...original, effects }
      }
    },
  }
}
