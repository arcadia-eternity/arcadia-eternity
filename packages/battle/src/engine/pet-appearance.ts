import type { Pet } from './pet'

// Presentation metadata stays outside the gameplay graph and the effect API.
const choices = new WeakMap<Pet, string>()
export function assignSkin(pet: Pet, id?: string) {
  if (id) choices.set(pet, id)
  return pet
}
export function petSkin(pet: Pet) {
  return choices.get(pet)
}
