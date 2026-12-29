import type { PlayerSelection, RegisteredActionSelection } from '@arcadia-eternity/const'
import { z } from 'zod'
import { defineAction, type Action } from '../../systems/action'
import type { ContextPhase } from './base'
import type { TurnContext, RegisteredActionContext } from '../context'
import type { Player } from '../player'

/** Only the battle scheduler needs to translate a locked extension choice into a phase. */
interface RegisteredPlan {
  readonly id: string
  /** A team action replaces both choices and is bound to the current front pet. */
  readonly doubles?: 'team'
  options(player: Player): readonly string[]
  prepare(
    turn: TurnContext,
    player: Player,
    choice: Readonly<RegisteredActionSelection>,
  ): ContextPhase<RegisteredActionContext>
}

export type RegisteredBattleAction = Action<Player, void, string> & RegisteredPlan

export function supportsDoublesActions(player: Player): boolean {
  if (player.turnActions) {
    for (const action of player.turnActions.values()) if (action.doubles !== 'team') return false
  }
  return true
}

export function defineBattleAction({
  id,
  doubles,
  options,
  prepare,
  canExecute,
}: RegisteredPlan & {
  canExecute?: (player: Player, option: string) => boolean
}): RegisteredBattleAction {
  // Turn choices have concrete identities so marks can disable individual options.
  const available = (player: Player) => {
    if (player.doubles && (doubles !== 'team' || player.doubles.firstSelection)) return []
    const candidates = options(player)
    return canExecute ? candidates.filter(option => canExecute(player, option)) : candidates
  }
  const action = defineAction(
    id,
    z.tuple([z.string().min(1).max(256)]),
    (player: Player, option) => {
      player.selection = { type: 'action', player: player.id, action: id, option }
    },
    { options: available, canExecute: (player, option) => available(player).includes(option) },
  )
  return Object.freeze({ ...action, doubles, options: available, prepare })
}

// Battle.setSelection validates the current seat and window, including combined replacement choices.
// Keep the native selection shape intact for timers, snapshots, the wire and the existing replay codec.
type Choice = Exclude<PlayerSelection, RegisteredActionSelection | { type: 'team-selection' | 'surrender' }>
function selectionAction<K extends Choice['type']>(
  id: K,
  options?: (player: Player) => readonly Extract<Choice, { type: K }>[],
) {
  type Selection = Extract<Choice, { type: K }>
  const input = {
    parse(args: unknown): [Selection] {
      if (!Array.isArray(args) || args.length !== 1 || args[0]?.type !== id) throw new Error('Unexpected selection')
      return [args[0]]
    },
  }
  return defineAction(
    id,
    input,
    (player: Player, choice) => {
      player.selection = { ...choice }
    },
    options,
  )
}

const actions = {
  'use-skill': selectionAction('use-skill', player => player.getAvailableSkills(!!player.battle?.lockedSwitchSkills)),
  'switch-pet': selectionAction('switch-pet', player => player.getAvailableSwitch()),
  'switch-skill': selectionAction('switch-skill'),
  'do-nothing': selectionAction('do-nothing'),
  surrender: defineAction('surrender', z.tuple([]), (player: Player) => player.battle!.abandonPlayer(player.id)),
}

export function executeSelection(player: Player, choice: PlayerSelection) {
  switch (choice.type) {
    case 'team-selection':
      throw new Error('Team selection belongs to battle preparation')
    case 'surrender':
      return actions.surrender.execute(player, [])
    case 'action': {
      const definition = player.turnActions?.get(choice.action)
      if (!definition) throw new Error('Unknown turn action')
      return definition.execute(player, [choice.option])
    }
    default:
      return actions[choice.type].execute(player, [choice])
  }
}

export function turnOptions(player: Player, pet = player.selectionPet): PlayerSelection[] {
  const skills = player.doubles ? player.getAvailableSkills(false, pet) : actions['use-skill'].options!(player)
  const switches = player.doubles ? player.getAvailableSwitch(pet) : actions['switch-pet'].options!(player)
  const options: PlayerSelection[] = [...skills, ...switches]
  if (!skills.length) options.push({ type: 'do-nothing', player: player.id, ...(player.doubles && { actor: pet.id }) })
  if (pet === player.activePet && !player.battle?.lockedSwitchSkills && player.turnActions) {
    for (const [action, definition] of player.turnActions) {
      const seen = new Set<string>()
      for (const option of definition.options(player)) {
        if (typeof option !== 'string' || !option.trim() || option.length > 256 || seen.has(option))
          throw new Error(`Invalid or duplicate option for ${action}`)
        seen.add(option)
        options.push({ type: 'action', player: player.id, action, option })
      }
    }
  }
  return options
}
