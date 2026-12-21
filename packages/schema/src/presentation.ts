import { sha256Hex } from '@arcadia-eternity/const'
import { z } from 'zod'
import { mediaKindForResource, mediaMimeTypes, type MediaKind } from './media-formats'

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

export const BattleRendererSchema = z.enum(['image', 'seer2-swf', 'flash-timeline', 'unity-mesh'])
export type BattleRenderer = z.infer<typeof BattleRendererSchema>
export const battleMediaKinds = {
  image: 'image',
  'seer2-swf': 'swf',
  'flash-timeline': 'swf',
  'unity-mesh': 'unity',
} as const satisfies Record<BattleRenderer, MediaKind>
const label = z.string().trim().min(1).max(100)
const pair = (min: number, max: number) => z.tuple([z.number().min(min).max(max), z.number().min(min).max(max)])

// Packages reference local IDs or namespaced resources. Installed models use resolved URLs.
export function speciesPresentationSchema<R extends z.ZodType>(reference: R) {
  const battle = z
    .strictObject({
      renderer: BattleRendererSchema,
      source: reference,
      fallback: reference.optional(),
      materials: reference.optional(),
    })
    .refine(model => model.materials === undefined || model.renderer === 'unity-mesh', {
      message: '材质包仅适用于 Unity 动画',
      path: ['materials'],
    })
  return z.strictObject({
    icon: reference.optional(),
    portrait: reference.optional(),
    cry: reference.optional(),
    battle: battle.optional(),
    scale: z.number().min(0.1).max(5).optional(),
    offset: pair(-2000, 2000).optional(),
    anchor: pair(0, 1).optional(),
    actions: z.record(label, label).optional(),
    skills: z
      .record(
        z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,255}$/),
        z.strictObject({ action: label.optional(), sfx: reference.optional(), vfx: reference.optional() }),
      )
      .optional(),
  })
}
export const ShieldColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/)
export const ContentPresentationSchema = speciesPresentationSchema(ResourceReferenceSchema).extend({
  sfx: ResourceReferenceSchema.optional(),
  vfx: ResourceReferenceSchema.optional(),
  shieldColor: ShieldColorSchema.optional(),
  background: ResourceReferenceSchema.optional(),
  music: ResourceReferenceSchema.optional(),
})
export type SpeciesPresentation = z.output<ReturnType<typeof speciesPresentationSchema<z.ZodString>>>

const ResourceMimeSchema = z.enum(mediaMimeTypes)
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
  kind: z.enum(['image', 'audio', 'swf', 'unity']),
  sha256: sha256.optional(),
  source: nonempty,
  name: z.string().optional(),
  tags,
})
export const PresentationBindingSchema = z
  .strictObject({
    id: nonempty,
    target: z.strictObject({ kind: z.enum(['species', 'skills', 'marks']), id: nonempty }),
    ...ContentPresentationSchema.shape,
  })
  .refine(binding => binding.shieldColor === undefined || binding.target.kind === 'marks', {
    path: ['shieldColor'],
    message: '护盾颜色仅适用于印记表现',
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

export function describePresentationFile(id: string, source: string, mime: string, bytes: Uint8Array) {
  return { id, kind: 'file' as const, source, mime, bytes: bytes.byteLength, sha256: sha256Hex(bytes) }
}

export function verifyPresentationFile(resource: Extract<PresentationResource, { kind: 'file' }>, bytes: Uint8Array) {
  if (bytes.byteLength !== resource.bytes || sha256Hex(bytes) !== resource.sha256)
    throw new Error('资源校验失败：' + resource.id)
}

const mediaSlots = {
  icon: 'image',
  portrait: 'image',
  cry: 'audio',
  sfx: 'audio',
  vfx: 'swf',
  background: 'image',
  music: 'audio',
} as const

/** Resolve only resource references, keeping action names and numeric pose data intact. */
export function mapPresentationResources(
  presentation: ContentPresentation,
  resolve: (reference: ResourceReference, kind: MediaKind) => string,
): SpeciesPresentation & Pick<ContentPresentation, 'sfx' | 'vfx' | 'background' | 'music' | 'shieldColor'>
export function mapPresentationResources(
  presentation: ContentPresentation,
  resolve: (reference: ResourceReference, kind: MediaKind) => ResourceReference,
): ContentPresentation
export function mapPresentationResources(
  presentation: ContentPresentation,
  resolve: (reference: ResourceReference, kind: MediaKind) => ResourceReference,
): ContentPresentation {
  const result = { ...presentation }
  for (const key of Object.keys(mediaSlots) as (keyof typeof mediaSlots)[]) {
    const ref = presentation[key]
    if (ref !== undefined) result[key] = resolve(ref, mediaSlots[key])
  }
  const model = presentation.battle
  if (model)
    result.battle = {
      renderer: model.renderer,
      source: resolve(model.source, battleMediaKinds[model.renderer]),
      ...(model.fallback !== undefined && { fallback: resolve(model.fallback, 'image') }),
      ...(model.materials !== undefined && { materials: resolve(model.materials, 'unity') }),
    }
  if (presentation.skills)
    result.skills = Object.fromEntries(
      Object.entries(presentation.skills).map(([id, skill]) => [
        id,
        {
          ...skill,
          ...(skill.sfx !== undefined && { sfx: resolve(skill.sfx, 'audio') }),
          ...(skill.vfx !== undefined && { vfx: resolve(skill.vfx, 'swf') }),
        },
      ]),
    )
  return result
}

export function presentationResources(presentation: ContentPresentation) {
  const resources: { reference: ResourceReference; kind: MediaKind }[] = []
  mapPresentationResources(presentation, (reference, kind) => {
    resources.push({ reference, kind })
    return reference
  })
  return resources
}

export function presentationResourceDefinition(resource: PresentationResource) {
  const { id, source, tags } = resource
  // Older HTTP entries may omit MIME and use extensionless URLs.
  const kind = mediaKindForResource(resource) ?? 'swf'
  return { id, kind, source, tags, ...(resource.kind === 'http' && { sha256: resource.sha256 }) }
}
