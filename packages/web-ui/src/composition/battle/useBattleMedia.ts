import type { PetMessage } from '@arcadia-eternity/const'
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

  type SpriteAsset = ReturnType<typeof resolveSpeciesSpriteAsset>
  type Side = 'left' | 'right'
  const players = { left: currentPlayer, right: opponentPlayer }
  function appearance(pet?: PetMessage) {
    const species = gameDataStore.getSpecies(pet?.speciesID ?? '')
    return {
      species: species?.id,
      name: pet?.name,
      skin: selectedSkin(pet?.speciesID, pet?.skinId, pet?.originalSpeciesID),
      presentation: resolveSpeciesSpriteAsset(species),
    }
  }
  // A hit can change the caster's species. Keep the current movie until the attack finishes.
  function activeSprite(side: Side) {
    return computed<ReturnType<typeof appearance>>(previous => {
      if (spriteTransition.value?.side === side && previous) return previous
      const player = players[side].value
      return appearance(player?.team?.find(pet => pet.id === player.activePet))
    })
  }
  const active = { left: activeSprite('left'), right: activeSprite('right') }
  const doubles = computed(() => !!currentPlayer.value?.activePets)
  const field = computed(() => {
    const transition = spriteTransition.value
    const sides = ['left', 'right'] as const
    // Singles reuse the side's player on switch. Doubles keep each movie with its pet.
    if (!doubles.value)
      return sides.map(side => ({
        side,
        key: side,
        id: players[side].value?.activePet,
        rear: false,
        defeated: false,
        ...active[side].value,
      }))
    return sides.flatMap(side => {
      const player = players[side].value
      if (!player?.activePets) return []
      const live = player.activePets
      return (player.fieldPets ?? live).flatMap(({ id }, index) => {
        const pet = player.team?.find(member => member.id === id)
        if (!pet || pet.isUnknown) return []
        // A defeated lead can stop being actionable before its partner takes the front.
        const lead = transition?.side === side ? transition.caster : player.activePet
        return [
          {
            side,
            key: id,
            id,
            rear: index > 0,
            defeated: !live.some(entry => entry.id === id),
            ...(id === lead ? active[side].value : appearance(pet)),
          },
        ]
      })
    })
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
    active,
    battleMedia,
    doubles,
    field,
    leftPlayerPets,
    rightPlayerPets,
    spriteTransition,
  }
}
