import {
  isContentLocaleField,
  contentLocaleCollection,
  contentLocaleIds,
  ContentPresentationSchema,
  parseWithErrors,
  type ContentPresentation,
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
    function check(ref: unknown, expected: 'image' | 'audio' | 'swf') {
      const namespace = typeof ref === 'string' ? pkg.manifest!.namespace : (ref as { namespace: string }).namespace
      const id = typeof ref === 'string' ? ref : (ref as { id: string }).id
      const provider = byNamespace.get(namespace)
      const resource = provider && resourcesByPackage.get(provider)?.get(id)
      if (!provider || !accessible.has(provider.location) || !resource)
        throw new Error(`RESOURCE_REFERENCE: ${pkg.manifest!.namespace} references unavailable ${namespace}/${id}`)
      if (
        resource.mime &&
        !(expected === 'swf'
          ? resource.mime === 'application/x-shockwave-flash'
          : resource.mime.startsWith(`${expected}/`))
      )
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
      const presentation = parseWithErrors(ContentPresentationSchema, raw) as ContentPresentation
      for (const [key, value] of Object.entries(presentation)) {
        if (key === 'battle') {
          check(presentation.battle!.source, presentation.battle!.renderer === 'image' ? 'image' : 'swf')
          if (presentation.battle!.fallback) check(presentation.battle!.fallback, 'image')
        } else check(value, key === 'vfx' ? 'swf' : ['sfx', 'cry', 'music'].includes(key) ? 'audio' : 'image')
      }
    }
  }
}
