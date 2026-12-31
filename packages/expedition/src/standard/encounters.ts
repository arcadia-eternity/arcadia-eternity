import type { ExpeditionContent } from '../content'
import type { EncounterRules } from '../run/encounters'
import type { Run } from '../run/state'
import { soloStars } from './starRoster'
import { formationPolicy, soloPolicy } from './starPolicies'
import { reservation } from '../world/contracts'
import { finaleEncounter, guardianEncounter } from './bosses'
import { sptEncounter } from './spt'
import { tacticsId } from './tactics'
import { treasureEligible } from './treasure'

// An explicit stage owns its fight. Otherwise use the scheduled encounter's rules.
export function encounterRules(
  content: ExpeditionContent | Pick<ExpeditionContent, 'events'> | undefined,
  run: Run,
): EncounterRules & { policy: string } {
  if (run.phase.kind !== 'battle') throw Error('No encounter')
  const { encounter } = run.phase
  if (encounter.loaners || encounter.lineup || encounter.ally) {
    const match = content?.events.find(event => event.id === run.visit?.id)?.friendly
    return { policy: match?.policy ?? 'offensive' }
  }
  const booking = reservation(run)
  if (run.story === 'stargazer' && run.wins >= 56 && run.wins < 59 && soloStars.has(encounter.enemies[0].species)) {
    return { policy: run.wins === 58 ? formationPolicy : soloPolicy, openingRage: 20, history: { capacity: 512 } }
  }
  const stageRules = booking?.arrived
    ? content?.events.find(e => e.id === booking.id)?.battle?.(encounter, booking.stage)
    : undefined
  const spt =
    content &&
    'world' in content &&
    run.themedTrainers &&
    !booking?.arrived &&
    treasureEligible(content, encounter, run.wins + 1)
      ? sptEncounter(content.index, encounter.enemies[0], run.wins)
      : undefined
  const rules = stageRules ?? spt ?? (content && (finaleEncounter(run) ?? guardianEncounter(run)))
  const { kind, trainer } = encounter
  const policy =
    rules?.policy ??
    (run.themedTrainers || trainer
      ? tacticsId(trainer ?? (kind === 'champion' || kind === 'leader' ? kind : 'wild'))
      : 'offensive')
  if (kind === 'leader') return { ...rules, policy, lead: { divisions: 2, ...rules?.lead } }
  return { ...rules, policy }
}
