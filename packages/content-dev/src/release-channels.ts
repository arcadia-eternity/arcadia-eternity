import semver from 'semver'
import { z } from 'zod'
import { isRecord } from './types.ts'

export const channelUrl =
  'https://raw.githubusercontent.com/arcadia-eternity/arcadia-eternity/main/releases/channels.json'
const version = z.string().refine(v => semver.valid(v) === v && !semver.prerelease(v))
const archive = z
  .object({
    version,
    integrity: z.string().regex(/^sha512-[A-Za-z0-9+/]{86}==$/),
  })
  .strict()
const recipe = archive.extend({ digest: z.string().regex(/^[a-f0-9]{64}$/) })
const channel = z
  .object({
    revision: z.number().int().positive().safe(),
    engine: z
      .string()
      .min(1)
      .max(256)
      .refine(v => !!v.trim() && !!semver.validRange(v)),
    base: archive,
    environments: z
      .object({
        'builtin-server': recipe,
        'training-120': recipe,
        'random-battle': recipe,
      })
      .strict(),
  })
  .strict()
export const releaseChannels = z
  .object({ schemaVersion: z.literal(1), stable: channel, preview: channel.optional() })
  .strict()
  .transform(({ schemaVersion, stable, preview }) => ({ schemaVersion, stable, preview: preview ?? stable }))
export type ChannelRelease = z.infer<typeof channel>
export const channelName = z.enum(['stable', 'preview']).default('stable')

// npm metadata can be served by a mirror. Bind the executable selection and rules as well as tarball integrity.
export function recipeIdentity(pkg: Record<string, unknown>) {
  const { name, version, engines, dependencies, arcadiaEnvironment, arcadiaApproval } = pkg
  return JSON.stringify({ name, version, engines, dependencies, arcadiaEnvironment, arcadiaApproval }, (_, value) =>
    isRecord(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map(key => [key, value[key]]),
        )
      : value,
  )
}
