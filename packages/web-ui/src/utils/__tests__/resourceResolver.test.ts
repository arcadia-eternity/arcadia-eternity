import { afterEach, expect, it, vi } from 'vitest'
import { SpeciesSchema, SkillSchema, parseWithErrors } from '@arcadia-eternity/schema'
import { setServerContentText } from '@/i18n/serverContent'
import unknownPet from '@/assets/images/unknown-pet.svg'
import {
  mergeAppearance,
  resolveMarkIconUrl,
  resolveSkillSfxUrl,
  resolveSpeciesPortraitUrl,
  resolveSpeciesSpriteAsset,
} from '../resourceResolver'

afterEach(() => setServerContentText(null))

it('uses bundled placeholders and silence for remote same-ID content with undeclared optional media', () => {
  const species = parseWithErrors(SpeciesSchema, { id: 'pet_dilan', num: 1 })
  const skill = parseWithErrors(SkillSchema, { id: 'skill_qili' })
  setServerContentText({
    species: [species],
    skills: [skill],
    marks: [{ id: 'mark_ability_zhongjie', tags: ['ability'] }],
  })
  const localLookup = vi.fn(() => 'https://local-catalog.test/wrong.png')
  expect(resolveMarkIconUrl({ id: 'mark_ability_zhongjie', tags: ['ability'] }, localLookup)).toBe(unknownPet)
  expect(resolveSkillSfxUrl(skill, localLookup)).toBe('')
  expect(resolveSpeciesSpriteAsset(species, localLookup)).toEqual({ portrait: unknownPet })
  expect(resolveSpeciesPortraitUrl(species)).toBe(unknownPet)
  expect(localLookup).not.toHaveBeenCalled()
})

it('uses explicit presentation in every scope without filename or numeric-ID inference', () => {
  const species = parseWithErrors(SpeciesSchema, { id: 'pet_dilan', num: 1 })
  const skill = parseWithErrors(SkillSchema, { id: 'skill_qili' })
  const content = { species: [species], skills: [skill], marks: [] }
  setServerContentText(content)
  expect(resolveSkillSfxUrl({ ...skill, presentation: { sfx: 'https://server.test/declared.mp3' } }, vi.fn())).toBe(
    'https://server.test/declared.mp3',
  )
  expect(resolveMarkIconUrl({ id: 'mark', presentation: { icon: 'https://server.test/declared.png' } }, vi.fn())).toBe(
    'https://server.test/declared.png',
  )
  expect(
    resolveSpeciesSpriteAsset({
      ...species,
      presentation: { battle: { renderer: 'seer2-swf', source: 'https://server.test/declared.swf' } },
    }),
  ).toMatchObject({ battle: { renderer: 'seer2-swf', source: 'https://server.test/declared.swf' } })
  setServerContentText(content, false)
  expect(resolveSkillSfxUrl(skill, () => '/trusted.mp3')).toBe('')
  expect(resolveMarkIconUrl({ id: 'mark' }, () => '/trusted.png')).toBe(unknownPet)
  expect(resolveSpeciesSpriteAsset(species)).toEqual({ portrait: unknownPet })
  expect(resolveSpeciesPortraitUrl(species)).toBe(unknownPet)
})

it('layers partial skins over the default model, action bindings and per-skill media', () => {
  const base = {
    battle: { renderer: 'unity-mesh' as const, source: 'mesh', materials: 'atlas' },
    actions: { 待机: 'rest', 物理攻击: 'one' },
    skills: { hit: { sfx: 'hit.ogg', action: 'two' } },
  }
  const merged = mergeAppearance(base, {
    actions: { 物理攻击: 'three' },
    skills: { hit: { action: 'four' } },
    scale: 0.8,
  })
  expect(merged.battle).toEqual(base.battle)
  expect(merged.actions).toEqual({ 待机: 'rest', 物理攻击: 'three' })
  expect(merged.skills?.hit).toEqual({ sfx: 'hit.ogg', action: 'four' })
  expect(base.skills.hit.action).toBe('two')
})
