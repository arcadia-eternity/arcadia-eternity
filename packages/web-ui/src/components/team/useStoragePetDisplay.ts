import { Gender } from '@arcadia-eternity/const'
import type { PetSchemaType } from '@arcadia-eternity/schema'
import { useTranslation } from 'i18next-vue'
import { gameplayName } from '@/i18n/environment'
import { useGameDataStore } from '@/stores/gameData'

const genderMap = {
  [Gender.Fusion]: '合体',
  [Gender.Male]: '雄性',
  [Gender.Female]: '雌性',
  [Gender.NoGender]: '无性别',
}

export function useStoragePetDisplay() {
  const gameDataStore = useGameDataStore()
  const { i18next } = useTranslation()
  function effectiveGender(pet: PetSchemaType) {
    return gameDataStore.getSpecies(pet.species)?.genderRatio === 'Fusion' ? Gender.Fusion : pet.gender
  }

  const getGenderText = (pet: PetSchemaType) => {
    const gender = effectiveGender(pet)
    if (gender === undefined) return '未知'
    return genderMap[gender] ?? '未知'
  }

  // 获取性格文本
  const getNatureText = (id: string) => gameplayName('nature', id, gameDataStore.getNature(id)?.name)

  const getSpeciesName = (speciesId: string) =>
    gameDataStore.getSpecies(speciesId)
      ? i18next.t(`${speciesId}.name`, { ns: 'species', nsSeparator: false, defaultValue: speciesId })
      : `缺失精灵：${speciesId}`

  const getSkillName = (skillId: string) =>
    gameDataStore.getSkill(skillId)
      ? i18next.t(`${skillId}.name`, { ns: 'skill', nsSeparator: false, defaultValue: skillId })
      : `缺失技能：${skillId}`
  return { effectiveGender, getGenderText, getNatureText, getSpeciesName, getSkillName }
}
