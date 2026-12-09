import { computed, onScopeDispose, ref, shallowReactive, shallowRef, watch, type ObjectDirective, type Ref } from 'vue'
import { OFFICIAL_WORKSHOP_SITES, officialWorkshopSite } from '@arcadia-eternity/pack-loader/workshop'
import { usePackageMirrors } from '@/services/packageSources'
import type { WorkshopRegistryEntry, WorkshopSummary } from '@/types/workshop'
import { fetchWorkshopPreviews, fetchWorkshopThumbnail, previewThumbnail } from './workshopPreviews'

const previewFreshness = 5 * 60_000
const missingPreviewFreshness = 30_000
const maxThumbnailRequests = 3
const maxCachedThumbnails = 48

export function useWorkshopPreviews(
  summary: Ref<WorkshopSummary | undefined>,
  registries: Ref<WorkshopRegistryEntry[]>,
) {
  type Previews = Awaited<ReturnType<typeof fetchWorkshopPreviews>>
  const manifests = new Map<string, { previews: Previews; expires: number }>()
  const manifest = shallowRef<{ scope: string; previews: Previews }>()
  const retry = ref(0)
  const scope = computed(() => {
    const view = summary.value
    if (!view || view.freshness !== 'fresh' || !view.projects.length) return ''
    const entry = registries.value.find(item => item.id === view.registry)
    return entry ? JSON.stringify([entry.id, entry.site]) : ''
  })
  watch(summary, () => {
    const cached = manifests.get(scope.value)
    if (cached && !cached.previews && cached.expires <= Date.now()) retry.value++
  })
  watch([scope, retry], async ([key], _previous, onCleanup) => {
    manifest.value = undefined
    if (!key) return
    const [registry, site] = JSON.parse(key) as [string, string]
    const sites =
      registry === 'official' && OFFICIAL_WORKSHOP_SITES.includes(site)
        ? [officialWorkshopSite(usePackageMirrors())]
        : [site]
    const request = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    onCleanup(() => {
      request.abort()
      clearTimeout(timer)
    })
    async function load() {
      const cached = manifests.get(key)
      let entry = cached && cached.expires > Date.now() ? cached : undefined
      if (!entry) {
        manifests.delete(key)
        const previews = await fetchWorkshopPreviews(sites, request.signal)
        if (request.signal.aborted || scope.value !== key) return
        entry = { previews, expires: Date.now() + (previews ? previewFreshness : missingPreviewFreshness) }
        manifests.delete(key)
        manifests.set(key, entry)
        if (manifests.size > 8) manifests.delete(manifests.keys().next().value!)
      }
      manifest.value = { scope: key, previews: entry.previews }
      if (entry.previews) {
        timer = setTimeout(() => {
          manifest.value = undefined
          if (!request.signal.aborted && scope.value === key) void load()
        }, entry.expires - Date.now())
      }
    }
    await load()
  })

  const cards = new Map<Element, string>()
  const visible = shallowReactive(new Map<Element, string>())
  const projects = computed(() => new Map(summary.value?.projects.map(project => [project.id, project])))
  const wanted = computed(() => {
    const view = summary.value
    const matches = new Map<string, string>()
    if (!view || !scope.value || manifest.value?.scope !== scope.value || !manifest.value.previews) return matches
    for (const id of visible.values()) {
      if (matches.size >= maxCachedThumbnails) break
      const project = projects.value.get(id)
      if (!project) continue
      const url = previewThumbnail(manifest.value.previews, view, project)
      if (url) matches.set(id, url)
    }
    return matches
  })
  const images = shallowReactive(new Map<string, string>())
  const requests = new Map<string, AbortController>()
  const cache = new Map<string, Blob>()
  const failures = new Set<string>()
  let observer: IntersectionObserver | undefined
  let disposed = false

  function updateThumbnails() {
    if (disposed) return
    const urls = new Set(wanted.value.values())
    for (const [url, objectUrl] of images) {
      if (urls.has(url)) continue
      images.delete(url)
      URL.revokeObjectURL(objectUrl)
    }
    for (const [url, request] of requests) {
      if (!urls.has(url)) request.abort()
    }
    for (const url of failures) {
      if (!urls.has(url)) failures.delete(url)
    }
    for (const url of urls) {
      if (images.has(url) || requests.has(url) || failures.has(url)) continue
      const cached = cache.get(url)
      if (cached) {
        images.set(url, URL.createObjectURL(cached))
        continue
      }
      if (requests.size >= maxThumbnailRequests) continue
      const request = new AbortController()
      requests.set(url, request)
      void fetchWorkshopThumbnail(url, request.signal)
        .catch(() => undefined)
        .then(blob => {
          if (request.signal.aborted) return
          if (!blob) {
            failures.add(url)
            return
          }
          cache.set(url, blob)
          images.set(url, URL.createObjectURL(blob))
          if (cache.size > maxCachedThumbnails) cache.delete(cache.keys().next().value!)
        })
        .finally(() => {
          requests.delete(url)
          updateThumbnails()
        })
    }
  }

  const vCoverCard: ObjectDirective<HTMLElement, string> = {
    mounted(element, { value }) {
      if (typeof IntersectionObserver === 'undefined') return
      observer ??= new IntersectionObserver(entries => {
        for (const entry of entries) {
          const id = cards.get(entry.target)
          if (entry.isIntersecting && id) visible.set(entry.target, id)
          else visible.delete(entry.target)
        }
      })
      cards.set(element, value)
      observer.observe(element)
    },
    beforeUnmount(element) {
      observer?.unobserve(element)
      cards.delete(element)
      visible.delete(element)
    },
  }
  watch(wanted, updateThumbnails)
  onScopeDispose(() => {
    disposed = true
    observer?.disconnect()
    for (const request of requests.values()) request.abort()
    for (const url of images.values()) URL.revokeObjectURL(url)
  })

  const cardThumbnail = (id: string) => images.get(wanted.value.get(id) ?? '')
  return { cardThumbnail, vCoverCard }
}
