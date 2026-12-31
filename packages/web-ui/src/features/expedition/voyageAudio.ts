import { type InjectionKey, type Ref, computed, onScopeDispose, provide, shallowRef, watch, watchEffect } from 'vue'
import {
  expeditionMusic as music,
  expeditionSounds,
  journeyMusic,
  regionMusic,
  type ExpeditionContent,
  type Run,
} from '@arcadia-eternity/expedition'
import { externalBattleMusic } from '@/composition/battle/battleMusicOwner'
import { canAdjustVolume } from '@/composition/mediaVolume'
import { useGameSettingStore } from '@/stores/gameSetting'
import { loadMedia } from '@/services/mediaLoader'
import { expeditionArt } from './expeditionArt'
import { useArenaFinale } from './arenaFinale'

export const archiveMusic: InjectionKey<Ref<boolean>> = Symbol('archiveMusic')

type Track = typeof music.home
type View = 'home' | 'party' | 'journey' | 'hatchery' | 'exhibition'

function fade(signal: AbortSignal, apply: (progress: number) => void, done?: () => void) {
  const start = performance.now()
  const interval = setInterval(() => {
    const progress = Math.min(1, (performance.now() - start) / 500)
    apply(progress)
    if (progress === 1) {
      clearInterval(interval)
      done?.()
    }
  }, 25)
  signal.addEventListener('abort', () => clearInterval(interval), { once: true })
}

async function acquire(url: string, signal: AbortSignal) {
  const blob = await loadMedia('audio', url, signal, 'deferred')
  signal.throwIfAborted()
  const audio = new Audio()
  const src = URL.createObjectURL(blob)
  audio.src = src
  signal.addEventListener(
    'abort',
    () => {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      URL.revokeObjectURL(src)
    },
    { once: true },
  )
  return audio
}

