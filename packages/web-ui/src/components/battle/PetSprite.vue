<script setup lang="ts">
import unknownPet from '@/assets/images/unknown-pet.svg'
import { ActionState } from 'seer2-pet-animator'
import { computed, onUnmounted, ref, useTemplateRef, watch } from 'vue'
import { useMediaImage } from '@/composition/useMediaImage'
import { createSwfPlayer } from '@/services/swf/adapter'
import type { SwfPlayer } from '@/services/swf/protocol'
import { mediaEnvironment, loadMedia } from '@/services/mediaLoader'
import { waitForMediaPriority } from '@/services/mediaPriority'

const props = withDefaults(
  defineProps<{
    swfUrl?: string
    nextSwfUrl?: string
    imageUrl?: string
    fallbackImageUrl?: string
    reverse?: boolean
    imageOnly?: boolean
    allowRecovery?: boolean
  }>(),
  {
    swfUrl: '',
    nextSwfUrl: '',
    imageUrl: '',
    fallbackImageUrl: '',
    reverse: false,
    imageOnly: false,
    allowRecovery: true,
  },
)
const emit = defineEmits<{
  hit: [detail: { state: string; instanceId: string }]
  animateComplete: [detail: { state: string; duration?: number; instanceId: string }]
}>()
const petRenderRef = useTemplateRef<HTMLDivElement>('pet-render')
type Movie = {
  url: string
  scope: string
  layer: HTMLDivElement
  player?: SwfPlayer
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
const originalSwfUrl = computed(() => (props.imageOnly || props.imageUrl ? '' : props.swfUrl))
const mediaScope = computed(() => mediaEnvironment().scope)
const usesPlaceholder = computed(() => !props.swfUrl && !props.imageUrl)
const portrait = computed(() => props.imageUrl || props.fallbackImageUrl || unknownPet)
const { url: portraitUrl, error: portraitLoadError } = useMediaImage(() => portrait.value)
const fallbackActive = ref(false)
const portraitLoaded = ref(false)
let generation = 0
let resolveReady: (() => void) | undefined
let rejectReady: ((error: Error) => void) | undefined
// Settles when the current movie is loaded or has failed; never rejects.
const movieReady = ref<Promise<void>>(Promise.resolve())
let settleMovie: (() => void) | undefined

function preparedFor(url: string) {
  return preparedMovie?.url === url && preparedMovie.scope === mediaScope.value ? preparedMovie : undefined
}

watch(
  [() => props.swfUrl, () => props.imageUrl, () => props.imageOnly, () => props.fallbackImageUrl, mediaScope],
  () => {
    generation++
    rejectReady?.(new Error('精灵资源已切换'))
    // Publish the prepared states before Vue decides whether to mount the static portrait.
    loadedStates.value = preparedFor(originalSwfUrl.value)?.states ?? []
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
function loadMovie(url: string, host: HTMLDivElement): Movie {
  const layer = document.createElement('div')
  layer.style.cssText = 'position:absolute;inset:0;opacity:0'
  host.append(layer)
  const controller = new AbortController()
  const { signal } = controller
  const movie: Movie = {
    url,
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
    const bytes = await loadMedia('swf', url, signal, 'deferred')
    signal.throwIfAborted()
    const renderer = createSwfPlayer(layer, event => {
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
    })
    movie.player = renderer
    const states = await renderer.load(bytes)
    signal.throwIfAborted()
    configureMovie(movie)
    movie.states = states as ActionState[]
    return movie.states
  }
  return movie
}

watch(
  [originalSwfUrl, petRenderRef, () => props.imageUrl, () => props.imageOnly, () => props.fallbackImageUrl, mediaScope],
  async ([url, element]) => {
    currentMovie?.dispose()
    currentMovie = undefined
    if (!url) settleMovie?.()
    if (!url || !element) return
    const current = generation
    const finish = resolveReady
    const fail = rejectReady
    const settled = settleMovie
    const prepared = preparedFor(url)
    if (prepared) preparedMovie = undefined
    const movie = prepared ?? loadMovie(url, element)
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
      if (props.fallbackImageUrl) {
        fallbackActive.value = true
        if (imageFailed.value || portraitLoadError.value) fail?.(new Error('精灵图片加载失败'))
        else if (portraitLoaded.value) finish?.()
      } else fail?.(error instanceof Error ? error : new Error('精灵动画加载失败'))
    }
  },
  { flush: 'post' },
)
watch(
  [() => props.nextSwfUrl, originalSwfUrl, petRenderRef, mediaScope],
  ([next, url, host]) => {
    if (preparedFor(url)) return
    preparedMovie?.dispose()
    preparedMovie = undefined
    if (!host || !url || !next || next === url) return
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
const handleImageLoad = () => {
  portraitLoaded.value = true
  if (props.imageOnly || props.imageUrl || props.fallbackImageUrl || fallbackActive.value || usesPlaceholder.value)
    resolveReady?.()
}
const handleImageError = () => {
  imageFailed.value = true
  if (props.imageOnly || props.imageUrl || fallbackActive.value || usesPlaceholder.value)
    rejectReady?.(new Error('精灵图片加载失败'))
}
watch(portraitLoadError, error => {
  if (error) handleImageError()
})
const setState = async (state: ActionState, effect?: ArrayBuffer) => {
  if (inited.value) await currentMovie?.player?.setState(state, effect)
}
const getState = async () => (inited.value ? currentMovie?.player?.getState() : ActionState.IDLE)
const nextMovieReady = () => preparedMovie?.ready
defineExpose({ setState, getState, availableState, ready, movieReady, activateLoadedSwf, nextMovieReady })
</script>
<template>
  <div class="w-full h-full overflow-visible">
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
      v-if="!imageOnly && !imageUrl"
      class="relative overflow-visible pet-render w-full h-full"
      :style="{ opacity: inited ? 1 : 0 }"
      ref="pet-render"
    />
  </div>
</template>
<style scoped>
.battle-pet-fallback {
  position: absolute;
  left: 260px;
  top: 260px;
  width: 310px;
  height: 310px;
  display: grid;
  place-items: center;
}
.battle-pet-fallback img,
.battle-pet-fallback svg {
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
