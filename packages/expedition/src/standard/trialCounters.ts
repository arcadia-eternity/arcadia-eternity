import { trialSkills } from '../profile/trials'
import type { InitialMark } from '@arcadia-eternity/battle/engine'
import type { PlayerMessage } from '@arcadia-eternity/const'
import type { ExpeditionContent } from '../content'
import type { BattleEvidence } from '../run/evidence'
import type { Member } from '../run/member'
import { trialRules } from './trials'
import { counter, markId, createTrialCounters } from '@arcadia-eternity/expedition-assets/battle/standard/trialCounters'

const resources = new Set(
  [...trialRules.values()].flatMap(rule => (rule.progress?.kind === 'spent' ? [rule.progress.id] : [])),
)
export const trialCounters = createTrialCounters(resources)

export function trialOpening(content: ExpeditionContent | undefined, member: Member): InitialMark[] {
  if (!content?.index.effectIds.includes(counter)) return []
  const ids = new Set<string>()
  const family = content.forSpecies(member.species)
  if (!family) return []
  for (const skill of trialSkills(content, family)) {
    const metric = content.trial(skill)?.progress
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
