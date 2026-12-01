import { z } from 'zod'

const nonempty = z.string().min(1)
const strings = z.array(nonempty)

export const PackEngineSchema = z.literal('seer2-v2')

export const PackDependencySchema = z.object({
  path: nonempty,
  id: nonempty.optional(),
  optional: z.boolean().optional(),
})

export const PackPathsSchema = z.object({
  dataDir: nonempty.optional(),
  localesDir: nonempty.optional(),
})

export const PackDataFilesSchema = z.object({
  behaviors: strings.optional(),
  parameterGroups: strings.optional(),
  parameterProfiles: strings.optional(),
  ruleSets: strings.optional(),
  parameterBindings: strings.optional(),
  elements: strings.optional(),
  matchupTables: strings.optional(),
  enhancements: strings.optional(),
  natures: strings.optional(),
  effects: strings,
  marks: strings,
  skills: strings,
  species: strings,
})

export const PackLocaleEntrySchema = z.object({
  locale: nonempty,
  files: strings.optional(),
  namespaces: strings.optional(),
})

export const PackLocalesSchema = z.union([z.record(z.string(), strings), z.array(PackLocaleEntrySchema)])

export const PackManifestSchema = z.object({
  id: nonempty,
  version: nonempty,
  engine: PackEngineSchema,
  engineRange: nonempty.optional(),
  content: nonempty.optional(),
  presentation: nonempty.optional(),
  assetsRef: z.union([nonempty, strings.min(1)]).optional(),
  layoutVersion: z.literal(1).optional(),
  dependencies: z.array(PackDependencySchema).optional(),
  paths: PackPathsSchema.optional(),
  data: PackDataFilesSchema,
  locales: PackLocalesSchema.optional(),
})

export const PackLockEntrySchema = z.object({
  id: nonempty,
  version: nonempty,
  integrity: nonempty,
  source: nonempty,
})

export const PackLockSchema = z.object({
  lockVersion: z.literal(1),
  engine: PackEngineSchema,
  packs: z.array(PackLockEntrySchema).min(1),
})

export type PackDependency = z.output<typeof PackDependencySchema>
export type PackManifest = z.output<typeof PackManifestSchema>
export type PackLockEntry = z.output<typeof PackLockEntrySchema>
export type PackLock = z.output<typeof PackLockSchema>
