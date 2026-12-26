import { AttackTargetOpinion, type petId, type playerId, type skillId } from './const'
import { type TeamSelectionAction } from './teamSelection'

export type PlayerSelection =
  | UseSkillSelection
  | RegisteredActionSelection
  | SwitchSkillSelection
  | SwitchPetSelection
  | DoNothingSelection
  | SurrenderSelection
  | TeamSelectionAction
export type PlayerSelections = { player: playerId; selections: PlayerSelection[] }

export type UseSkillSelection = {
  player: playerId
  type: 'use-skill'
  skill: skillId
  target: AttackTargetOpinion
  actor?: petId
}
// A null skill is a committed pass. Rage is the estimated balance before switch effects, used only for display.
export type SwitchSkillSelection = {
  type: 'switch-skill'
  player: playerId
  pet: petId
  skill: skillId | null
  rage?: number
}
// A stay-and-cast offer also accepts the ordinary skill action for this same active pet.
export function staySkillAction(
  option: SwitchSkillSelection,
  activePet?: { id: petId; skills?: readonly { id: skillId; target: AttackTargetOpinion }[] },
): UseSkillSelection | undefined {
  if (!activePet || option.pet !== activePet.id || option.skill === null) return undefined
  const skill = activePet.skills?.find(skill => skill.id === option.skill)
  if (skill) return { type: 'use-skill', player: option.player, skill: skill.id, target: skill.target }
}

export type SwitchPetSelection = { player: playerId; type: 'switch-pet'; pet: petId; actor?: petId }
export type DoNothingSelection = { player: playerId; type: 'do-nothing'; actor?: petId }
export type SurrenderSelection = { player: playerId; type: 'surrender' }

/** Local host action. The option key is stable across replays within the same catalog revision. */
export type RegisteredActionSelection = {
  type: 'action'
  player: playerId
  action: string
  option: string
}

// Associate live offers with their prompt without changing the serializable PlayerSelection union.
// Copies and transports must carry the window explicitly.
const windows = new WeakMap<object, string>()

export function bindSelectionWindow<T extends readonly object[]>(selections: T, window?: string): T {
  if (window !== undefined) for (const selection of selections) windows.set(selection, window)
  return selections
}

export function selectionWindow(selection?: object): string | undefined {
  return selection && windows.get(selection)
}
