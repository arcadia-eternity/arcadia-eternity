import { onScopeDispose, shallowReactive, watch, type ObjectDirective, type Ref } from 'vue'
import type { WorkshopProject, WorkshopVersion } from '@arcadia-eternity/pack-loader/workshop'
import { workshopVersionSource, type WorkshopSummary } from '@/types/workshop'
import { revocation, workshopCoverPath } from './workshopFormat'
import type { WorkshopSource } from './workshopSource'

const maxConcurrentLookups = 3

export function useWorkshopCoverVersions(summary: Ref<WorkshopSummary | undefined>, source: WorkshopSource) {
  const lookups = new WeakMap<WorkshopSummary, Map<string, Promise<WorkshopVersion[]>>>()
  const newest = shallowReactive(new Map<string, WorkshopVersion>())
  const cards = new Map<Element, string>()
  const visible = new Set<Element>()
  const attempted = new Set<string>()
  let observer: IntersectionObserver | undefined
  let active = 0
  let disposed = false

  function releaseVersions(view: WorkshopSummary, project: WorkshopProject) {
    const requests = lookups.get(view) ?? new Map<string, Promise<WorkshopVersion[]>>()
    lookups.set(view, requests)
    const cached = requests.get(project.id)
    if (cached) return cached
    const request = source.versions(view.registry, project.name, workshopVersionSource(project.source)).then(
      versions => {
        const available = versions.filter(item => !revocation(view.revocations, project.name, item.version))
        if (!disposed && view === summary.value && available[0]) newest.set(project.id, available[0])
        return available
      },
      (error: unknown) => {
        requests.delete(project.id)
        throw error
      },
    )
    requests.set(project.id, request)
    return request
  }

  function loadVisibleCovers() {
    const view = summary.value
    if (!view || disposed || active >= maxConcurrentLookups) return
    for (const element of visible) {
      if (active >= maxConcurrentLookups) break
      const id = cards.get(element)
      if (!id || attempted.has(id)) continue
      attempted.add(id)
      const project = view.projects.find(item => item.id === id)
      if (!project || !workshopCoverPath(project) || revocation(view.revocations, project.name, '*')) continue
      if (lookups.get(view)?.has(id)) continue
      active++
      void releaseVersions(view, project)
        .catch(() => undefined)
        .finally(() => {
          active--
          loadVisibleCovers()
        })
    }
  }

  const vCoverCard: ObjectDirective<HTMLElement, string> = {
    mounted(element, { value }) {
      if (typeof IntersectionObserver === 'undefined') return
      observer ??= new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (entry.isIntersecting && cards.has(entry.target)) visible.add(entry.target)
          else visible.delete(entry.target)
        }
        loadVisibleCovers()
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

  watch(summary, () => {
    newest.clear()
    attempted.clear()
    loadVisibleCovers()
  })
  onScopeDispose(() => {
    disposed = true
    observer?.disconnect()
  })

  return { newest, releaseVersions, vCoverCard }
}
