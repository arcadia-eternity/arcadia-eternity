import type { PetSchemaType } from './pet'

type IntegersBelow<Limit extends number, Values extends number[] = []> = Values['length'] extends Limit
  ? Values[number]
  : IntegersBelow<Limit, [...Values, Values['length']]>

// These are the inclusive per-stat ranges from the pet schemas.
type IndividualValue = IntegersBelow<121>
type EffortValue = IntegersBelow<256>

// Positive exponents occur in number literals' canonical strings only at integer magnitudes.
type PositiveInteger<Value extends number> = Value extends number
  ? `${Value}` extends '0' | `-${string}`
    ? never
    : `${Value}` extends `${bigint}` | `${number}e+${number}`
      ? Value
      : never
  : never

type PetTraining<Pet extends PetSchemaType> = {
  level: PositiveInteger<Pet['level']>
  ivs: Record<keyof PetSchemaType['ivs'], IndividualValue>
  evs: Record<keyof PetSchemaType['evs'], EffortValue>
  ivMax?: Record<keyof PetSchemaType['ivs'], IndividualValue>
  maxHp?: PositiveInteger<NonNullable<Pet['maxHp']>>
}

type TeamTraining<Team extends PetSchemaType[]> = {
  [Index in keyof Team]: PetTraining<Team[Index]>
}

/** Author a pet with literal training values. Use validatePet for data received at runtime. */
export function definePet<const Pet extends PetSchemaType>(pet: Pet & NoInfer<PetTraining<Pet>>): Pet {
  return pet
}

/** Author a team with literal training values. Use validatePetSet for data received at runtime. */
export function defineTeam<const Team extends PetSchemaType[]>(team: Team & NoInfer<TeamTraining<Team>>): Team {
  return team
}
