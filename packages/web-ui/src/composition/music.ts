import { officialAssetUrl } from '@/utils/officialAssetUrl'
import { mediaEnvironment, loadMedia } from '@/services/mediaLoader'
import { battleScene } from '@/services/environmentMedia'
import { useGameSettingStore } from '@/stores/gameSetting'
import { useResourceStore } from '@/stores/resource'
import { computed, onMounted, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { canAdjustVolume } from './mediaVolume'

export function useMusic(autoPlay: boolean = true) {
  const gameSettingStore = useGameSettingStore()
  const resourceStore = useResourceStore()

  const volume = computed(() => Math.min(1, Math.max(0, gameSettingStore.musicVolume / 100)))
  const musicSrc = computed(() => {
    const selected = battleScene(mediaEnvironment(), 'music', gameSettingStore.battleMusic)
    if (selected) return selected
    if (gameSettingStore.battleMusic === 'random') {
      if (resourceStore.music.allIds.length === 0) {
        return officialAssetUrl('https://seer2-resource.yuuinih.com/music/battle/BGM_1002.mp3')
      }
      return (
        resourceStore.getMusic(
          resourceStore.music.allIds[Math.floor(Math.random() * resourceStore.music.allIds.length)],
        ) ?? officialAssetUrl('https://seer2-resource.yuuinih.com/music/battle/BGM_1002.mp3')
      )
    }
    return (
      resourceStore.getMusic(gameSettingStore.battleMusic) ??
      officialAssetUrl('https://seer2-resource.yuuinih.com/music/battle/BGM_1002.mp3')
    )
  })

  const { mute, musicMute } = storeToRefs(gameSettingStore)
  const adjustable = canAdjustVolume()
  const selfMute = computed(() => mute.value || musicMute.value || !volume.value)

  let track: HTMLAudioElement | undefined
  let started = false

  function cancelRetry() {
    document.removeEventListener('click', playIfRequested, true)
    document.removeEventListener('keydown', playIfRequested, true)
  }

  function playIfRequested() {
    cancelRetry()
    const audio = track
    if (!started || selfMute.value || !audio?.paused) return
    void audio.play().catch(error => {
      if (error?.name !== 'NotAllowedError' || track !== audio || !started || selfMute.value) return
      document.addEventListener('click', playIfRequested, true)
      document.addEventListener('keydown', playIfRequested, true)
    })
  }

  watch(volume, newVolume => {
    if (track && adjustable) track.volume = newVolume
  })

  watch(selfMute, newMuteState => {
    if (track) track.muted = newMuteState
    playIfRequested()
  })

  let ready: Promise<void>
  watch(
    [musicSrc, () => mediaEnvironment().scope],
    ([source], _previous, cleanup) => {
      const controller = new AbortController()
      let url: string | undefined
      let finishLoad: (() => void) | undefined
      const dispose = () => {
        if (controller.signal.aborted) return
        controller.abort()
        cancelRetry()
        finishLoad?.()
        if (track) {
          track.pause()
          track.removeAttribute('src')
          track.load()
          track = undefined
        }
        if (url) URL.revokeObjectURL(url)
        url = undefined
        finishLoad = undefined
      }
      cleanup(dispose)
      ready = loadMedia('audio', source, controller.signal, 'deferred').then(blob => {
        controller.signal.throwIfAborted()
        const sourceUrl = URL.createObjectURL(blob)
        url = sourceUrl
        return new Promise<void>((resolve, reject) => {
          finishLoad = resolve
          const audio = new Audio()
          track = audio
          audio.preload = 'auto'
          audio.loop = true
          if (adjustable) audio.volume = volume.value
          audio.muted = selfMute.value
          const options = { once: true, signal: controller.signal }
          audio.addEventListener('canplay', () => resolve(), options)
          audio.addEventListener(
            'error',
            () => {
              reject(new Error(audio.error?.message || '战斗音乐加载失败'))
              dispose()
            },
            options,
          )
          audio.src = sourceUrl
          playIfRequested()
        })
      })
      // Loading starts on mount, before battle preparation subscribes.
      void ready.catch(dispose)
    },
    { immediate: true },
  )

  async function whenMusicReady() {
    let selected: Promise<void>
    do {
      selected = ready
      try {
        await selected
      } catch (error) {
        if (selected === ready) throw error
      }
    } while (selected !== ready)
  }

  // 手动启动音乐的方法
  const startMusic = () => {
    started = true
    playIfRequested()
  }

  // 停止音乐的方法
  const stopMusic = () => {
    started = false
    cancelRetry()
    if (track) {
      track.pause()
      track.currentTime = 0
    }
  }

  onMounted(() => {
    if (autoPlay) {
      startMusic()
    }
  })

  return {
    whenMusicReady,
    startMusic,
    stopMusic,
  }
}
