import { thunderDuel, thunderFlash } from '@arcadia-eternity/expedition-assets/battle/standard/thunderDuel'
import type { BattlePolicy } from '@arcadia-eternity/battle/engine'
import type { Run, Encounter } from '../run/state'
import { tactics } from './tactics'

const fallback = tactics('wild')
export const thunderPolicy: BattlePolicy = {
  decide(ctx) {
    return (
      ctx.actions.find(action => action.type === 'use-skill' && ctx.skill(action)?.baseId === thunderFlash) ??
      fallback.decide(ctx)
    )
  },
}

// The guard encounter and the allied pair battle use their ordinary rules.
export function thunderEncounter(run: Run, encounter: Encounter) {
  const contract = run.contract
  if (
    !contract ||
    encounter.enemies.length !== 1 ||
    encounter.enemies[0].species !== 'pet_leiyi' ||
    !contract.stages.some(stage => stage.at === run.wins && stage.roster[0] === 'pet_leiyi')
  )
    return
  const period = contract.id === 'thunder-rescue' ? 1 : contract.id === 'ray' ? 3 : undefined
  if (!period) return
  return {
    fullRecovery: contract.id === 'thunder-rescue',
    policy: thunderDuel,
    skill: thunderFlash,
    rage: 0,
    mark: { baseId: thunderDuel, stack: period },
  }
}
