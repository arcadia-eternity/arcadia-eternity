<script setup lang="ts">
import unknownPet from '@/assets/images/unknown-pet.svg'
import { ActionState } from 'seer2-pet-animator/core'
import { computed, inject, onUnmounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { useMediaImage } from '@/composition/useMediaImage'
import { swfPlayerKey } from '@/composition/swfPlayer'
import { createAnimationPlayer, type AnimationPlayer } from '@/services/animation/player'
import { mergeAppearance, portraitStyle } from '@/utils/resourceResolver'
import type { SpeciesPresentation } from '@arcadia-eternity/schema'
import type { InstalledSkin } from '@/services/skins'
import { mediaEnvironment } from '@/services/mediaLoader'
import { waitForMediaPriority } from '@/services/mediaPriority'

const props = withDefaults(
  defineProps<{
    skin?: InstalledSkin
    presentation: SpeciesPresentation
    nextPresentation?: SpeciesPresentation
    preview?: boolean
    reverse?: boolean
    imageOnly?: boolean
    defeated?: boolean
    allowRecovery?: boolean
  }>(),
  {
    reverse: false,
    imageOnly: false,
    allowRecovery: true,
  },
)
// The store can advance on the hit frame. Keep the outgoing player and its skin
// together until the stage uncovers the new form, even for a non-caster.
const heldForm = shallowRef<Pick<typeof props, 'presentation' | 'skin' | 'nextPresentation'>>()
const form = computed(() => heldForm.value ?? props)
function prepareTransformation(nextPresentation: SpeciesPresentation) {
  const held = { presentation: props.presentation, skin: props.skin, nextPresentation }
  heldForm.value = held
  return () => {
    if (heldForm.value === held) heldForm.value = undefined
  }
}
const emit = defineEmits<{
  hit: [detail: { state: string; instanceId: string }]
  animateStart: [detail: { state: string }]
  animateComplete: [detail: { state: string; duration?: number; instanceId: string }]
}>()
const swfPlayer = inject(swfPlayerKey, undefined)
const petRenderRef = useTemplateRef<HTMLDivElement>('pet-render')
type Movie = {
  key: string
  scope: string
  layer: HTMLDivElement
  player?: AnimationPlayer
  states?: ActionState[]
  ready: Promise<ActionState[]>
  dispose: () => void
}
let currentMovie: Movie | undefined
let preparedMovie: Movie | undefined
const loadedStates = ref<ActionState[]>([])
const imageFailed = ref(false)
const availableState = ref<ActionState[]>([])
const inited = computed(() => availableState.value.length > 0)
const ready = ref<Promise<void>>(Promise.resolve())
const mediaScope = computed(() => mediaEnvironment().scope)
const failedMovie = ref(false)
const failedImages = ref(new Set<string>())
watch(
  [
    mediaScope,
    () => form.value.skin?.key,
    () => form.value.skin?.version,
    () => animationKey(form.value.skin ?? {}),
    () => form.value.skin?.portrait,
    () => form.value.skin?.battle?.fallback,
    () => form.value.presentation.portrait,
    () => form.value.presentation.icon,
    () => form.value.presentation.battle?.source,
    () => form.value.presentation.battle?.fallback,
  ],
  () => {
    failedMovie.value = false
    failedImages.value.clear()
  },
  { flush: 'sync' },
)
function firstImage(...urls: (string | undefined)[]) {
  return urls.find(url => url && !failedImages.value.has(url))
}
const skinFallback = computed(() => firstImage(form.value.skin?.battle?.fallback, form.value.skin?.portrait))
const displaySkin = computed(() => {
  const selected = form.value.skin
  if (!selected?.battle) return selected
  const { battle, ...rest } = selected
  const failed = battle.renderer === 'image' ? failedImages.value.has(battle.source) : failedMovie.value
  if (!failed) return selected
  if (skinFallback.value) return { ...rest, battle: { renderer: 'image' as const, source: skinFallback.value } }
  return rest
})
const appearance = computed(() => mergeAppearance(form.value.presentation, displaySkin.value))
const model = computed(() => appearance.value.battle)
const movieUrl = computed(() => (model.value && model.value.renderer !== 'image' ? model.value.source : ''))
const imageUrl = computed(() => (model.value?.renderer === 'image' ? firstImage(model.value.source) : ''))
const fallbackUrl = computed(() => {
  const base = form.value.presentation
  return firstImage(
    skinFallback.value,
    base.battle?.renderer === 'image' ? base.battle.source : undefined,
    base.battle?.fallback,
    base.portrait,
    base.icon,
  )
})
const pose = computed(() => {
  const { anchor = [0.5, 1], offset = [0, 0], scale = 1 } = appearance.value
  const x = 415 + (anchor[0] - 0.5) * 310
  const y = 570 + (anchor[1] - 1) * 310
  return {
    transformOrigin: (props.reverse ? 'calc(100% - ' + x + 'px)' : x + 'px') + ' ' + y + 'px',
    transform:
      'translate(' +
      (props.reverse ? -1 : 1) * (offset[0] + 415 - x) +
      'px,' +
      (offset[1] + 570 - y) +
      'px) scale(' +
      scale +
      ')',
  }
})
const animationUrl = computed(() => (props.imageOnly || imageUrl.value ? '' : movieUrl.value))
const usesPlaceholder = computed(() => !movieUrl.value && !imageUrl.value && !fallbackUrl.value)
const portrait = computed(() => imageUrl.value || fallbackUrl.value || unknownPet)
const { url: portraitUrl, error: portraitLoadError } = useMediaImage(
  () => portrait.value,
  () => !inited.value,
)
const fallbackActive = ref(false)
const portraitLoaded = ref(false)
// A failed poster must not restart an animation that is still loading.
const staticPortrait = computed(() => (animationUrl.value ? undefined : portrait.value))
watch(
  portrait,
  () => {
    portraitLoaded.value = false
    imageFailed.value = false
  },
  { flush: 'sync' },
)
let generation = 0
let resolveReady: (() => void) | undefined
let rejectReady: ((error: Error) => void) | undefined
// Settles when the current movie is loaded or has failed; never rejects.
const movieReady = ref<Promise<void>>(Promise.resolve())
let settleMovie: (() => void) | undefined

function animationKey(p: SpeciesPresentation) {
  return JSON.stringify([p.battle?.renderer, p.battle?.source, p.battle?.materials, p.actions])
}
const currentKey = computed(() => animationKey(appearance.value))
function preparedFor(url: string) {
  return url && preparedMovie?.key === currentKey.value && preparedMovie.scope === mediaScope.value
    ? preparedMovie
    : undefined
}

watch(
  [() => movieUrl.value, () => imageUrl.value, () => props.imageOnly, staticPortrait, mediaScope, currentKey],
  () => {
    generation++
    rejectReady?.(new Error('精灵资源已切换'))
    // Publish the prepared states before Vue decides whether to mount the static portrait.
    loadedStates.value = preparedFor(animationUrl.value)?.states ?? []
    availableState.value = loadedStates.value
    imageFailed.value = false
    fallbackActive.value = false
    portraitLoaded.value = false
    ready.value = new Promise<void>((resolve, reject) => {
      resolveReady = resolve
      rejectReady = reject
    })
    settleMovie?.()
    movieReady.value = new Promise<void>(resolve => {
      settleMovie = resolve
      if (!animationUrl.value) resolve()
    })
    // A source can fail before the battle preparation starts awaiting it.
    void ready.value.catch(() => {})
  },
  { immediate: true, flush: 'sync' },
)

function configureMovie(movie: Movie) {
  movie.player?.configure({
    reverse: props.reverse,
    width: movie.layer.clientWidth || 1000,
    height: movie.layer.clientHeight || 600,
  })
}

// Keep each player in its own mounted layer. Moving a live iframe reloads its document.
function loadMovie(presentation: SpeciesPresentation, host: HTMLDivElement): Movie {
  const layer = document.createElement('div')
  layer.style.cssText = 'position:absolute;inset:0;opacity:0'
  host.append(layer)
  const controller = new AbortController()
  const { signal } = controller
  const movie: Movie = {
    key: animationKey(presentation),
    scope: mediaScope.value,
    layer,
    ready: load(),
    dispose() {
      controller.abort()
      movie.player?.dispose()
      layer.remove()
    },
  }
  async function load() {
    await waitForMediaPriority('deferred', signal)
    signal.throwIfAborted()
    const renderer = await createAnimationPlayer({
      swfPlayer,
      model: presentation.battle!,
      preview: props.preview ? 'team' : undefined,
      actions: presentation.actions,
      signal,
      layer,
      emit: event => {
        if (signal.aborted) return
        if (event.type === 'error' && preparedMovie === movie) {
          preparedMovie = undefined
          movie.dispose()
          return
        }
        if (currentMovie !== movie) return
        if (event.type === 'error') {
          loadedStates.value = []
          availableState.value = []
          fallbackActive.value = true
          if (model.value && form.value.skin?.battle === model.value) failedMovie.value = true
          return
        }
        if (!inited.value) return
        if (event.type === 'hit') emit('hit', { state: event.state, instanceId: event.instance })
        if (event.type === 'complete')
          emit('animateComplete', {
            state: event.state,
            duration: event.duration,
            instanceId: event.instance,
          })
      },
    })
    if (signal.aborted) {
      renderer.dispose()
      signal.throwIfAborted()
    }
    movie.player = renderer
    const states = await renderer.load()
    signal.throwIfAborted()
    configureMovie(movie)
    movie.states = states as ActionState[]
    return movie.states
  }
  return movie
}

watch(
  [animationUrl, petRenderRef, () => imageUrl.value, () => props.imageOnly, staticPortrait, mediaScope, currentKey],
  async ([url, element]) => {
    currentMovie?.dispose()
    currentMovie = undefined
    if (!url || !element) return
    const current = generation
    const finish = resolveReady
    const fail = rejectReady
    const settled = settleMovie
    const prepared = preparedFor(url)
    if (prepared) preparedMovie = undefined
    const movie = prepared ?? loadMovie(appearance.value, element)
    currentMovie = movie
    movie.layer.style.opacity = '1'
    try {
      const states = await movie.ready
      if (current !== generation) return
      loadedStates.value = states
      finish?.()
      settled?.()
    } catch (error) {
      if (current !== generation) return
      settled?.()
      if (model.value && form.value.skin?.battle === model.value) {
        failedMovie.value = true
        return
      }
      fallbackActive.value = true
      if (fallbackUrl.value) {
        if (imageFailed.value || portraitLoadError.value) fail?.(new Error('精灵图片加载失败'))
        else if (portraitLoaded.value) finish?.()
      } else fail?.(error instanceof Error ? error : new Error('精灵动画加载失败'))
    }
  },
  { flush: 'post' },
)
watch(
  [() => form.value.nextPresentation, animationUrl, petRenderRef, mediaScope, currentKey],
  ([next, url, host]) => {
    if (preparedFor(url)) return
    preparedMovie?.dispose()
    preparedMovie = undefined
    if (!host || !next?.battle || next.battle.renderer === 'image' || animationKey(next) === currentKey.value) return
    const movie = loadMovie(next, host)
    preparedMovie = movie
    void movie.ready.catch(() => {
      if (preparedMovie !== movie) return
      preparedMovie = undefined
      movie.dispose()
    })
  },
  { flush: 'post' },
)
watch(
  () => props.reverse,
  () => {
    if (currentMovie) configureMovie(currentMovie)
    if (preparedMovie) configureMovie(preparedMovie)
  },
)

function activateLoadedSwf() {
  availableState.value = loadedStates.value
}
// A skill keeps its chosen renderer. A switch can activate the incoming
// sprite explicitly while it is still offscreen.
watch(
  [loadedStates, () => props.allowRecovery],
  ([, allowed]) => {
    if (allowed) activateLoadedSwf()
  },
  { flush: 'sync' },
)

onUnmounted(() => {
  generation++
  preparedMovie?.dispose()
  currentMovie?.dispose()
  rejectReady?.(new Error('精灵组件已卸载'))
  settleMovie?.()
})
// A declared fallback image makes the sprite ready; its SWF replaces it once loaded and recovery is allowed.
const handleImageLoad = (event: Event) => {
  if ((event.currentTarget as HTMLImageElement).getAttribute('src') !== portraitUrl.value) return
  portraitLoaded.value = true
  if (props.imageOnly || imageUrl.value || fallbackUrl.value || fallbackActive.value || usesPlaceholder.value)
    resolveReady?.()
}
const handleImageError = (event?: Event) => {
  if (event && (event.currentTarget as HTMLImageElement).getAttribute('src') !== portraitUrl.value) return
  const failed = portrait.value
  if (failed !== unknownPet) {
    failedImages.value.add(failed)
    if (portrait.value !== failed) return
  }
  imageFailed.value = true
  if (props.imageOnly || !movieUrl.value || fallbackActive.value) rejectReady?.(new Error('精灵图片加载失败'))
}
watch(portraitLoadError, error => {
  if (error) handleImageError()
})
const movieStatus = computed(() => {
  if (props.imageOnly) return 'image-mode'
  if (!movieUrl.value) return 'no-movie'
  if (fallbackActive.value) return 'failed'
  if (inited.value) return 'ready'
  return loadedStates.value.length ? 'waiting-for-recovery' : 'loading'
})
function canPlaySkill(state: ActionState, skillId: string) {
  if (!inited.value) return false
  const override = appearance.value.skills?.[skillId]?.action
  return availableState.value.includes(state) || !!(override && currentMovie?.player?.supportsClip(override))
}
const setState = async (state: ActionState, effect?: ArrayBuffer, skillId?: string) => {
  if (skillId ? !canPlaySkill(state, skillId) : !availableState.value.includes(state)) return
  // Announce before playback so a superseded cast can release its wait instead of
  // stalling the queue until the health monitor intervenes.
  if (currentMovie) emit('animateStart', { state })
  await currentMovie?.player?.setState(state, effect, skillId ? appearance.value.skills?.[skillId]?.action : undefined)
}
const getState = async () => (inited.value ? currentMovie?.player?.getState() : ActionState.IDLE)
watch([() => props.defeated, availableState], ([defeated, states], [previous]) => {
  if (defeated && states.includes(ActionState.DEAD)) void setState(ActionState.DEAD)
  else if (!defeated && previous) void setState(ActionState.IDLE)
})
const nextMovieReady = () => preparedMovie?.ready
defineExpose({
  setState,
  getState,
  canPlaySkill,
  movieStatus,
  availableState,
  ready,
  movieReady,
  activateLoadedSwf,
  nextMovieReady,
  prepareTransformation,
})
</script>
<template>
  <div class="w-full h-full overflow-visible">
    <div class="absolute inset-0" :style="pose" :data-skin="displaySkin?.key">
      <div
        v-if="!inited"
        class="battle-pet-fallback"
        :class="{ 'battle-pet-fallback--reverse': reverse }"
        data-testid="pet-static-fallback"
      >
        <img
          v-if="!imageFailed && portraitUrl"
          :key="`${generation}-${portraitUrl}`"
          :src="portraitUrl"
          :style="portraitStyle(portrait)"
          alt="精灵静态形象"
          @load="handleImageLoad"
          @error="handleImageError"
        />
        <svg v-else viewBox="0 0 180 180" aria-label="精灵形象不可用" role="img">
          <path d="M90 15 160 55v70l-70 40-70-40V55Z" fill="var(--battle-panel)" stroke="var(--battle-cyan)" />
          <path d="M65 65q25-30 50 0t-25 35v16m0 12v8" fill="none" stroke="var(--battle-cyan)" stroke-width="8" />
        </svg>
      </div>
      <div
        v-if="!imageOnly && (!imageUrl || form.nextPresentation)"
        class="relative overflow-visible pet-render w-full h-full"
        :style="{ opacity: inited ? 1 : 0 }"
        ref="pet-render"
      />
    </div>
  </div>
</template>
<style scoped>
.battle-pet-fallback {
  position: absolute;
  left: 260px;
  top: 260px;
  width: 310px;
  height: 310px;
}
.battle-pet-fallback img,
.battle-pet-fallback svg {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.battle-pet-fallback--reverse {
  left: auto;
  right: 260px;
  transform: scaleX(-1);
}
</style>
