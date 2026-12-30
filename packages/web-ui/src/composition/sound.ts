import { isRemoteContentActive } from '@/i18n/serverContent'
import { battleUiUrl, loadMedia, mediaEnvironment } from '@/services/mediaLoader'
import { officialAssetUrl } from '@/utils/officialAssetUrl'
import { useGameSettingStore } from '@/stores/gameSetting'
import { computed, onUnmounted, watch } from 'vue'
import { storeToRefs } from 'pinia'
import type { baseSkillId } from '@arcadia-eternity/const'
import { useGameDataStore } from '@/stores/gameData'
import { resolveSkillSfxUrl } from '@/utils/resourceResolver'
import loadingEnterAudio from '@/assets/battle/sounds/loading-enter.mp3'
import loadingVanishAudio from '@/assets/battle/sounds/loading-vanish.mp3'
import { canAdjustVolume } from './mediaVolume'

const loadingAudio = { enter: loadingEnterAudio, vanish: loadingVanishAudio }

export function useSound() {
  const gameSettingStore = useGameSettingStore()
  const gameDataStore = useGameDataStore()
  const adjustable = canAdjustVolume()
  const volume = computed(() => Math.min(1, Math.max(0, gameSettingStore.soundVolume / 100)))
  const { mute, soundMute } = storeToRefs(gameSettingStore)
  const selfMute = computed(() => mute.value || soundMute.value || !volume.value)

  const playing = new Map<HTMLAudioElement, number>()
  watch([volume, selfMute], () => {
    for (const [audio, gain] of playing) {
      if (adjustable) audio.volume = volume.value * gain
      audio.muted = selfMute.value
    }
  })
  const activeMedia = new Set<() => void>()
  // A detached clip outlives the component that started it, such as the loader's closing cue.
  const playOnce = async (
    source: string,
    prepared?: Blob,
    bundled?: string,
    detached = false,
    fallback?: string,
    gain = 1,
    playbackRate = 1,
  ): Promise<void> => {
    if (selfMute.value || !source) return
    const controller = new AbortController()
    let url: string | undefined
    let audio: HTMLAudioElement | undefined
    const dispose = () => {
      if (controller.signal.aborted) return
      controller.abort()
      if (audio) {
        audio.pause()
        playing.delete(audio)
        audio.removeAttribute('src')
        audio.load()
      }
      if (url) URL.revokeObjectURL(url)
      activeMedia.delete(dispose)
    }
    if (!detached) activeMedia.add(dispose)
    try {
      if (!bundled || source !== bundled) {
        try {
          const blob = prepared ?? (await loadMedia('audio', source, controller.signal))
          if (controller.signal.aborted) return
          url = URL.createObjectURL(blob)
        } catch (error) {
          if (controller.signal.aborted || !bundled) throw error
        }
      }
      audio = new Audio(url ?? bundled)
      if (playbackRate !== 1) audio.playbackRate = playbackRate
      if (adjustable) audio.volume = volume.value * gain
      audio.muted = selfMute.value
      playing.set(audio, gain)
      audio.addEventListener('ended', dispose, { signal: controller.signal })
      audio.addEventListener(
        'error',
        () => {
          if (!controller.signal.aborted && fallback) void playOnce(fallback)
          dispose()
        },
        { signal: controller.signal },
      )
      await audio.play()
    } catch {
      if (!controller.signal.aborted && fallback) void playOnce(fallback)
      dispose()
    }
  }
  const playBundledEffect = (source: string, gain = 1, playbackRate = 1) => {
    void playOnce(source, undefined, source, false, undefined, Math.max(0, Math.min(1, gain)), playbackRate)
  }
  const playSkillSound = (id: baseSkillId, override?: string) => {
    const original = resolveSkillSfxUrl(gameDataStore.getSkill(id))
    void playOnce(override || original, undefined, undefined, false, override ? original : undefined)
  }
  const playPetSound = (speciesId?: string, override?: string) => {
    const cry = speciesId && gameDataStore.getSpecies(speciesId)?.presentation?.cry
    const original = typeof cry === 'string' ? officialAssetUrl(cry) : ''
    void playOnce(override || original, undefined, undefined, false, override ? original : undefined)
  }
  const preload = new AbortController()
  const victorySource = () => battleUiUrl('ko', !isRemoteContentActive())
  let victory: { source: string; environment: ReturnType<typeof mediaEnvironment>; blob: Blob } | undefined
  const prepareVictorySound = async () => {
    const source = victorySource()
    const environment = mediaEnvironment()
    if (!source || (victory?.source === source && victory.environment === environment)) return
    const blob = await loadMedia('audio', source, preload.signal, 'deferred')
    preload.signal.throwIfAborted()
    victory = { source, environment, blob }
  }

  onUnmounted(() => {
    preload.abort()
    victory = undefined
    for (const dispose of [...activeMedia]) dispose()
  })
  const playVictorySound = () => {
    const source = victorySource()
    void playOnce(
      source,
      victory?.source === source && victory.environment === mediaEnvironment() ? victory.blob : undefined,
    )
  }
  const playLoadingSound = (cue: keyof typeof loadingAudio) => {
    const bundled = loadingAudio[cue]
    void playOnce(battleUiUrl(`loading-${cue}`, false) || bundled, undefined, bundled, cue === 'vanish')
  }

  return {
    playBundledEffect,
    playSkillSound,
    playPetSound,
    playVictorySound,
    prepareVictorySound,
    playLoadingSound,
  }
}
