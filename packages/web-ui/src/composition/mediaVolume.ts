import { computed, reactive, unref, type MaybeRef } from 'vue'
import type { useGameSettingStore } from '@/stores/gameSetting'

// Some embedded browsers expose volume but leave it at 1 after every write.
export function canAdjustVolume() {
  try {
    const probe = document.createElement('audio')
    probe.volume = 0.5
    return probe.volume === 0.5
  } catch {
    return false
  }
}

type VolumeSettings = Pick<
  ReturnType<typeof useGameSettingStore>,
  'musicMute' | 'musicVolume' | 'soundMute' | 'soundVolume'
>

export function useVolumeControls(settings: MaybeRef<VolumeSettings>) {
  const adjustable = canAdjustVolume()
  function channel(mute: 'musicMute' | 'soundMute', volume: 'musicVolume' | 'soundVolume') {
    return computed({
      get: () => unref(settings)[mute] || (!adjustable && !unref(settings)[volume]),
      set(value: boolean) {
        const current = unref(settings)
        // A saved zero would otherwise leave the channel silent with no slider to restore it.
        if (!value && !adjustable && !current[volume]) current[volume] = 100
        current[mute] = value
      },
    })
  }
  return reactive({
    adjustable,
    musicMute: channel('musicMute', 'musicVolume'),
    soundMute: channel('soundMute', 'soundVolume'),
  })
}
