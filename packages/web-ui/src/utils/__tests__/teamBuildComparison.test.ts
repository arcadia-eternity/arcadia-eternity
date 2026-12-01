// @vitest-environment node
import { Element, Nature, individualValueSpread, legacyNatures } from '@arcadia-eternity/const'
import type { PetSchemaType, SpeciesSchemaType } from '@arcadia-eternity/schema'
import { expect, it } from 'vitest'
import { buildStatSteps } from '../teamBuildComparison'

const species: SpeciesSchemaType = {
  id: 'pet_fixture',
  num: 0,
  element: Element.Normal,
  baseStats: individualValueSpread(73),
  genderRatio: null,
  heightRange: [1, 2],
  weightRange: [1, 2],
  learnable_skills: [],
  ability: [],
  emblem: [],
}
const pet: PetSchemaType = {
  id: 'fixture',
  name: 'Fixture',
  species: species.id,
  level: 100,
  ivs: individualValueSpread(0),
  evs: individualValueSpread(3),
  nature: Nature.Adamant,
  skills: [],
}
const game = {
  getSpecies: () => species,
  getNature: (id: string) => legacyNatures().find(nature => nature.id === id),
  getEnhancement: () => undefined,
  rules: undefined,
}

it('uses the same finalized training total in the editor and in requests for individual warehouse sort stats', () => {
  const preview = buildStatSteps(pet, game)
  expect(preview.atk?.steps?.afterNature).toBeCloseTo(166.1)
  expect(preview.atk?.total).toBe(166)
  expect(buildStatSteps(pet, game, ['atk']).atk).toEqual(preview.atk)
  expect(buildStatSteps(pet, game, ['hp']).hp?.total).toBe(256)
})

it('honors explicit HP in both views without calculating training steps for its override', () => {
  const withOverride = { ...pet, maxHp: 249 }
  expect(buildStatSteps(withOverride, game).hp).toEqual({ total: 249 })
  expect(buildStatSteps(withOverride, game, ['hp'])).toEqual({ hp: { total: 249 } })
})

it('preserves the IV scale and applies the active enhancement before finalizing the preview', () => {
  const enhanced = {
    ...pet,
    ivs: individualValueSpread(16),
    ivMax: individualValueSpread(32),
    enhancement: 'fixture:stage',
  }
  const preview = buildStatSteps(enhanced, {
    ...game,
    getEnhancement: () => ({ id: 'fixture:stage', branch: 'test', bonus: individualValueSpread(4) }),
    rules: {
      schemaVersion: 2,
      mechanics: { individualValues: { max: 10 }, enhancement: { mode: 'active', defaultBranches: ['test'] } },
    },
  })
  expect(preview.atk?.steps).toMatchObject({ scaled: 151, stageBonus: 4 })
  expect(preview.atk?.total).toBe(175)
})
