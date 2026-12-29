import {
  BattlePhase,
  TimerState,
  ELEMENT_CHART,
  matchupMultiplier,
  freezeBattleMessage,
  type BattleHistoryView,
  type MarkMessage,
  type PetMessage,
  type PlayerMessage,
  type PlayerSelection,
  type SkillMessage,
  type skillId,
} from '@arcadia-eternity/const'
import type { ReadonlyDeep } from 'type-fest'
import type { EffectOperation, SkillMarkRelation } from './content/authoring/contracts'
import { skillHealthTest } from './content/authoring/runtime'
import { effectOperations } from './content/authoring/operations'
import { effectRelations } from './content/authoring/mark-relations'
import { effectiveEffects } from './effect'
import { decisionRandomInt } from './decision-rng'
import { historyOf } from './history'
import { sameSelection, type Player } from './player'
import { battlePolicies } from './policies'

export type DecisionAction = Readonly<Exclude<PlayerSelection, { type: 'surrender' | 'team-selection' }>>
type Health = Pick<PetMessage, 'currentHp' | 'maxHp'>
export function decisionOperations(effects: readonly object[], owner: Health, target: Health) {
  return effects.flatMap(effect => {
    const operations = effectOperations(effect)
    const test = skillHealthTest(effect)
    if (!test) return operations
    const healthMatch = test(owner.currentHp, target.currentHp, owner.maxHp, target.maxHp)
    return operations.map(op => ({ ...op, healthMatch }))
  })
}
export type DecisionSkill = ReadonlyDeep<SkillMessage> & {
  readonly effectiveness: number
  readonly operations: readonly (EffectOperation & { readonly healthMatch?: boolean })[]
  readonly markRelations: readonly (Omit<SkillMarkRelation, 'parameters'> & { readonly cost?: number })[]
}
type Side = ReadonlyDeep<PlayerMessage & { team: PetMessage[] }> & { readonly active: ReadonlyDeep<PetMessage> }

export interface DecisionContext {
  readonly turn: number
  readonly window: 'turn' | 'forced-switch' | 'faint-switch' | 'switch-skill'
  readonly self: Side
  readonly opponent: Side
  readonly marks: ReadonlyDeep<MarkMessage[]>
  readonly actions: readonly DecisionAction[]
  readonly readHistory?: BattleHistoryView['read']
  skill(action: DecisionAction): DecisionSkill | undefined
  randomInt(min: number, max: number): number
}

export interface BattlePolicy {
  /** Only a trusted controller can opt into encounter slots. Team data cannot set this. */
  readonly skillSlots?: 'encounter'
  /** A scripted opponent can fight above the training cap. Never read this from a team file. */
  readonly scriptedLevel?: { readonly species: string; readonly level: number }
  decide(context: DecisionContext): DecisionAction
}

function side(player: Player, viewer: Player): Side {
  const message = player.toMessage(viewer.id, false)
  const team = message.team!
  const actor = player === viewer ? player.selectionPet : player.activePet
  return {
    ...message,
    team,
    activePet: actor.id,
    rage: actor.currentRage,
    maxRage: player.rageAttributes(actor).getMaxRage(),
    active: team.find(pet => pet.id === actor.id)!,
  }
}

function decisionWindow(player: Player): DecisionContext['window'] {
  const battle = player.battle!
  if (battle.switchSkillOptions) return 'switch-skill'
  if (battle.currentPhase === BattlePhase.SelectionPhase) return 'turn'
  return player === battle.pendingFaintSwitch ? 'faint-switch' : 'forced-switch'
}

export function chooseAction(player: Player, policy = player.controller): DecisionAction {
  return chooseFrom(player, policy, player.battle?.getAvailableSelection(player.id) ?? [])
}

export function chooseTrainingAction(player: Player): DecisionAction {
  return chooseFrom(player, player.controller, player.getAvailableSelection())
}

export function chooseAllyAction(player: Player): DecisionAction {
  return chooseFrom(player, battlePolicies.offensive, player.getAvailableSelection())
}

function chooseFrom(player: Player, policy: Player['controller'], candidates: PlayerSelection[]): DecisionAction {
  const battle = player.battle
  if (!battle || !policy) throw new Error('Missing battle or controller')
  const actions = candidates.filter((action): action is DecisionAction => {
    if (action.type === 'surrender' || action.type === 'team-selection') return false
    if (action.type !== 'switch-skill' || action.skill === null) return true
    return battle.getSkillByID(action.skill).rage <= (action.rage ?? player.currentRage)
  })
  if (!actions.length) throw new Error('No actions available for controller')
  const view = freezeBattleMessage(
    structuredClone({
      self: side(player, player),
      opponent: side(battle.getOpponent(player), player),
      marks: battle.marks.map(mark => mark.toMessage()),
      actions,
    }),
  )
  const skills = new Map<skillId, DecisionSkill>()
  const available = new Set(
    actions.flatMap(action => ('skill' in action && action.skill !== null ? [action.skill] : [])),
  )
  for (const pet of view.self.team)
    for (const skill of pet.skills ?? []) {
      if (!available.has(skill.id)) continue
      const instance = battle.getSkillByID(skill.id)
      const effects = effectiveEffects(instance)
      skills.set(
        skill.id,
        freezeBattleMessage({
          ...skill,
          effectiveness: matchupMultiplier(
            battle.elementMultipliers ?? ELEMENT_CHART,
            skill.element,
            view.opponent.active,
          ),
          operations: decisionOperations(effects, pet, skill.target === 'self' ? pet : view.opponent.active),
          markRelations: effects.flatMap(effect =>
            effectRelations(effect, instance.base).map(({ parameters, ...relation }) => {
              const cost = parameters.cost?.[0]?.defaultValue
              return typeof cost === 'number' ? { ...relation, cost } : relation
            }),
          ),
        }),
      )
    }
  const history = historyOf(battle)
  let active = true
  function assertActive() {
    if (!active) throw new Error('Decision window closed')
  }
  const context: DecisionContext = {
    ...view,
    turn: battle.currentTurn + 1,
    window: decisionWindow(player),
    skill: action => ('skill' in action && action.skill !== null ? skills.get(action.skill) : undefined),
    readHistory:
      history &&
      (filter => {
        assertActive()
        return history.readPublic(filter)
      }),
    randomInt(min, max) {
      assertActive()
      return decisionRandomInt(battle, player, min, max)
    },
  }
  try {
    Object.freeze(context)
    const choice = policy.decide(context)
    const selected = choice && actions.find(action => sameSelection(action, choice))
    if (!selected) throw new Error('Controller returned an unavailable action')
    return selected
  } finally {
    active = false
  }
}

export function collectDecisions(players: readonly Player[]) {
  for (const player of players) {
    if (player.doubles?.ally) player.battle!.collectAllyAction(player)
    if (!player.controller || player.selection) continue
    do {
      const action = chooseAction(player)
      if (!player.battle!.setSelection(action)) {
        if (player.battle!.isBattleEnded()) return
        if (!player.selection || player.battle!.getPlayerTimerState(player.id)?.state !== TimerState.Timeout)
          throw new Error('Controller selection rejected')
      }
    } while (player.doubles && !player.selection)
  }
}
