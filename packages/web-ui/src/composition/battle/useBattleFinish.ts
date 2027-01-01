import { ref, watch, nextTick, type Ref } from 'vue'
import { useBattleStore } from '@/stores/battle'
import { ActionState } from 'seer2-pet-animator/core'
import type { BattleStage } from './useBattleStage'

// UI_FightKOAnimation: each strip row starts at this zero-based frame, including the final blank.
const koFrames = [0, 1, 2, 3, 4, 5, 51, 52, 53]
const koLength = 55

function koProgress(progress: number) {
  const frame = progress * koLength
  let row = 0
  while (row + 1 < koFrames.length && koFrames[row + 1] <= frame) row++
  return row / (koFrames.length - 1)
}

type FinishStage = Pick<BattleStage, 'playVictorySound' | 'gsapSet' | 'gsapTimeline' | 'koBannerRef'> & {
  petSprites: Readonly<Ref<Record<'left' | 'right', BattleStage['petSprites']['value']['left'] | null>>>
}

export function useBattleFinish(
  stage: FinishStage,
  isReplayMode: Readonly<Ref<boolean>>,
  skipKnockout?: () => boolean,
) {
  const store = useBattleStore()
  const showBattleEndUI = ref(!isReplayMode.value && store.isBattleEnd)
  const showKoBanner = ref(false)
  watch(
    () => store.isBattleEnd,
    async (ended, _, onCleanup) => {
      if (!ended) return
      let cancelled = false
      let timer: ReturnType<typeof setTimeout> | undefined
      // A replay seek or a replacement snapshot can undo the end before the banner finishes.
      onCleanup(() => {
        cancelled = true
        clearTimeout(timer)
        showKoBanner.value = false
        showBattleEndUI.value = false
      })
      const reveal = (delay: number) => {
        if (cancelled || timer !== undefined) return
        showKoBanner.value = false
        if (!isReplayMode.value)
          timer = setTimeout(() => {
            showBattleEndUI.value = true
          }, delay)
      }
      if (skipKnockout?.()) return reveal(0)
      const { victor } = store
      const won = !!victor && victor === store.currentPlayer?.id
      for (const side of ['left', 'right'] as const) {
        const pet = stage.petSprites.value[side]
        const state = victor && (side === 'left') === won ? ActionState.WIN : ActionState.DEAD
        if (pet?.availableState.includes(state)) pet.setState(state)
      }
      showKoBanner.value = true
      stage.playVictorySound()
      await nextTick()
      if (cancelled) return
      const banner = stage.koBannerRef.value
      if (!banner) return reveal(2000)
      stage.gsapSet(banner, { objectPosition: '50% 0%' })
      const timeline = stage.gsapTimeline({ onComplete: () => reveal(500), onInterrupt: () => reveal(0) })
      onCleanup(() => timeline.kill())
      timeline.to(banner, {
        objectPosition: '50% 100%',
        duration: koLength / 24,
        ease: koProgress,
      })
    },
  )
  return { showBattleEndUI, showKoBanner }
}
