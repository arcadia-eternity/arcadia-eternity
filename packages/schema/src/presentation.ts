import { z } from 'zod'

const localeCollections = {
  species: 'species',
  skill: 'skills',
  mark: 'marks',
  mark_ability: 'marks',
  mark_emblem: 'marks',
  mark_global: 'marks',
  element: 'elements',
  nature: 'natures',
  enhancement: 'enhancements',
} as const

/** Only object-bound text is eligible for a prepared content presentation. */
export function contentLocaleCollection(namespace: string) {
  if (Object.hasOwn(localeCollections, namespace)) return localeCollections[namespace as keyof typeof localeCollections]
}

export function isContentLocaleField(namespace: string, field: string) {
  return field === 'name' || field === 'description' || (namespace === 'element' && field === 'emoji')
}

type LocaleCollection = (typeof localeCollections)[keyof typeof localeCollections]

/** Index object IDs from admitted pack data or its display catalog. */
export function contentLocaleIds(content: Partial<Record<LocaleCollection, readonly unknown[]>>) {
  const ids = (kind: LocaleCollection) => new Set(content[kind]?.map(row => (row as { id: string }).id))
  return {
    species: ids('species'),
    skills: ids('skills'),
    marks: ids('marks'),
    natures: ids('natures'),
    elements: ids('elements'),
    enhancements: ids('enhancements'),
  }
}

const nonempty = z.string().min(1)
const sha256 = z.string().regex(/^[a-f0-9]{64}$/)
const tags = z.array(z.string()).optional()

export const ResourceReferenceSchema = z.union([nonempty, z.strictObject({ namespace: nonempty, id: nonempty })])

export const ContentPresentationSchema = z.strictObject({
  icon: ResourceReferenceSchema.optional(),
  portrait: ResourceReferenceSchema.optional(),
  cry: ResourceReferenceSchema.optional(),
  sfx: ResourceReferenceSchema.optional(),
  vfx: ResourceReferenceSchema.optional(),
  background: ResourceReferenceSchema.optional(),
  music: ResourceReferenceSchema.optional(),
  battle: z
    .strictObject({
      renderer: z.enum(['image', 'seer2-swf']),
      source: ResourceReferenceSchema,
      fallback: ResourceReferenceSchema.optional(),
    })
    .optional(),
})

const resourceMimeTypes: string[] = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'audio/ogg',
  'audio/mpeg',
  'application/x-shockwave-flash',
]
const ResourceMimeSchema = z.enum(resourceMimeTypes)
export const PresentationResourceSchema = z.union([
  z.strictObject({
    kind: z.literal('file'),
    tags,
    id: nonempty,
    source: nonempty,
    sha256,
    bytes: z
      .int()
      .min(1)
      .max(64 * 1024 * 1024),
    mime: ResourceMimeSchema,
  }),
  z.strictObject({
    kind: z.literal('http'),
    tags,
    id: nonempty,
    source: z.string().regex(/^https?:\/\//),
    sha256: sha256.optional(),
    mime: ResourceMimeSchema.optional(),
  }),
])

export const ResourceDefinitionSchema = z.strictObject({
  id: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:-]*$/),
  kind: z.enum(['image', 'audio', 'swf']),
  sha256: sha256.optional(),
  source: nonempty,
  name: z.string().optional(),
  tags,
})
export const PresentationBindingSchema = z.strictObject({
  id: nonempty,
  target: z.strictObject({ kind: z.enum(['species', 'skills', 'marks']), id: nonempty }),
  ...ContentPresentationSchema.shape,
})
export const ResourceDataSetSchema = z.array(ResourceDefinitionSchema)
export const PresentationDataSetSchema = z.array(PresentationBindingSchema)
export const PresentationManifestSchema = z.strictObject({
  version: z.literal(2),
  bindings: PresentationDataSetSchema,
  defaultLocale: nonempty,
  resources: z.array(PresentationResourceSchema).max(4096),
  locales: z.record(z.string(), z.record(z.string(), z.record(z.string(), z.unknown()))),
})

export type ResourceReference = z.output<typeof ResourceReferenceSchema>
export type ContentPresentation = z.output<typeof ContentPresentationSchema>
export type PresentationResource = z.output<typeof PresentationResourceSchema>
export type PresentationManifest = z.output<typeof PresentationManifestSchema>
