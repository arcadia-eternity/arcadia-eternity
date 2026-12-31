import { ref, watch } from 'vue'
import { readLocalData, writeLocalData } from '../localStorage'
import { mediaBackoffDelays } from '../mediaPreloadRetry'
import { mobileSwfDevice } from './resolution'

export const swfQualityOptions = {
  auto: '自动',
  smooth: '流畅 · 0.75×',
  standard: '标准 · 1×',
  high: '高清 · 1.5×',
  native: '原生',
} as const
type Quality = keyof typeof swfQualityOptions
const fixed = { smooth: 0.75, standard: 1, high: 1.5, native: 0 } as const
const key = 'swf.quality'
const saved = readLocalData(key)
export const swfQuality = ref<Quality>(saved && Object.hasOwn(swfQualityOptions, saved) ? (saved as Quality) : 'auto')

// Zero delegates to Ruffle's live native DPR, including monitor and zoom changes.
const listeners = new Set<(ratio: number) => void>()
let ratio: number | undefined
// Count playback time only. Gaps between encounters cannot expire a retry or prove stability.
let playbackMs = 0
let frame: number | undefined
let start = 0,
  previous = 0,
  frames = 0,
  streak = 0

// Track each failed step separately so a slow native tier never blocks recovery to 1×.
const delays = mediaBackoffDelays(30_000)
const retries = new Map<number, { attempt: number; until: number }>()
let promotedAt: number | undefined

function publish(value: number) {
  if (ratio === value) return
  ratio = value
  for (const listener of listeners) listener(value)
}

let lastFps: number | undefined
export function swfQualitySnapshot() {
  return {
    mode: swfQuality.value,
    pixelRatio: ratio === 0 ? window.devicePixelRatio : ratio,
    observing: listeners.size,
    lastWindowFps: lastFps,
  }
}

function sample(now: number) {
  frame = requestAnimationFrame(sample)
  if (document.hidden || !previous || now - previous > 1000) {
    start = now
    frames = streak = 0
    previous = document.hidden ? 0 : now
    return
  }
  playbackMs += now - previous
  previous = now
  frames++
  if (ratio === undefined || now - start < 1000) return
  const fps = (frames * 1000) / (now - start)
  lastFps = Math.round(fps)
  start = now
  frames = 0
  if (promotedAt !== undefined && playbackMs - promotedAt > 10_000) {
    retries.delete(ratio)
    promotedAt = undefined
  }
  // Require two slow or six smooth seconds. Ignore isolated loading hitches.
  streak = fps < 26 ? Math.min(0, streak) - 1 : fps > 48 ? Math.max(0, streak) + 1 : 0
  if (streak > -2 && streak < 6) return
  const mobile = mobileSwfDevice(navigator)
  const ceiling = mobile ? Math.min(1, window.devicePixelRatio) : window.devicePixelRatio
  const current = Math.min(ratio || ceiling, ceiling)
  const steps = [0.75, 1, 1.5].filter(value => value < ceiling)
  const next =
    streak < 0
      ? (steps.filter(value => value < current).pop() ?? current)
      : (steps.find(value => value > current) ?? ceiling)
  const target = next === ceiling ? (mobile && ceiling === 1 ? 1 : 0) : next
  if (next > current && playbackMs < (retries.get(target)?.until ?? 0)) return
  streak = 0
  if (target === ratio) return
  if (promotedAt !== undefined) {
    if (next < current) {
      const attempt = retries.get(ratio)?.attempt ?? 0
      retries.set(ratio, { attempt: Math.min(attempt + 1, delays.length - 1), until: playbackMs + delays[attempt]! })
    } else retries.delete(ratio)
  }
  promotedAt = next > current ? playbackMs : undefined
  publish(target)
}

function pauseSampling() {
  if (frame !== undefined) cancelAnimationFrame(frame)
  frame = undefined
  previous = 0
}

function resumeSampling() {
  const mode = swfQuality.value
  if (mode !== 'auto') return publish(fixed[mode])
  if (ratio === undefined) publish(mobileSwfDevice(navigator) && window.devicePixelRatio >= 1 ? 1 : 0)
  frame = requestAnimationFrame(sample)
}

watch(
  swfQuality,
  value => {
    writeLocalData(key, value)
    pauseSampling()
    retries.clear()
    promotedAt = undefined
    playbackMs = 0
    lastFps = undefined
    ratio = undefined
    if (listeners.size) resumeSampling()
  },
  { flush: 'sync' },
)

export function observeSwfRatio(listener: (ratio: number) => void, signal: AbortSignal) {
  if (signal.aborted) return
  if (!listeners.size) resumeSampling()
  listeners.add(listener)
  listener(ratio!)
  signal.addEventListener(
    'abort',
    () => {
      listeners.delete(listener)
      if (!listeners.size) pauseSampling()
    },
    { once: true },
  )
}
