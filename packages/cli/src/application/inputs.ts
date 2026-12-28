import type { BattleState, PlayerSelection, playerId, petId, skillId } from '@arcadia-eternity/const'
import type { RecordedInput } from './types'
import { CliError } from '../reporting/errors'

/** IDs are runtime identities; saved inputs address the original seat, roster slot and skill slot. */
export function inputCodec(initial: BattleState) {
  const rosters = initial.players.map(player => player.team ?? [])
  function encode(action: PlayerSelection, turn: number, phase: string): RecordedInput {
    const seat = initial.players.findIndex(player => player.id === action.player)
    if (seat < 0) throw new CliError('INPUT_PLAYER', 'Unknown input player', 3)
    const pets = rosters[seat]
    const result: RecordedInput = { turn, phase, seat, type: action.type }
    if ('actor' in action && action.actor) {
      result.actor = pets.findIndex(pet => pet.id === action.actor)
      if (result.actor < 0) throw new CliError('INPUT_PET', 'Unknown acting pet', 3)
    }
    if (action.type === 'action') return { ...result, action: action.action, option: action.option }
    if (action.type === 'switch-skill') result.pet = pets.findIndex(pet => pet.id === action.pet)
    if (action.type === 'use-skill' || (action.type === 'switch-skill' && action.skill !== null)) {
      const pet = pets.findIndex(pet => (pet.skills ?? []).some(skill => skill?.id === action.skill))
      if (pet < 0) throw new CliError('INPUT_SKILL', 'Unknown runtime skill', 3)
      result.skill = { pet, slot: (pets[pet].skills ?? []).findIndex(skill => skill?.id === action.skill) }
      if (action.type === 'use-skill') result.target = action.target
    } else if (action.type === 'switch-pet') result.pet = pets.findIndex(pet => pet.id === action.pet)
    else if (action.type === 'team-selection') {
      result.selectedPets = action.selectedPets.map(id => pets.findIndex(pet => pet.id === id))
      result.starterPet = pets.findIndex(pet => pet.id === action.starterPetId)
    }
    return result
  }
  function decode(input: RecordedInput): PlayerSelection {
    const player = initial.players[input.seat]?.id as playerId | undefined
    const pets = rosters[input.seat]
    if (!player || !pets) throw new CliError('INPUT_PLAYER', 'Invalid replay seat', 3)
    const pet = (slot: number | undefined) => {
      if (!Number.isSafeInteger(slot) || !pets[slot!]) throw new CliError('INPUT_PET', 'Invalid replay roster slot', 3)
      return pets[slot!].id as petId
    }
    const actor = input.actor === undefined ? {} : { actor: pet(input.actor) }
    switch (input.type) {
      case 'action':
        if (typeof input.action !== 'string' || !input.action || typeof input.option !== 'string' || !input.option)
          throw new CliError('INPUT_ACTION', 'Invalid registered action', 3)
        return { player, type: input.type, action: input.action, option: input.option }
      case 'use-skill': {
        pet(input.skill?.pet)
        const skill = pets[input.skill!.pet].skills?.[input.skill!.slot]?.id as skillId | undefined
        if (!skill) throw new CliError('INPUT_SKILL', 'Invalid replay skill slot', 3)
        return { player, type: input.type, ...actor, skill, target: input.target } as PlayerSelection
      }
      case 'switch-skill': {
        const id = pet(input.pet)
        const skill = input.skill && pets[input.pet!].skills?.[input.skill.slot]?.id
        if (input.skill && (input.skill.pet !== input.pet || !skill))
          throw new CliError('INPUT_SKILL', 'Invalid switch skill slot', 3)
        return { player, type: input.type, pet: id, skill: skill ?? null }
      }
      case 'switch-pet':
        return { player, type: input.type, ...actor, pet: pet(input.pet) }
      case 'team-selection':
        if (!Array.isArray(input.selectedPets)) throw new CliError('INPUT_TEAM', 'Missing replay team', 3)
        return {
          player,
          type: input.type,
          selectedPets: input.selectedPets.map(pet),
          starterPetId: pet(input.starterPet),
        }
      case 'do-nothing':
        return { player, type: input.type, ...actor }
      case 'surrender':
        return { player, type: input.type }
      default:
        throw new CliError('INPUT_TYPE', 'Unknown replay action', 3)
    }
  }
  return { encode, decode, rosters }
}
