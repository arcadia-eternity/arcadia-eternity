import { mediaCacheSnapshot } from './mediaLoader'
import { mediaPreloadBatches } from './mediaPreloadProgress'
import { swfRuntimeSnapshot } from './swf/assets'
import { swfQualitySnapshot } from './swf/quality'

// Loading labels can contain user-provided media names. Only export progress and timings.
export function mediaSnapshot() {
  const now = performance.now()
  return {
    cache: mediaCacheSnapshot(),
    playerCache: swfRuntimeSnapshot(),
    quality: swfQualitySnapshot(),
    preloads: mediaPreloadBatches.value.map(({ state, total, completed, failed, cached, loading, lastProgressAt }) => ({
      state,
      total,
      completed,
      failed,
      cached,
      loading: loading.size,
      lastProgressAgoMs: Math.round(now - lastProgressAt),
    })),
  }
}
