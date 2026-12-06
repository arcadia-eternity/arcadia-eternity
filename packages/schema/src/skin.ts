import {
  ResourceDefinitionSchema,
  PresentationResourceSchema,
  speciesPresentationSchema,
  presentationResources,
} from './presentation'
import { mediaKindForMime } from './media-formats'
import { z } from 'zod'

export const SKIN_MANIFEST_MAX_BYTES = 32 * 1024 * 1024
const localId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/)
const resourceId = ResourceDefinitionSchema.shape.id
const contentId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:/-]{0,255}$/)
const label = z.string().trim().min(1).max(100)
const appearance = speciesPresentationSchema(resourceId)
const form = appearance.extend({ inherit: z.boolean().optional() })
export const SkinDefinitionSchema = appearance
  .extend({
    id: localId,
    species: contentId,
    name: label,
    forms: z.record(contentId, form).optional(),
  })
  .refine(skin => !skin.forms || !Object.hasOwn(skin.forms, skin.species), {
    message: '初始形态的外观应写在皮肤顶层',
    path: ['forms'],
  })
const assetPath = z
  .string()
  .regex(/^assets\/(?:[\p{L}\p{N}_-][\p{L}\p{N} _.()-]*\/)*[\p{L}\p{N}_-][\p{L}\p{N} _.()-]*\.[a-zA-Z0-9]+$/u)
const remote = z.url({ protocol: /^https?$/ }).refine(value => {
  const url = new URL(value)
  return !url.username && !url.password && !url.hash
})
const [fileResource, httpResource] = PresentationResourceSchema.options
const mime = fileResource.shape.mime
const resourceSchema = z.union([
  fileResource.extend({ id: resourceId, source: assetPath, mime }),
  httpResource.extend({ id: resourceId, source: remote, mime }),
])
const metadata = z.strictObject({
  format: z.literal('arcadia.skins.v2'),
  name: z
    .string()
    .max(160)
    .regex(/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/),
  version: z
    .string()
    .max(64)
    .regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[\w.-]+)?$/),
  license: label,
  skins: z.array(SkinDefinitionSchema).min(1).max(4096),
})
// Appearance dependencies never enter the npm graph used to assemble battle content.
const maxSkinDependencies = 32
export const SkinDependenciesSchema = z
  .record(
    metadata.shape.name,
    z.union([metadata.shape.version, z.string().regex(/^file:candidates\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.tgz$/)]),
  )
  .refine(value => Object.keys(value).length <= maxSkinDependencies, '最多 32 个可选皮肤包')

// Published declarations are strict. During installation, keep valid siblings of a broken optional entry.
export function optionalSkinDependencies(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const valid = new Map<string, string>()
  for (const [name, spec] of Object.entries(value)) {
    if (valid.size === maxSkinDependencies) break
    if (!SkinDependenciesSchema.keyType.safeParse(name).success) continue
    const parsed = SkinDependenciesSchema.valueType.safeParse(spec)
    if (parsed.success) valid.set(name, parsed.data)
  }
  return Object.fromEntries(valid)
}

export function skinPresentations(skin: SkinDefinition) {
  return [skin, ...Object.values(skin.forms ?? {})]
}

function skinResources(skin: SkinDefinition) {
  return skinPresentations(skin).flatMap(presentationResources)
}

export function skinResourceIds(skins: SkinDefinition[]) {
  const ids = new Set<string>()
  for (const skin of skins)
    for (const { reference } of skinResources(skin)) if (typeof reference === 'string') ids.add(reference)
  return ids
}
function validateSkins({ skins }: { skins: SkinDefinition[] }, ctx: z.RefinementCtx) {
  if (new Set(skins.map(skin => skin.id)).size !== skins.length)
    ctx.addIssue({ code: 'custom', message: '皮肤 ID 重复' })
}
export const SkinPackageSchema = metadata.pick({ skins: true }).superRefine(validateSkins)
export const SkinReleaseSchema = metadata
  .extend({ resources: z.array(resourceSchema).max(4096) })
  .superRefine(validateSkins)
  .superRefine(({ resources, skins }, ctx) => {
    const media = new Map(resources.map(row => [row.id, mediaKindForMime(row.mime)]))
    if (media.size !== resources.length) ctx.addIssue({ code: 'custom', message: '资源 ID 重复' })
    for (const skin of skins)
      for (const { reference, kind } of skinResources(skin)) {
        if (typeof reference === 'string' && media.get(reference) !== kind)
          ctx.addIssue({ code: 'custom', message: '找不到 ' + kind + ' 资源 ' + reference })
      }
  })
export type SkinIdentity = { name: string; version?: string }

/** Check the package boundary before resolving any file or remote media. */
export function parseSkinRelease(
  value: unknown,
  manifest: Record<string, unknown>,
  expected?: SkinIdentity,
  allowAttached = true,
) {
  const { arcadiaSkins, arcadia, arcadiaEnvironment, name, version, license } = manifest
  const attached = arcadia !== undefined || arcadiaEnvironment !== undefined
  if (
    arcadiaSkins !== 'skins.json' ||
    (attached && !allowAttached) ||
    (arcadia !== undefined && arcadiaEnvironment !== undefined)
  )
    throw Error('无效的皮肤包声明')
  if (expected && (name !== expected.name || (expected.version !== undefined && version !== expected.version)))
    throw Error('皮肤包的名称或版本与发行信息不一致')
  const pack = SkinReleaseSchema.parse(value)
  if (pack.name !== name || pack.version !== version || pack.license !== license)
    throw Error('皮肤清单与 package.json 不一致')
  return pack
}

export type SkinRelease = z.infer<typeof SkinReleaseSchema>
export type SkinPackage = z.infer<typeof SkinPackageSchema>
export type SkinDefinition = z.infer<typeof SkinDefinitionSchema>
export type SkinModel = NonNullable<SkinDefinition['battle']>
export function defineSkinPackage(pack: SkinPackage) {
  return SkinPackageSchema.parse(pack)
}
