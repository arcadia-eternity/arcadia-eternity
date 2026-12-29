import type { ContentPrototypeData } from '@arcadia-eternity/battle/engine'
import {
  isContentLocaleField,
  contentLocaleCollection,
  contentLocaleIds,
  SkillSchema,
  SpeciesSchema,
  PublishedPetPresetSchema,
  type PublishedPetPreset,
  parseWithErrors,
  validateMark,
  type PresentationManifest,
} from '@arcadia-eternity/schema'
import {
  readSkillParameterCatalog,
  readElementCatalog,
  readEnhancementStages,
  readNatureCatalog,
  skillMarkRelationKey,
  type EffectMarkRelations,
} from '@arcadia-eternity/const'
import { presentationIndex } from './presentation'

type DisplayPackage = { namespace: string; manifest: PresentationManifest }

export { mapPresentationResources } from '@arcadia-eternity/schema'

function* projectRows<T>(rows: readonly unknown[], project: (row: unknown) => T) {
  const result: T[] = []
  for (const row of rows) {
    result.push(project(row))
    if (result.length % 32 === 0) yield
  }
  return result
}

// Both paths must project the same records in the same order, including
// defaults, coercion, validation failures and the final cross-record bindings.
function* displayCatalog(
  data: ContentPrototypeData,
  manifests: readonly PresentationManifest[] = [],
  packages: readonly DisplayPackage[] = [],
  {
    includeRuleDetails = false,
    effectMarkRelations,
  }: { includeRuleDetails?: boolean; effectMarkRelations?: EffectMarkRelations } = {},
) {
  const publicRelations: Record<string, EffectMarkRelations[string]> = {}
  const text = (raw: unknown) => {
    const record = raw as Record<string, unknown>
    return {
      ...(typeof record.name === 'string' && { name: record.name }),
      ...(typeof record.description === 'string' && { description: record.description }),
    }
  }
  const skillParameters = readSkillParameterCatalog(data)
  const presets = new Map<string, PublishedPetPreset[]>()
  const seen = new Set<string>()
  for (const raw of data.presets ?? []) {
    const preset = PublishedPetPresetSchema.parse(raw)
    if (seen.has(preset.id)) throw new Error(`DUPLICATE_PET_PRESET: ${preset.id}`)
    seen.add(preset.id)
    const group = presets.get(preset.species) ?? []
    group.push(preset)
    presets.set(preset.species, group)
  }
  const result = {
    ...(skillParameters.members.length || skillParameters.groups.length || skillParameters.profiles.length
      ? { skillParameters }
      : {}),
    ...((data.elements !== undefined || data.matchupTables !== undefined) && readElementCatalog(data)),
    ...(data.enhancements !== undefined && { enhancements: readEnhancementStages(data.enhancements) }),
    ...(data.natures !== undefined && { natures: readNatureCatalog(data.natures) }),
    species: yield* projectRows(data.species, raw => {
      const species = parseWithErrors(SpeciesSchema, raw)
      const group = presets.get(species.id)
      if (group) species.presets = group
      return { ...species, ...text(raw) }
    }),
    skills: yield* projectRows(data.skills, raw => {
      const { effect, ...display } = parseWithErrors(SkillSchema, raw)
      if (!includeRuleDetails && effectMarkRelations) {
        const key = skillMarkRelationKey(display.id)
        const rows = [...(effect ?? []), key].flatMap(id =>
          Object.hasOwn(effectMarkRelations, id) ? effectMarkRelations[id] : [],
        )
        if (rows.length) publicRelations[key] = rows
      }
      return { ...display, ...(includeRuleDetails && effect && { effect }), ...text(raw) }
    }),
    ...(effectMarkRelations && { effectMarkRelations: includeRuleDetails ? effectMarkRelations : publicRelations }),
    marks: yield* projectRows(data.marks, raw => {
      const { id, tags, presentation, config, effect } = validateMark(raw)
      return {
        id,
        tags: tags ?? [],
        ...(presentation && { presentation }),
        ...(includeRuleDetails && config && { config }),
        ...(includeRuleDetails && effect && { effect }),
        ...text(raw),
      }
    }),
  }
  const bindings = presentationIndex(manifests)
  const skillIds = new Set<string>(result.skills.map(skill => skill.id))
  for (const { namespace, manifest } of packages)
    for (const { id: _id, target, ...presentation } of manifest.bindings) {
      const id = namespace ? `${namespace}:${target.id}` : target.id
      if (namespace && presentation.skills) {
        presentation.skills = Object.fromEntries(
          Object.entries(presentation.skills).map(([skill, appearance]) => {
            const local = namespace + ':' + skill
            return [skillIds.has(local) ? local : skill, appearance]
          }),
        )
      }
      bindings.set(`${target.kind}:${id}`, presentation)
    }
  for (const kind of ['species', 'skills', 'marks'] as const) {
    for (const row of result[kind]) {
      const presentation = bindings.get(`${kind}:${row.id}`)
      if (presentation) {
        row.presentation = structuredClone(presentation)
        bindings.delete(`${kind}:${row.id}`)
      }
    }
  }
  // Node source manifests may contain bindings for records excluded from the
  // current runtime. Prepared npm bindings must always point into its catalog.
  for (const { namespace, manifest } of packages)
    for (const { target } of manifest.bindings) {
      const id = namespace ? `${namespace}:${target.id}` : target.id
      if (bindings.has(`${target.kind}:${id}`)) throw new Error(`PRESENTATION_TARGET: ${id}`)
    }
  return result
}

