import type { SpeciesAuthorDefinition, SpeciesAuthorInput, SpeciesDataSet } from '../src'

const species = {
  id: 'example:species',
  num: 0,
  element: 'Normal',
  baseStats: { hp: 100, atk: 100, spa: 100, def: 100, spd: 100, spe: 100 },
  genderRatio: [25.5, 74.5],
  heightRange: [1.5, 2.5],
  weightRange: [10.25, 20.75],
  learnable_skills: [
    { skill_id: 'example:first', level: 1, hidden: false },
    { skill_id: 'example:second', level: 5, hidden: true },
  ],
  ability: [],
  emblem: [],
} as const satisfies SpeciesDataSet[number]

species satisfies SpeciesAuthorInput<typeof species>

const noLearnset = { ...species, num: 42, learnable_skills: [] } as const satisfies SpeciesDataSet[number]
noLearnset satisfies SpeciesAuthorInput<typeof noLearnset>

const largeIntegerNumber = { ...species, num: 1e21 } as const
largeIntegerNumber satisfies SpeciesAuthorInput<typeof largeIntegerNumber>

const fractionalNumber = { ...species, num: 1.5 } as const
// @ts-expect-error A species number must be an integer literal.
fractionalNumber satisfies SpeciesAuthorInput<typeof fractionalNumber>

const fractionalLevel = {
  ...species,
  learnable_skills: [species.learnable_skills[0], { skill_id: 'example:second', level: 5.5, hidden: true }],
} as const satisfies SpeciesDataSet[number]
// @ts-expect-error Every learnable skill needs an integer level, including after a valid entry.
fractionalLevel satisfies SpeciesAuthorInput<typeof fractionalLevel>

declare const runtimeSpecies: SpeciesDataSet[number]
// @ts-expect-error Runtime number fields do not carry literal evidence.
runtimeSpecies satisfies SpeciesAuthorInput<typeof runtimeSpecies>

const { element: _element, ...withoutElement } = species
const dualOnly = { ...withoutElement, elements: ['Fire', 'Electric'] } as const satisfies SpeciesAuthorDefinition
dualOnly satisfies SpeciesAuthorInput<typeof dualOnly>
