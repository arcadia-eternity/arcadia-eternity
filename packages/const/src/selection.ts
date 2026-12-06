import { AttackTargetOpinion, type petId, type playerId, type skillId } from './const'
import { type TeamSelectionAction } from './teamSelection'

export type PlayerSelection =
  | UseSkillSelection
  | SwitchSkillSelection
  | SwitchPetSelection
  | DoNothingSelection
  | SurrenderSelection
  | TeamSelectionAction
export type PlayerSelections = { player: playerId; selections: PlayerSelection[] }

export type UseSkillSelection = { player: playerId; type: 'use-skill'; skill: skillId; target: AttackTargetOpinion }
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

export type SwitchPetSelection = { player: playerId; type: 'switch-pet'; pet: petId }
export type DoNothingSelection = { player: playerId; type: 'do-nothing' }
export type SurrenderSelection = { player: playerId; type: 'surrender' }
