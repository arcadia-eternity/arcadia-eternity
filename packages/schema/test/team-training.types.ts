import { definePet, defineTeam, validatePet, validatePetSet, type PetSchemaType, type PlayerSchemaType } from '../src'

const zero = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 } as const

const pet = definePet({
  name: 'Example',
  id: 'p'.repeat(21),
  species: 'example:pet',
  level: 1,
  ivs: { ...zero, atk: 120 },
  evs: { ...zero, hp: 255 },
  nature: 'example:nature',
  skills: ['example:skill'],
})

export const player: PlayerSchemaType = {
  name: 'Example player',
  id: 'a'.repeat(21),
  team: defineTeam([pet, { ...pet, level: 150, ivMax: { ...zero, spe: 120 }, maxHp: 1 }]),
}

export const authoredArray = defineTeam([pet, { ...pet, maxHp: 1e21 }] as const satisfies PetSchemaType[])

declare const validLevel: 1 | 100
declare const validIv: 0 | 120
declare const mixedLevel: 1 | 1.5
declare const mixedIv: 0 | 121
declare const dynamicNumber: number
declare const external: unknown

definePet({ ...pet, level: validLevel, ivs: { ...zero, hp: validIv }, height: dynamicNumber, weight: 1.5 })

// @ts-expect-error Level must be an integer.
definePet({ ...pet, level: 1.5 })
// @ts-expect-error Level must be positive.
definePet({ ...pet, level: 0 })
// @ts-expect-error Every member of a literal union must be allowed.
definePet({ ...pet, level: mixedLevel })
// @ts-expect-error Dynamic numbers require the wire/validated path.
definePet({ ...pet, level: dynamicNumber })
// @ts-expect-error The authoring API does not coerce strings.
definePet({ ...pet, level: '50' })
// @ts-expect-error IVs must be integers.
definePet({ ...pet, ivs: { ...zero, atk: 30.5 } })
// @ts-expect-error Individual IVs are in the schema's 0–120 range.
definePet({ ...pet, ivs: { ...zero, def: mixedIv } })
// @ts-expect-error EVs must be integers.
definePet({ ...pet, evs: { ...zero, spa: 2.5 } })
// @ts-expect-error Individual EVs are in the schema's 0–255 range.
definePet({ ...pet, evs: { ...zero, spd: 256 } })
// @ts-expect-error ivMax values must be integers if present.
defineTeam([pet, { ...pet, ivMax: { ...zero, spe: 30.5 } }])
// @ts-expect-error ivMax values must be nonnegative.
defineTeam([{ ...pet, ivMax: { ...zero, hp: -1 } }])
// @ts-expect-error An explicit maxHp override must be an integer.
defineTeam([{ ...pet, maxHp: 10.25 }])
// @ts-expect-error An explicit maxHp override must be positive.
defineTeam([{ ...pet, maxHp: -1 }])
// @ts-expect-error A widened maxHp override is not an authored integer.
defineTeam([{ ...pet, maxHp: dynamicNumber }])
// @ts-expect-error A widened IV is not an authored literal.
defineTeam([{ ...pet, ivs: { ...zero, atk: dynamicNumber } }])
// @ts-expect-error A widened EV is not an authored literal.
defineTeam([{ ...pet, evs: { ...zero, atk: dynamicNumber } }])
// @ts-expect-error A widened ivMax is not an authored literal.
defineTeam([{ ...pet, ivMax: { ...zero, atk: dynamicNumber } }])
// @ts-expect-error An optional override can still contain a fractional value.
defineTeam([dynamicNumber > 0 ? pet : { ...pet, maxHp: 1.5 }])
// @ts-expect-error Unparsed external input belongs at validatePetSet.
defineTeam(external)

const parsedPet = validatePet(external)
const parsedTeam = validatePetSet(external)
export const runtimePlayer: PlayerSchemaType = { ...player, team: [parsedPet, ...parsedTeam] }
// @ts-expect-error Parsed dynamic numbers retain their regular schema types.
defineTeam(parsedTeam)
