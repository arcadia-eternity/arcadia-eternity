import {
  mapPresentationResources,
  type ContentPresentation,
  type PresentationManifest,
  type ResourceReference,
} from '@arcadia-eternity/schema'

/** Join display metadata only at a UI boundary; gameplay records remain resource-free. */
export function presentationIndex(manifests: readonly PresentationManifest[] = []) {
  const result = new Map<string, ContentPresentation>()
  for (const manifest of manifests) {
    const resources = new Map(manifest.resources.map(row => [row.id, row.source]))
    const resolve = (ref: ResourceReference): string => {
      if (typeof ref !== 'string') throw new Error('Cross-package resources require an installed npm environment')
      const source = resources.get(ref)
      if (!source) throw new Error(`Missing resource: ${ref}`)
      return source
    }
    for (const binding of manifest.bindings) {
      const { id: _id, target, ...slots } = binding
      const key = `${target.kind}:${target.id}`
      if (result.has(key)) throw new Error(`Duplicate presentation target: ${key}`)
      result.set(key, mapPresentationResources(slots, resolve))
    }
  }
  return result
}