export function useVoyageAudio(
  view: () => View,
  run: () => Run | null | undefined,
  content: () => ExpeditionContent | undefined,
) {
  provide(externalBattleMusic, true)
  const reviewing = shallowRef(false)
  provide(archiveMusic, reviewing)
  const settings = useGameSettingStore()
  const adjustable = canAdjustVolume()
  const musicLevel = computed(() =>
    settings.mute || settings.musicMute ? 0 : Math.max(0, Math.min(1, settings.musicVolume / 100)),
  )
  const sound = computed(() =>
    settings.mute || settings.soundMute ? 0 : Math.max(0, Math.min(1, settings.soundVolume / 100)),
  )
  const finale = useArenaFinale(
    () => {
      const arena = view() === 'journey' || view() === 'exhibition' ? run()?.arena : undefined
      const match = arena?.matches[arena.index]
      return match?.id === 's17' ? match.seed : undefined
    },
    sound,
    musicLevel,
    adjustable,
  )
  const volume = computed(() => musicLevel.value * (finale.value ? (adjustable ? 0.12 : 0) : 1))
  const current = computed(() => {
    if (reviewing.value) return music.memory
    if (view() === 'party') return music.party
    const state = run()
    if (view() === 'exhibition') return state?.phase.kind === 'battle' ? music.trainer : music.arena
    const data = content()
    return view() === 'journey' && state && data ? journeyMusic(data, state) : music.home
  })
  const playing = shallowRef<Track>()
  const analyser = shallowRef<AnalyserNode>()
  let context: AudioContext | undefined
  const notice = useTrackNotice(playing, current, () => (view() === 'journey' ? run() : undefined), content)
  let resume: { track: Track; time: number; serial?: number } | undefined
  let outgoing: AbortController | undefined
  let disposed = false
  onScopeDispose(() => {
    disposed = true
    void context?.close()
    outgoing?.abort()
  })
  watch(
    () => (view() === 'journey' ? run()?.serial : view()),
    () => {
      resume = undefined
    },
    { flush: 'sync' },
  )
  watch(volume, level => {
    if (!level) outgoing?.abort()
  })
  watch(
    [current, () => expeditionArt(current.value.id)],
    ([track, url], _, cleanup) => {
      playing.value = undefined
      analyser.value = undefined
      if (!url) return
      const controller = new AbortController()
      const { signal } = controller
      let audio: HTMLAudioElement | undefined
      const state = run()
      const data = content()
      const regional = view() === 'journey' && state && data && regionMusic(data, state) === track
      const serial = regional ? state.serial : undefined
      const offset = resume?.track === track && resume.serial === serial ? resume.time : 0
      let gain = 0
      let started = false
      let leaving = false
      let pending = false
      const retry = () => {
        if (context && context.state !== 'running' && context.state !== 'closed') void context.resume().catch(() => {})
        if (leaving || !audio || !volume.value || signal.aborted || !audio.paused || pending) return
        pending = true
        void audio
          .play()
          .catch(error => {
            if (!signal.aborted && error.name !== 'NotAllowedError') console.warn('远征音乐播放失败', error)
          })
          .finally(() => {
            pending = false
          })
      }
      const sync = () => {
        if (!audio) return
        if (adjustable) audio.volume = volume.value * gain
        audio.muted = !volume.value
        if (!volume.value) {
          playing.value = undefined
          audio.pause()
          return
        }
        retry()
      }
      // Only tap announced music. Keep the output connected through the whole fade-out.
      const stopAnalysis = watch(notice, shown => {
        if (!audio || shown !== track || analyser.value || typeof AudioContext === 'undefined') return
        try {
          context ??= new AudioContext()
          const ctx = context
          const connect = () => {
            if (!audio || leaving || signal.aborted || notice.value !== track || ctx.state !== 'running') return
            const meter = ctx.createAnalyser()
            meter.fftSize = 2048
            meter.smoothingTimeConstant = 0.58
            meter.minDecibels = -90
            meter.maxDecibels = -18
            const source = ctx.createMediaElementSource(audio)
            source.connect(ctx.destination)
            source.connect(meter)
            analyser.value = meter
            signal.addEventListener('abort', () => source.disconnect(), { once: true })
          }
          if (ctx.state === 'running') connect()
          else
            void ctx
              .resume()
              .then(connect)
              .catch(() => {})
        } catch {
          // Analysis is optional. Keep native playback on unsupported devices.
        }
      })
      const stop = watch(volume, sync)
      cleanup(() => {
        leaving = true
        stopAnalysis()
        stop()
        if (
          audio &&
          audio.currentTime > 0 &&
          ((regional && view() === 'journey' && serial === run()?.serial) ||
            (track === music.arena && view() === 'exhibition') ||
            (track === music.home && reviewing.value))
        ) {
          resume = { track, time: audio.currentTime, serial }
        }
        outgoing?.abort()
        // Without volume control, overlapping two tracks would play both at full output.
        if (!adjustable || disposed || !audio || audio.paused || audio.muted || !started) {
          controller.abort()
          return
        }
        outgoing = controller
        const old = audio
        const level = old.volume
        fade(
          signal,
          progress => {
            old.volume = level * (1 - progress)
          },
          () => controller.abort(),
        )
      })
      void acquire(url, signal)
        .then(player => {
          if (signal.aborted) return
          audio = player
          player.loop = true
          if (offset) player.currentTime = offset
          player.addEventListener(
            'playing',
            () => {
              if (started || leaving || signal.aborted) return
              started = true
              if (adjustable) {
                fade(signal, progress => {
                  if (leaving) return
                  gain = progress
                  player.volume = volume.value * gain
                })
              }
              if (volume.value) playing.value = track
            },
            { signal },
          )
          for (const event of ['click', 'keydown', 'pointerdown'])
            document.addEventListener(event, retry, { capture: true, signal })
          sync()
        })
        .catch(error => {
          if (!signal.aborted) console.warn('远征音乐加载失败', error)
        })
    },
    { immediate: true },
  )

  return { notice, analyser, interact: useInteractions(sound, adjustable) }
}

