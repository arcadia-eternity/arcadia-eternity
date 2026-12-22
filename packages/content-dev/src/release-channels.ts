import semver from 'semver'
import { z } from 'zod'

// Older hosts still read the frozen v1 catalog at releases/channels.json.
export const channelUrl =
  'https://raw.githubusercontent.com/arcadia-eternity/arcadia-eternity/main/releases/stable.json'
const version = z.string().refine(v => semver.valid(v) === v && !semver.prerelease(v))
const pin = z.object({ version }).strict()
const channel = z
  .object({
    revision: z.number().int().positive().safe(),
    engine: z
      .string()
      .min(1)
      .max(256)
      .refine(v => !!v.trim() && !!semver.validRange(v)),
    base: pin,
    environments: z
      .object({
        'builtin-server': pin,
        'training-120': pin,
        'random-battle': pin,
      })
      .strict(),
  })
  .strict()
export const releaseChannels = z
  .object({ schemaVersion: z.literal(2), stable: channel, preview: channel.optional() })
  .strict()
  .transform(({ schemaVersion, stable, preview }) => ({ schemaVersion, stable, preview: preview ?? stable }))
export type ChannelRelease = z.infer<typeof channel>
export const channelName = z.enum(['stable', 'preview']).default('stable')