/** Project prepared rules to the fields a display client can consume. */
export function buildDisplayCatalog(...args: Parameters<typeof displayCatalog>) {
  const batches = displayCatalog(...args)
  let batch = batches.next()
  while (!batch.done) batch = batches.next()
  return batch.value
}

/** A browser can yield or cancel between batches of an immutable prepared environment. */
export async function buildDisplayCatalogInBatches(
  checkpoint: () => Promise<void>,
  ...args: Parameters<typeof displayCatalog>
) {
  const batches = displayCatalog(...args)
  let batch = batches.next()
  while (!batch.done) {
    await checkpoint()
    batch = batches.next()
  }
  return batch.value
}

/** Assemble content text for the exact display records in this environment. */
export function buildDisplayLocales(
  packages: readonly DisplayPackage[],
  official: Record<string, Record<string, unknown>>,
  content: ContentPrototypeData,
) {
  const bundles: Record<string, Record<string, Record<string, unknown>>> = {}
  const ids = contentLocaleIds(content)
  const add = (language: string, namespace: string, entries: unknown, prefix = '') => {
    const collection = contentLocaleCollection(namespace)
    if (!collection) throw new Error('LOCALE_NAMESPACE_FORBIDDEN')
    if (!entries || typeof entries !== 'object' || Array.isArray(entries)) throw new Error('LOCALE_INVALID')
    const known = ids[collection]
    const target = ((bundles[language] ??= {})[namespace] ??= {})
    for (const [key, raw] of Object.entries(entries)) {
      const id = `${prefix}${key}`
      // Official bundles also contain records excluded from this runtime. Never export unrelated UI/local data.
      if (!known.has(id)) {
        if (prefix) throw new Error('LOCALE_CONTENT_NOT_FOUND')
        continue
      }
      if (Object.hasOwn(target, id)) throw new Error('LOCALE_CONFLICT')
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('LOCALE_INVALID')
      const fields: Record<string, string> = {}
      for (const [field, value] of Object.entries(raw)) {
        if (!isContentLocaleField(namespace, field)) {
          if (prefix) throw new Error('LOCALE_FIELD_FORBIDDEN')
          continue
        }
        if (typeof value !== 'string' || value.length > 16_384) throw new Error('LOCALE_INVALID')
        fields[field] = value
      }
      target[id] = fields
    }
  }
  for (const [language, namespaces] of Object.entries(official ?? {}))
    for (const [namespace, entries] of Object.entries(namespaces))
      if (contentLocaleCollection(namespace)) add(language, namespace, entries)
  for (const pkg of packages)
    for (const [language, namespaces] of Object.entries(pkg.manifest.locales))
      for (const [namespace, entries] of Object.entries(namespaces))
        add(language, namespace, entries, pkg.namespace ? `${pkg.namespace}:` : '')
  return { defaultLocale: packages[0]?.manifest.defaultLocale ?? 'zh-CN', bundles }
}
