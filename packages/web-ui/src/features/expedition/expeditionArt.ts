import { shallowRef } from 'vue'
import { PresentationManifestSchema, type PresentationManifest } from '@arcadia-eternity/schema'
import { registerPackageMedia } from '@/services/mediaRegistry'

const urls = shallowRef<ReadonlyMap<string, string>>()
let pending: Promise<void> | undefined

export function registerExpeditionArt(presentation: PresentationManifest, base: URL) {
  const media = registerPackageMedia(
    'expedition-assets',
    presentation.resources.map(row => ({ ...row, source: new URL(row.source, base).href })),
  )
  urls.value = media.urls
  return () => {
    if (urls.value === media.urls) urls.value = undefined
    media.release()
  }
}

// This read-only package belongs to the client distribution. Keep its registration
// for the application lifetime so all visits and custom environments share it.
export function loadExpeditionArt() {
  return (pending ??= (async () => {
    const base = new URL(import.meta.env.BASE_URL, document.baseURI)
    const response = await fetch(new URL('expedition/assets.json', base))
    if (!response.ok) throw Error('无法加载远征素材包')
    const { presentation } = await response.json()
    registerExpeditionArt(PresentationManifestSchema.parse(presentation), base)
  })().catch(error => {
    pending = undefined
    throw error
  }))
}

export function expeditionArt(id: string | undefined) {
  return id ? urls.value?.get('expedition-' + id) : undefined
}
