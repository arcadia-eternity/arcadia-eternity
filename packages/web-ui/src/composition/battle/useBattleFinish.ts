import { ref, watch, nextTick, type Ref } from 'vue'
import { useBattleStore } from '@/stores/battle'
import { ActionState } from 'seer2-pet-animator/core'
import type { BattleStage } from './useBattleStage'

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
      const hidden = { opacity: 0, scale: 0.8, xPercent: -50, yPercent: -50 }
      stage.gsapSet(banner, hidden)
      const timeline = stage.gsapTimeline({ onComplete: () => reveal(500), onInterrupt: () => reveal(0) })
      onCleanup(() => timeline.kill())
      timeline
        .to(banner, { ...hidden, opacity: 1, scale: 1, duration: 0.3, ease: 'power2.out' })
        .to(banner, { duration: 1.5 })
        .to(banner, { ...hidden, duration: 0.3, ease: 'power2.in' })
    },
  )
  return { showBattleEndUI, showKoBanner }
}
