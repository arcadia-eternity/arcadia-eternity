import { computed, inject, type InjectionKey, ref, onUnmounted, type Ref } from 'vue'
import { useScreenOrientation, useFullscreen } from '@vueuse/core'
import { useMobile } from '@/composition/useMobile'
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

  // 屏幕方向控制
  const { lockOrientation, unlockOrientation } = useScreenOrientation()

  const { isMobile, isPortrait } = useMobile()
  const orientationHintDismissed = ref(false)
  // 包装VueUse的全屏函数，添加屏幕方向控制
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

  // 自定义进入全屏函数，包含屏幕方向锁定
  const enterFullscreenWithOrientation = async () => {
    if (useHost.value) return host?.enter()
    try {
      await vueUseEnterFullscreen()
      // 在全屏模式下尝试锁定屏幕方向为横屏
      try {
        await lockOrientation('landscape-primary')
      } catch (error) {
        console.warn('无法锁定屏幕方向:', error)
      }
    } catch (error) {
      console.error('进入全屏失败:', error)
    }
  }

  // 自定义退出全屏函数，包含屏幕方向解锁
  const exitFullscreenWithOrientation = async () => {
    if (useHost.value) return host?.exit()
    try {
      await vueUseExitFullscreen()
      // 退出全屏时解锁屏幕方向
      try {
        unlockOrientation()
      } catch (error) {
        console.warn('无法解锁屏幕方向:', error)
      }
    } catch (error) {
      console.error('退出全屏失败:', error)
    }
  }

  // 自定义切换全屏函数
  const toggleFullscreenWithOrientation = () => {
    if (isFullscreen.value) {
      exitFullscreenWithOrientation()
    } else {
      enterFullscreenWithOrientation()
    }
  }

  // 为了保持向后兼容性，创建别名
  const exitFullscreen = exitFullscreenWithOrientation
  const toggleFullscreen = toggleFullscreenWithOrientation
  const showOrientationHint = computed(
    () => isMobile.value && isPortrait.value && !isFullscreen.value && !orientationHintDismissed.value,
  )
  const initAdaptiveScaling = () => {
    if (!battleContainerRef.value) return

    // 设置ResizeObserver监听父容器大小变化
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(entries => {
        for (const entry of entries) {
          const { width, height } = entry.contentRect
          // 更新battleViewStore中的容器尺寸
          battleViewStore.setContainerSize(width, height)
        }
      })

      // 开始观察父容器
      resizeObserver.observe(battleContainerRef.value)

      // 启用自适应缩放模式
      battleViewStore.setAdaptiveScaling(true)

      // 初始设置容器尺寸
      const rect = battleContainerRef.value.getBoundingClientRect()
      battleViewStore.setContainerSize(rect.width, rect.height)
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
    showOrientationHint,
    fullscreenSupported,
    orientationHintDismissed,
    enterFullscreenWithOrientation,
    initAdaptiveScaling,
  }
}