// A scene change can request a title independently of a change of audio source.
function useTrackNotice(
  playing: Readonly<Ref<Track | undefined>>,
  current: Readonly<Ref<Track>>,
  run: () => Run | null | undefined,
  content: () => ExpeditionContent | undefined,
) {
  const notice = shallowRef<Track>()
  const cue = shallowRef<{ track: Track; delay: number }>()
  const scene = computed(() => {
    const state = run()
    const data = content()
    if (!state || !data) return
    const { serial, phase, wins } = state
    const region = regionMusic(data, state)
    const final = phase.kind === 'battle' && phase.encounter.kind === 'final'
    return { serial, region, wins, final, phase: phase.kind }
  })
  watch(
    [scene, current],
    ([next, track], [previous, oldTrack]) => {
      const entering = next?.serial !== previous?.serial
      if (entering || oldTrack !== track) cue.value = undefined
      if (!next) return
      if (
        !entering &&
        ((next.final && !previous?.final) || (next.phase === 'cleared' && previous?.phase !== 'cleared'))
      ) {
        cue.value = { track, delay: 500 }
      } else if (
        track === next.region &&
        (entering ? next.wins === 0 && next.phase === 'road' : next.region !== previous?.region)
      ) {
        cue.value = { track, delay: 0 }
      }
    },
    { immediate: true },
  )

  watch([cue, playing], ([request, track], _, cleanup) => {
    notice.value = undefined
    if (!track || request?.track !== track) return
    const show = () => {
      notice.value = track
    }
    const pending = request.delay ? setTimeout(show, request.delay) : undefined
    if (!pending) show()
    const hide = setTimeout(() => {
      notice.value = undefined
    }, request.delay + 3600)
    cleanup(() => {
      clearTimeout(pending)
      clearTimeout(hide)
    })
  })
  return notice
}

function useInteractions(sound: Readonly<{ value: number }>, adjustable: boolean) {
  const effects = new Map<string, HTMLAudioElement>()
  function applyVolume(audio: HTMLAudioElement) {
    if (adjustable) audio.volume = sound.value
    audio.muted = !sound.value
  }
  watchEffect(cleanup => {
    const controller = new AbortController()
    const { signal } = controller
    cleanup(() => {
      controller.abort()
      effects.clear()
    })
    for (const id of Object.values(expeditionSounds)) {
      const url = expeditionArt(id)
      if (url)
        void acquire(url, signal)
          .then(audio => {
            if (!signal.aborted) effects.set(id, audio)
          })
          .catch(error => {
            if (!signal.aborted) console.warn('远征音效加载失败', error)
          })
    }
  })
  watch(
    () => sound.value,
    () => {
      for (const audio of effects.values()) applyVolume(audio)
    },
  )
  let lastHover = -Infinity
  function interact(event: MouseEvent) {
    if (!sound.value || !(event.target instanceof Element)) return
    const target = event.target.closest('button,a[href],[role="button"],[role="tab"]')
    if (!target || target.matches(':disabled,[aria-disabled=true]')) return
    const hover = event.type === 'pointerover'
    if (hover) {
      if (
        (event as PointerEvent).pointerType !== 'mouse' ||
        (event.relatedTarget instanceof Node && target.contains(event.relatedTarget)) ||
        performance.now() - lastHover < 90
      )
        return
      lastHover = performance.now()
    }
    const id = hover
      ? expeditionSounds.hover
      : target.matches('button:not([aria-pressed]):not([role=tab])')
        ? expeditionSounds.confirm
        : expeditionSounds.click
    const audio = effects.get(id)
    if (!audio) return
    applyVolume(audio)
    audio.currentTime = 0
    void audio.play().catch(() => {})
  }
  return interact
}
