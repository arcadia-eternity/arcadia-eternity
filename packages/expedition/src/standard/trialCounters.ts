import {
  effectAuthoring as sdk,
  EffectTrigger as At,
  type ContentPrototypeData,
  type TrustedEffectFactory,
  type InitialMark,
  type effectId,
} from '@arcadia-eternity/battle/engine'
import type { PlayerMessage } from '@arcadia-eternity/const'
import type { ExpeditionContent } from '../content'
import type { BattleEvidence } from '../run/evidence'
import type { Member } from '../run/member'
import { spentResource } from './resourceMarks'
import { trialRules } from './trials'

const resources = new Set(
  [...trialRules.values()].flatMap(rule => (rule.progress?.kind === 'spent' ? [rule.progress.id] : [])),
)
const markId = (resource: string) => 'expedition/trial/' + resource
const counter = 'expedition/trial-debit' as effectId
const markIds = [...resources].map(markId)
type Spend = At.OnConsumeStack | At.OnRemoveMark

// The first stack is a non-spendable anchor. The normal host snapshot owns
// these totals until settlement, so a reconnect never replays an old debit.
export const trialCounters = {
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
          triggers: [At.OnConsumeStack, At.OnRemoveMark],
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

export function trialOpening(content: ExpeditionContent | undefined, member: Member): InitialMark[] {
  if (!content?.index.effectIds.includes(counter)) return []
  const ids = new Set<string>()
  for (const s of content.index.getSpecies(member.species).learnable_skills) {
    if (!s.hidden) continue
    const metric = content.trial(s.skill_id)?.progress
    if (metric?.kind === 'spent' && resources.has(metric.id)) ids.add(markId(metric.id))
  }
  return [...ids].map(baseId => ({ baseId }))
}

export function resolveTrialSpending(side: PlayerMessage, facts: BattleEvidence) {
  for (const pet of side.team ?? []) {
    const row = facts.find(r => r.member === pet.id)
    if (!row) continue
    for (const key of resources) {
      const value = pet.marks.find(m => m.baseId === markId(key))?.stack
      if (value && value > 1) (row.spent ??= {})[key] = value - 1
    }
  }
}
