import { computed, inject, type InjectionKey, ref, onUnmounted, type Ref } from 'vue'
import { useFullscreen } from '@vueuse/core'
import { useBattleViewStore } from '@/stores/battleView'

export interface BattleFullscreen {
  supported: Ref<boolean>
  active: Ref<boolean>
  enter(): Promise<void> | undefined
  exit(): Promise<void> | undefined
  restore(): Promise<void>
}

export const battleFullscreenKey: InjectionKey<BattleFullscreen> = Symbol('battleFullscreen')

export function useBattleViewport(battleContainerRef: Readonly<Ref<HTMLElement | null>>) {
  const battleViewStore = useBattleViewStore()
  let resizeObserver: ResizeObserver | null = null

  const size = ref({ width: 0, height: 0 })
  // The roster occupies both edges in landscape. Portrait crops those same margins.
  const rosterWidth = 84
  const rosterInset = 12
  const portraitWidth = 390
  const portraitMinHeight = 680
  const fieldWidth = battleViewStore.BATTLE_VIEW_WIDTH - 2 * (rosterWidth + rosterInset)
  const dimensions = {
    '--scene-width': battleViewStore.BATTLE_VIEW_WIDTH + 'px',
    '--scene-height': battleViewStore.BATTLE_VIEW_HEIGHT + 'px',
    '--roster-width': rosterWidth + 'px',
    '--roster-inset': rosterInset + 'px',
    '--portrait-width': portraitWidth + 'px',
  }

  const portrait = computed(() => size.value.height > size.value.width && size.value.width > 0)
  const uiScale = computed(() =>
    portrait.value
      ? Math.min(size.value.width / portraitWidth, size.value.height / portraitMinHeight)
      : battleViewStore.scale,
  )
  const shellStyle = computed(() => {
    const scale = uiScale.value
    const transform = 'translate(-50%, -50%) scale(' + scale + ')'
    if (!portrait.value) return { ...dimensions, transform }
    return {
      ...dimensions,
      transform,
      width: size.value.width / scale + 'px',
      height: size.value.height / scale + 'px',
      '--scene-scale': portraitWidth / fieldWidth,
    }
  })
  const {
    isFullscreen: vueUseIsFullscreen,
    isSupported: nativeSupported,
    enter: vueUseEnterFullscreen,
    exit: vueUseExitFullscreen,
  } = useFullscreen(battleContainerRef)

  const host = inject(battleFullscreenKey, null)
  const useHost = computed(() => host?.supported.value && !vueUseIsFullscreen.value)
  const fullscreenSupported = computed(() =>
    Boolean(useHost.value || (nativeSupported.value && document.fullscreenEnabled !== false)),
  )
  const isFullscreen = computed(() => (useHost.value && host ? host.active.value : vueUseIsFullscreen.value))
  onUnmounted(() => {
    void host?.restore()
  })

  function toggleFullscreen() {
    if (useHost.value && host) return isFullscreen.value ? host.exit() : host.enter()
    return (isFullscreen.value ? vueUseExitFullscreen() : vueUseEnterFullscreen()).catch(error =>
      console.warn('全屏切换失败', error),
    )
  }
  function exitFullscreen() {
    if (isFullscreen.value) return toggleFullscreen()
  }
  function resize({ width, height }: { width: number; height: number }) {
    size.value = { width, height }
    battleViewStore.setContainerSize(width, height)
  }
  const initAdaptiveScaling = () => {
    if (!battleContainerRef.value) return

    // 设置ResizeObserver监听父容器大小变化
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(entries => {
        for (const entry of entries) {
          resize(entry.contentRect)
        }
      })

      // 开始观察父容器
      resizeObserver.observe(battleContainerRef.value)

      // 启用自适应缩放模式
      battleViewStore.setAdaptiveScaling(true)

      // 初始设置容器尺寸
      const rect = battleContainerRef.value.getBoundingClientRect()
      resize(rect)
    }
  }

  // 清理自适应缩放
  const cleanupAdaptiveScaling = () => {
    if (resizeObserver) {
      resizeObserver.disconnect()
      resizeObserver = null
    }

    // 禁用自适应缩放模式
    battleViewStore.setAdaptiveScaling(false)
  }
  onUnmounted(cleanupAdaptiveScaling)
  return {
    isFullscreen,
    exitFullscreen,
    toggleFullscreen,
    portrait,
    size,
    uiScale,
    shellStyle,
    fullscreenSupported,
    initAdaptiveScaling,
  }
}
