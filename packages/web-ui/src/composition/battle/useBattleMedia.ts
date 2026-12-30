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
  const spriteTransition = ref<{
    side: 'left' | 'right'
    caster?: string
    playingSkill?: { id: string; movie: boolean }
    nextPresentation?: SpriteAsset
  } | null>(null)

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

  const field = computed(() => {
    const fighters = (['left', 'right'] as const).flatMap(side => {
      const player = side === 'left' ? currentPlayer.value : opponentPlayer.value
      if (!player?.activePets) return []
      const active = player.activePets
      return (player.fieldPets ?? active).flatMap(({ id }, index) => {
        const pet = player.team?.find(member => member.id === id)
        if (!pet || pet.isUnknown) return []
        // A defeated lead can stop being actionable before the cast promotes its partner.
        // A frozen attack movie belongs to the caster, never to the next occupant of its position.
        const transition = spriteTransition.value
        const useActive = id === (transition?.side === side ? transition.caster : player.activePet)
        const skin = !useActive
          ? selectedSkin(pet.speciesID, pet.skinId, pet.originalSpeciesID)
          : side === 'left'
            ? leftSkin.value
            : rightSkin.value
        const presentation = !useActive
          ? resolveSpeciesSpriteAsset(gameDataStore.getSpecies(pet.speciesID))
          : side === 'left'
            ? leftPetSpriteAsset.value
            : rightPetSpriteAsset.value
        const defeated = !active.some(entry => entry.id === id)
        return [{ id, name: pet.name, side, rear: index > 0, defeated, skin, presentation }]
      })
    })
    // Moving a keyed iframe reloads its document. Keep DOM order independent of front/rear.
    return fighters.sort((a, b) => a.id.localeCompare(b.id))
  })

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
          deferSprite: ![currentPlayer.value, opponentPlayer.value].some(
            player =>
              player?.activePet === pet.id ||
              (player?.fieldPets ?? player?.activePets)?.some(entry => entry.id === pet.id),
          ),
          originalSpecies: pet.originalSpeciesID,
          skinId: pet.skinId,
          elements: [...(pet.elements ?? [pet.element]), ...skills.map(skill => skill.element)],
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
    field,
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
