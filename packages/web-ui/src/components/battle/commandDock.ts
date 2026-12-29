import { getNumericAttributeModifier } from '@/utils/modifierStyles'
import { getPetEffectiveness } from '@/utils/typeEffectiveness'
import i18next from 'i18next'
import { Category } from '@arcadia-eternity/const'
import type BattleGlyph from './BattleGlyph.vue'
import type { skillId, petId, SkillMessage, PetMessage, AttributeModifierInfo } from '@arcadia-eternity/const'
export interface CommandTab {
  id: string
  label: string
  actionLabel?: string
  disabled?: boolean
  icon: InstanceType<typeof BattleGlyph>['$props']['name']
}
export interface CommandProps {
  portrait?: boolean
  hideSkins?: boolean
  opponents?: PetMessage[]
  allyAlive?: number
  enemyAlive?: number
  allyActive?: string[]
  enemyActive?: string[]
  actingPet?: PetMessage
  replacing?: boolean
  fullscreen?: boolean
  fullscreenSupported?: boolean
  tabs?: readonly CommandTab[]
  panel: string
  switchPreview?: { name: string; rage?: number }
  skills: SkillMessage[]
  pets: PetMessage[]
  waiting: boolean
  spectator: boolean
  training: boolean
  canWait: boolean
  canSurrender: boolean
  skillAvailable: (id: skillId) => boolean
  petSelectable: (id: petId) => boolean
  modifier: (skill: SkillMessage, attribute: string) => AttributeModifierInfo<number> | undefined
  effectiveness: (skill: SkillMessage) => number
}
export type CommandEvents = {
  panel: [value?: string]
  skill: [id: string]
  pet: [id: string]
  wait: []
  surrender: []
  training: []
  fullscreen: []
  exit: []
}

export function useCommandDock(props: CommandProps) {
  function disabled(id: string) {
    if (id === 'skills') return props.replacing
    return id !== 'pets' && id !== 'opponents' && (props.waiting || props.replacing)
  }
  function locked(skill: SkillMessage) {
    const rage = props.switchPreview?.rage
    return props.waiting || !props.skillAvailable(skill.id) || (rage !== undefined && skill.rage > rage)
  }
  function canSwitch(panel: string, id: petId) {
    return panel === 'pets' && !props.waiting && props.petSelectable(id)
  }
  return { disabled, locked, canSwitch }
}

export const skillName = (s: SkillMessage) =>
  s.isUnknown ? '未知技能' : i18next.t(s.baseId + '.name', { ns: 'skill' })
export const skillType = (s: SkillMessage) => i18next.t('category.' + s.category, { ns: 'battle' })
export const climax = (s: SkillMessage & { _originalCategory?: string }) =>
  (s._originalCategory ?? s.category) === Category.Climax

export function knownSkills(p: PetMessage) {
  return p.isUnknown ? [] : (p.skills?.filter(s => !s.isUnknown) ?? [])
}
export function skillDescription(skill: SkillMessage) {
  return i18next.t(skill.baseId + '.description', { ns: 'skill', skill })
}
export function skillStat(s: SkillMessage, name: 'power' | 'rage' | 'accuracy') {
  if (name === 'accuracy' && s.sureHit) return '必中'
  return (s.modifierState && getNumericAttributeModifier(s.modifierState, name)?.currentValue) ?? s[name]
}

export function petStat(pet: PetMessage, key: 'currentHp' | 'maxHp' | 'level') {
  return getNumericAttributeModifier(pet.modifierState, key)?.currentValue ?? pet[key]
}

export function petName(pet: PetMessage) {
  if (pet.isUnknown) return i18next.t('unknown_pet', { ns: 'webui' })
  return pet.fusion ? i18next.t(pet.speciesID + '.name', { ns: 'species', defaultValue: pet.name }) : pet.name
}

export function petMatchup(
  pet: PetMessage,
  foe: PetMessage | undefined,
  chart: Parameters<typeof getPetEffectiveness>[2],
) {
  if (!foe || pet.isUnknown || foe.isUnknown) return
  return {
    attack: getPetEffectiveness(pet, foe, chart).multiplier,
    guard: getPetEffectiveness(foe, pet, chart).multiplier,
  }
}
