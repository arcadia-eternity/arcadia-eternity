import { mkdir, readFile, rename, rm } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { bundledMedia } from '../packages/web-ui/electron/bundled-media.ts'
import { exportMediaCache } from '../packages/web-ui/electron/media-cache-archive.ts'
import { mediaLimits } from '@arcadia-eternity/schema'
import pkg from '../packages/web-ui/package.json' with { type: 'json' }

const [destination] = process.argv.slice(2)
if (process.argv.length > 3) throw new Error('Usage: node scripts/package-desktop-media.mjs [output.tar]')

const directory = fileURLToPath(new URL('../packages/web-ui/dist/.official-media', import.meta.url))
const { sources } = JSON.parse(await readFile(resolve(directory, 'index.json'), 'utf8'))
const digests = new Set(Object.values(sources))
const media = bundledMedia(directory)
const output = resolve(destination ?? `release/Arcadia-Eternity-Offline-Media-${pkg.version.replaceAll('+', '-')}.tar`)
const temporary = `${output}.${randomUUID()}.tmp`
await mkdir(dirname(output), { recursive: true })
try {
  const result = await exportMediaCache(
    {
      async *share() {
        for (const digest of [...digests].sort()) {
          const bytes = await media.read(digest, mediaLimits.image)
          if (!bytes) throw new Error(`Invalid staged official media: ${digest}`)
          yield { digest, bytes }
        }
      },
    },
    temporary,
  )
  if (result.files !== digests.size) throw new Error('Some official media was omitted from the archive')
  await rename(temporary, output)
  console.log(`Packaged ${result.files} official resources in ${output}`)
} finally {
  await rm(temporary, { force: true })
}
