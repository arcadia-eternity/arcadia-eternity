import {
  isContentLocaleField,
  contentLocaleCollection,
  contentLocaleIds,
  ContentPresentationSchema,
  parseWithErrors,
  presentationResources,
  mediaKindForMime,
  type MediaKind,
  type ResourceReference,
} from '@arcadia-eternity/schema'
import type { InstalledNpmPackage } from './inspect'

export function validatePackagePresentations(packages: readonly InstalledNpmPackage[]) {
  const byLocation = new Map(packages.map(pkg => [pkg.location, pkg]))
  const byNamespace = new Map<string, InstalledNpmPackage>()
  for (const pkg of packages) {
    if (pkg.manifest) byNamespace.set(pkg.manifest.namespace, pkg)
    if (pkg.officialHost) byNamespace.set('base', pkg)
  }
  const resourcesByPackage = new Map(
    packages.map(pkg => [pkg, new Map(pkg.presentation?.resources.map(resource => [resource.id, resource]))]),
  )
  for (const pkg of packages) {
    if (!pkg.manifest || !pkg.draft) continue
    const ids = contentLocaleIds(pkg.draft.data)
    const accessible = new Set<string>()
    function visit(dependency: InstalledNpmPackage) {
      if (accessible.has(dependency.location)) return
      accessible.add(dependency.location)
      for (const location of Object.values(dependency.dependencies)) {
        const next = byLocation.get(location)
        if (next) visit(next)
      }
    }
    visit(pkg)
    for (const [language, namespaces] of Object.entries(pkg.presentation?.locales ?? {}))
      for (const [namespace, entries] of Object.entries(namespaces)) {
        const kind = contentLocaleCollection(namespace)
        if (!kind) throw new Error(`LOCALE_NAMESPACE: ${language}/${namespace}`)
        for (const [id, entry] of Object.entries(entries)) {
          if (!ids[kind].has(id)) throw new Error(`LOCALE_REFERENCE: ${language}/${namespace}/${id}`)
          if (
            !entry ||
            typeof entry !== 'object' ||
            Array.isArray(entry) ||
            Object.entries(entry).some(
              ([field, value]) => !isContentLocaleField(namespace, field) || typeof value !== 'string',
            )
          )
            throw new Error(`LOCALE_FORMAT: ${language}/${namespace}/${id}`)
        }
      }
    function check(ref: ResourceReference, expected: MediaKind) {
      const namespace = typeof ref === 'string' ? pkg.manifest!.namespace : ref.namespace
      const id = typeof ref === 'string' ? ref : ref.id
      const provider = byNamespace.get(namespace)
      const resource = provider && resourcesByPackage.get(provider)?.get(id)
      if (!provider || !accessible.has(provider.location) || !resource)
        throw new Error(`RESOURCE_REFERENCE: ${pkg.manifest!.namespace} references unavailable ${namespace}/${id}`)
      if (resource.mime && mediaKindForMime(resource.mime) !== expected)
        throw new Error(`RESOURCE_TYPE: ${id} cannot be used as ${expected}`)
    }
    for (const records of [pkg.draft.data.species, pkg.draft.data.skills, pkg.draft.data.marks])
      for (const record of records)
        if (['presentation', 'assetRef', 'iconRef', 'sfxRef'].some(key => key in record))
          throw new Error(`PRESENTATION_INLINE: ${record.id}`)
    const targets = new Set<string>()
    const bindingIds = new Set<string>()
    for (const binding of pkg.presentation?.bindings ?? []) {
      const { id, target, ...raw } = binding
      const key = JSON.stringify([target.kind, target.id])
      if (targets.has(key) || bindingIds.has(id)) throw new Error(`PRESENTATION_CONFLICT: ${id}`)
      targets.add(key)
      bindingIds.add(id)
      if (!ids[target.kind].has(target.id)) throw new Error(`PRESENTATION_TARGET: ${key}`)
      const presentation = parseWithErrors(ContentPresentationSchema, raw)
      for (const { reference, kind } of presentationResources(presentation)) check(reference, kind)
    }
  }
}
