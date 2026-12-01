import { expect, it } from 'vitest'
import { PetSchema } from '../src/pet'

it('accepts official and namespaced species identifiers without accepting arbitrary strings', () => {
  const species = PetSchema.shape.species
  for (const id of ['pet_dilan', 'example-slow:pet', 'other-pack:forms/alternate'])
    expect(species.safeParse(id).success).toBe(true)
  for (const id of ['dilan', 'EXAMPLE:pet', ':pet', 'example:', 'example:UPPER'])
    expect(species.safeParse(id).success).toBe(false)
})
