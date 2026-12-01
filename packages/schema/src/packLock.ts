import { z } from 'zod'

const nonempty = z.string().min(1)
const key = z.string()

export const LockProvenanceSchema = z.enum(['npm', 'workspace', 'file', 'git', 'http', 'builtin', 'unknown'])
export const LockPackageKindSchema = z.enum(['data', 'asset'])

export const LockResolutionSchema = z.object({
  integrity: nonempty.optional(),
  resolved: nonempty.optional(),
  tarball: nonempty.optional(),
  path: nonempty.optional(),
  commit: nonempty.optional(),
})

export const LockImporterDependencySchema = z.object({
  specifier: nonempty,
  version: nonempty,
  packageKey: nonempty,
})

export const LockImporterSnapshotSchema = z.object({
  specifiers: z.record(key, nonempty).optional(),
  dependencies: z.record(key, LockImporterDependencySchema).optional(),
})

export const LockPackageSnapshotSchema = z.object({
  name: nonempty,
  version: nonempty,
  kind: LockPackageKindSchema,
  engine: nonempty,
  source: nonempty,
  entry: nonempty,
  provenance: LockProvenanceSchema,
  resolution: LockResolutionSchema.optional(),
  dependencies: z.record(key, nonempty).optional(),
})

export const PackLockfileSchema = z.object({
  lockfileVersion: z.literal(1),
  generatedAt: nonempty,
  importers: z.record(key, LockImporterSnapshotSchema),
  packages: z.record(key, LockPackageSnapshotSchema),
})

export type LockProvenance = z.output<typeof LockProvenanceSchema>
export type LockPackageKind = z.output<typeof LockPackageKindSchema>
export type LockResolution = z.output<typeof LockResolutionSchema>
export type LockImporterDependency = z.output<typeof LockImporterDependencySchema>
export type LockImporterSnapshot = z.output<typeof LockImporterSnapshotSchema>
export type LockPackageSnapshot = z.output<typeof LockPackageSnapshotSchema>
export type PackLockfile = z.output<typeof PackLockfileSchema>
