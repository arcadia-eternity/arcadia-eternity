import { z } from 'zod'

const nonempty = z.string().min(1)

export const AssetEngineSchema = z.literal('seer2-v2')

export const AssetTypeSchema = z.enum([
  'petSwf',
  'petSfx',
  'petSprite',
  'petPortrait',
  'markIcon',
  'skillSfx',
  'bgm',
  'uiImage',
  'misc',
])

export const AssetEntrySchema = z.object({
  id: nonempty,
  type: AssetTypeSchema,
  uri: nonempty,
  integrity: nonempty.optional(),
  mimeType: nonempty.optional(),
  tags: z.array(nonempty).optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
})

export const AssetManifestSchema = z.strictObject({
  id: nonempty,
  version: nonempty,
  engine: AssetEngineSchema,
  dependencies: z.array(nonempty).optional(),
  assets: z.array(AssetEntrySchema),
})

export const AssetLockEntrySchema = z.object({
  id: nonempty,
  version: nonempty,
  integrity: nonempty,
  source: nonempty,
})

export const AssetLockSchema = z.object({
  lockVersion: z.literal(1),
  engine: AssetEngineSchema,
  assets: z.array(AssetLockEntrySchema).min(1),
})

export type AssetEntry = z.output<typeof AssetEntrySchema>
export type AssetManifest = z.output<typeof AssetManifestSchema>
export type AssetLockEntry = z.output<typeof AssetLockEntrySchema>
export type AssetLock = z.output<typeof AssetLockSchema>
