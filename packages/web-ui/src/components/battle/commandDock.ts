import { computed } from 'vue'
import type { useGameDataStore } from '@/stores/gameData'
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

export function useCommandDock(props: CommandProps, emit: (event: 'panel', id?: string) => void) {
  const teams = computed(() => {
    const ally = props.pets.find(p => props.allyActive?.includes(p.id))
    const enemy = props.opponents?.find(p => props.enemyActive?.includes(p.id))
    return {
      pets: { id: 'pets', label: '我方', members: props.pets, active: props.allyActive, alive: props.allyAlive, foe: enemy },
      opponents: {
        id: 'opponents',
        label: '对方',
        members: props.opponents ?? [],
        active: props.enemyActive,
        alive: props.enemyAlive,
        foe: ally,
      },
    } as const
  })

  function disabled(id: string) {
    if (id === 'skills') return !!props.replacing
    if (id === 'pets' || id === 'opponents') return false
    const tab = props.tabs?.find(tab => tab.id === id)
    return !tab || props.waiting || props.replacing || !!tab.disabled
  }
  function selectPanel(id?: string) {
    if (id === undefined || !disabled(id)) emit('panel', id)
  }
  function locked(skill: SkillMessage) {
    const rage = props.switchPreview?.rage
    return !props.skillAvailable(skill.id) || (rage !== undefined && skill.rage > rage)
  }
  function canSwitch(panel: string, id: petId) {
    return panel === 'pets' && props.petSelectable(id)
  }
  const extra = computed(() => props.tabs?.find(tab => tab.id === props.panel))
  const previewLabel = computed(() => {
    const preview = props.switchPreview
    if (props.panel !== 'skills' || !preview) return ''
    const rage = preview.rage === undefined ? '怒气待结算' : `预计 ${preview.rage} 怒气`
    return `${preview.name} · ${rage}`
  })
  const actorLabel = computed(() => {
    if (props.spectator || previewLabel.value) return ''
    if (extra.value?.actionLabel) return extra.value.actionLabel
    if (!props.actingPet) return ''
    return `${props.replacing ? '补位' : '行动'} · ${props.actingPet.name}`
  })
  const skillButtons = computed(() =>
    props.skills.map(skill => ({
      skill,
      disabled: locked(skill),
      typeEffectiveness: props.effectiveness(skill),
      powerModifierInfo: props.modifier(skill, 'power'),
      rageModifierInfo: props.modifier(skill, 'rage'),
      accuracyModifierInfo: props.modifier(skill, 'accuracy'),
    })),
  )
  const waitingLabel = computed(() => (props.waiting ? '已提交 · 等待对手' : ''))
  return { teams, disabled, selectPanel, canSwitch, extra, previewLabel, actorLabel, waitingLabel, skillButtons }
}

export const skillName = (s: SkillMessage) =>
  s.isUnknown ? '未知技能' : i18next.t(s.baseId + '.name', { ns: 'skill' })
export const skillType = (s: SkillMessage) => i18next.t('category.' + s.category, { ns: 'battle' })
export const climax = (s: SkillMessage & { _originalCategory?: string }) =>
  (s._originalCategory ?? s.category) === Category.Climax

export function skillLabel(s: SkillMessage) {
  return `${skillName(s)} · ${skillType(s)} · 威力 ${s.power} · 怒气 ${s.rage} · 命中 ${s.accuracy}`
}

export function knownSkills(p: PetMessage) {
  return p.isUnknown ? [] : (p.skills?.filter(s => !s.isUnknown) ?? [])
}
export function skillDescription(skill: SkillMessage) {
  return i18next.t(skill.baseId + '.description', { ns: 'skill', skill })
}
export function skillStat(s: SkillMessage, name: 'power' | 'rage' | 'accuracy') {
  if (name === 'accuracy' && s.sureHit) return '必中'
  return getNumericAttributeModifier(s.modifierState, name)?.currentValue ?? s[name]
}

export function petIconProps(pet: PetMessage | undefined, data: ReturnType<typeof useGameDataStore>) {
  if (!pet || pet.isUnknown) return { isUnknown: true }
  const species = data.getSpecies(pet.speciesID)
  return {
    species,
    id: species?.num,
    skinId: pet.skinId,
    originalSpeciesId: pet.originalSpeciesID,
    isUnknown: !species,
  }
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
