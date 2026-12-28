import type { BattleState, PetMessage, PlayerSelection, petId } from '@arcadia-eternity/const'
import type { RecordedInput } from './types'
import { CliError } from '../reporting/errors'

/** Original slots survive team selection, fusion and separation. Never recycle a departed form's slot. */
export function inputCodec(initial: BattleState) {
  const slots = initial.players.map(() => new Map<petId, number>())
  const rosters = initial.players.map(() => new Map<number, PetMessage>())
  function register(seat: number, id: petId) {
    const roster = slots[seat]
    const index = roster.get(id) ?? roster.size
    roster.set(id, index)
    return index
  }
  function update(state: BattleState) {
    for (const [seat, player] of state.players.entries()) {
      rosters[seat].clear()
      for (const pet of player.team ?? []) rosters[seat].set(register(seat, pet.id), pet)
    }
  }
  update(initial)
  function slot(seat: number, id: petId) {
    const index = slots[seat].get(id)
    if (index === undefined || !rosters[seat].has(index)) throw new CliError('INPUT_PET', 'Unknown runtime pet', 3)
    return index
  }
  function encode(action: PlayerSelection, turn: number, phase: string): RecordedInput {
    const seat = initial.players.findIndex(player => player.id === action.player)
    if (seat < 0) throw new CliError('INPUT_PLAYER', 'Unknown input player', 3)
    const pets = rosters[seat]
    const result: RecordedInput = { turn, phase, seat, type: action.type }
    if ('actor' in action && action.actor) result.actor = slot(seat, action.actor)
    if (action.type === 'action') return { ...result, action: action.action, option: action.option }
    if (action.type === 'switch-skill' || action.type === 'switch-pet') result.pet = slot(seat, action.pet)
    if (action.type === 'use-skill' || (action.type === 'switch-skill' && action.skill !== null)) {
      for (const [pet, member] of pets) {
        const index = member.skills?.findIndex(skill => skill.id === action.skill) ?? -1
        if (index >= 0) {
          result.skill = { pet, slot: index }
          break
        }
      }
      if (!result.skill) throw new CliError('INPUT_SKILL', 'Unknown runtime skill', 3)
      if (action.type === 'use-skill') result.target = action.target
    } else if (action.type === 'team-selection') {
      result.selectedPets = action.selectedPets.map(id => slot(seat, id))
      result.starterPet = slot(seat, action.starterPetId)
    }
    return result
  }
  function decode(input: RecordedInput): PlayerSelection {
    const player = initial.players[input.seat]?.id
    const pets = rosters[input.seat]
    if (!player || !pets) throw new CliError('INPUT_PLAYER', 'Invalid replay seat', 3)
    const member = (slot: number | undefined) => {
      const pet = slot === undefined ? undefined : pets.get(slot)
      if (!Number.isSafeInteger(slot) || !pet) throw new CliError('INPUT_PET', 'Invalid replay roster slot', 3)
      return pet
    }
    const pet = (slot: number | undefined) => member(slot).id
    const actor = input.actor === undefined ? {} : { actor: pet(input.actor) }
    switch (input.type) {
      case 'action':
        if (typeof input.action !== 'string' || !input.action || typeof input.option !== 'string' || !input.option)
          throw new CliError('INPUT_ACTION', 'Invalid registered action', 3)
        return { player, type: input.type, action: input.action, option: input.option }
      case 'use-skill': {
        const skill = input.skill && member(input.skill.pet).skills?.[input.skill.slot]?.id
        if (!skill || !Number.isSafeInteger(input.skill?.slot))
          throw new CliError('INPUT_SKILL', 'Invalid replay skill slot', 3)
        return { player, type: input.type, ...actor, skill, target: input.target } as PlayerSelection
      }
      case 'switch-skill': {
        const target = member(input.pet)
        const skill = input.skill && target.skills?.[input.skill.slot]?.id
        if (input.skill && (input.skill.pet !== input.pet || !Number.isSafeInteger(input.skill.slot) || !skill))
          throw new CliError('INPUT_SKILL', 'Invalid switch skill slot', 3)
        return { player, type: input.type, pet: target.id, skill: skill ?? null }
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
  return { encode, decode, register, update, slot }
}
