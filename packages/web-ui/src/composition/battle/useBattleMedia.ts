import { externalBattleMusic } from './battleMusicOwner'
import { inject, computed, ref, onUnmounted, watchEffect } from 'vue'
import { useBattleStore } from '@/stores/battle'
import { useGameDataStore } from '@/stores/gameData'
import { useGameSettingStore } from '@/stores/gameSetting'
import { useResourceStore } from '@/stores/resource'
import { useBattleViewStore } from '@/stores/battleView'
import { selectedSkin } from '@/services/skins'
import { resolveSpeciesSpriteAsset } from '@/utils/resourceResolver'
import { officialAssetUrl } from '@/utils/officialAssetUrl'
import { useMediaImage } from '@/composition/useMediaImage'
import { activeMediaCatalog, mediaEnvironment } from '@/services/mediaLoader'
import { battleScene, createMediaPreloader, resetBattleScene } from '@/services/environmentMedia'
export function useBattleMedia(sceneBackground?: () => string | undefined) {
  const externalMusic = inject(externalBattleMusic, false)
  const store = useBattleStore()
  const gameDataStore = useGameDataStore()
  const gameSettingStore = useGameSettingStore()
  const resourceStore = useResourceStore()
  const battleViewStore = useBattleViewStore()
  const currentPlayer = computed(() => store.currentPlayer)
  const opponentPlayer = computed(() => store.opponent)
  const globalMarks = computed(() => store.battleState?.marks ?? [])
  const spriteTransition = ref<{ side: 'left' | 'right'; nextPresentation?: SpriteAsset } | null>(null)

  const backgroundChoice = Math.random()
  const backgroundId = computed(() => {
    const requested = sceneBackground?.()
    return requested &&
      mediaEnvironment().resources.some(row => row.id === requested && row.tags?.includes('background'))
      ? requested
      : gameSettingStore.background
  })
  const backgroundSource = computed(() => {
    const selected = battleScene(mediaEnvironment(), 'background', backgroundId.value)
    if (selected) return selected
    if (backgroundId.value === 'random') {
      return Object.values(resourceStore.background.byId)[
        Math.floor(backgroundChoice * resourceStore.background.allIds.length)
      ]
    }
    return (
      resourceStore.getBackGround(backgroundId.value) ??
      officialAssetUrl('https://seer2-resource.yuuinih.com/png/battleBackground/grass.png')
    )
  })

  const { url: background, ready: backgroundReady } = useMediaImage(() => backgroundSource.value ?? '')
  const leftActiveSpecies = computed(() => {
    const activePet = currentPlayer.value?.team?.find(p => p.id === currentPlayer.value?.activePet)
    return gameDataStore.getSpecies(activePet?.speciesID ?? '')
  })
  const rightActiveSpecies = computed(() => {
    const activePet = opponentPlayer.value?.team?.find(p => p.id === opponentPlayer.value?.activePet)
    return gameDataStore.getSpecies(activePet?.speciesID ?? '')
  })

  function activeAppearance(side: 'left' | 'right') {
    const player = side === 'left' ? currentPlayer.value : opponentPlayer.value
    const pet = player?.team?.find(member => member.id === player.activePet)
    return selectedSkin(pet?.speciesID, pet?.skinId, pet?.originalSpeciesID)
  }
  const leftSkin = computed<ReturnType<typeof activeAppearance>>(previous =>
    spriteTransition.value?.side === 'left' ? previous : activeAppearance('left'),
  )
  const rightSkin = computed<ReturnType<typeof activeAppearance>>(previous =>
    spriteTransition.value?.side === 'right' ? previous : activeAppearance('right'),
  )
  // A hit can change the caster's species. Keep its movie mounted until the attack finishes.
  type SpriteAsset = ReturnType<typeof resolveSpeciesSpriteAsset>
  const leftPetSpriteAsset = computed<SpriteAsset>(previous =>
    spriteTransition.value?.side === 'left' && previous ? previous : resolveSpeciesSpriteAsset(leftActiveSpecies.value),
  )
  const rightPetSpriteAsset = computed<SpriteAsset>(previous =>
    spriteTransition.value?.side === 'right' && previous
      ? previous
      : resolveSpeciesSpriteAsset(rightActiveSpecies.value),
  )

  // 侧栏精灵列表
  const leftPlayerPets = computed(() => currentPlayer.value?.team || [])
  const rightPlayerPets = computed(() => opponentPlayer.value?.team || [])

  const battleMedia = createMediaPreloader('当前对战')
  watchEffect(() => {
    const visibleTeams = [
      ...(currentPlayer.value?.team ?? []),
      ...(opponentPlayer.value?.team ?? []),
      ...(store.teamSelectionOpponent?.pets ?? []),
    ]
    const pets = visibleTeams
      .filter(pet => !pet.isUnknown)
      .map(pet => {
        const skills = pet.skills?.filter(skill => !skill.isUnknown) ?? []
        return {
          species: pet.speciesID,
          deferSprite: pet.id !== currentPlayer.value?.activePet && pet.id !== opponentPlayer.value?.activePet,
          originalSpecies: pet.originalSpeciesID,
          skinId: pet.skinId,
          elements: [pet.element, ...skills.map(skill => skill.element)],
          skills: skills.map(skill => skill.baseId),
          marks: pet.marks?.map(mark => mark.baseId),
        }
      })
    battleMedia.update(
      activeMediaCatalog(),
      pets,
      {
        background: backgroundId.value,
        battleMusic: externalMusic ? null : gameSettingStore.battleMusic,
        battleRenderer: gameSettingStore.battleRenderer,
      },
      globalMarks.value.map(mark => mark.baseId),
    )
  })
  onUnmounted(() => {
    battleMedia.stop()
    resetBattleScene()
    battleViewStore.closeLogDetail()
  })
  return {
    background,
    backgroundReady,
    activeAppearance,
    battleMedia,
    leftActiveSpecies,
    leftPetSpriteAsset,
    leftPlayerPets,
    leftSkin,
    rightActiveSpecies,
    rightPetSpriteAsset,
    rightPlayerPets,
    rightSkin,
    spriteTransition,
  }
}
