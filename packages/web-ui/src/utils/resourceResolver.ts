import { officialAssetUrl } from '@/utils/officialAssetUrl'
import { packageMediaTags } from '@/services/mediaRegistry'
import unknownPet from '@/assets/images/unknown-pet.svg'
import {
  mapPresentationResources,
  type SpeciesPresentation,
  type MarkSchemaType,
  type SkillSchemaType,
  type SpeciesSchemaType,
} from '@arcadia-eternity/schema'

export function resolveMarkIconUrl(
  mark: Partial<MarkSchemaType> | undefined,
  _getMarkImage?: (id: string) => string | null,
): string {
  return typeof mark?.presentation?.icon === 'string' ? officialAssetUrl(mark.presentation.icon) : unknownPet
}
export function resolveSkillSfxUrl(
  skill: SkillSchemaType | undefined,
  _getSkillSound?: (id: string) => string | null,
): string {
  return typeof skill?.presentation?.sfx === 'string' ? officialAssetUrl(skill.presentation.sfx) : ''
}
export function resolveSkillVfxUrl(skill: SkillSchemaType | undefined): string {
  return typeof skill?.presentation?.vfx === 'string' ? officialAssetUrl(skill.presentation.vfx) : ''
}
export function resolveSpeciesSpriteAsset(
  species: SpeciesSchemaType | undefined,
  _getPetSwf?: (id: string) => string | null,
): SpeciesPresentation {
  const raw = species?.presentation
  if (!raw) return { portrait: unknownPet }
  return mapPresentationResources(raw, ref => {
    if (typeof ref !== 'string') throw Error('未解析的精灵资源：' + ref.namespace + '/' + ref.id)
    return officialAssetUrl(ref)
  })
}

export function mergeAppearance(base: SpeciesPresentation, skin?: SpeciesPresentation): SpeciesPresentation {
  if (!skin) return base
  const skills = { ...base.skills }
  for (const [id, slot] of Object.entries(skin.skills ?? {})) skills[id] = { ...skills[id], ...slot }
  return {
    ...base,
    ...skin,
    actions: { ...base.actions, ...skin.actions },
    skills,
  }
}
// Normalize the image itself before the battle stage mirrors the opponent's slot.
export function portraitStyle(source: string) {
  return packageMediaTags(source)?.includes('portrait:facing-left') ? { transform: 'scaleX(-1)' } : undefined
}

export function resolveSpeciesPortraitUrl(species: SpeciesSchemaType | undefined): string {
  return typeof species?.presentation?.portrait === 'string'
    ? officialAssetUrl(species.presentation.portrait)
    : unknownPet
}
