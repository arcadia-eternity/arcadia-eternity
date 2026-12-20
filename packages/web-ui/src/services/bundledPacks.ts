import { createBundledPackReader } from '@arcadia-eternity/pack-loader/browser-install'
import { archiveName } from './installationPaths'
import { readResourceBytes } from './resourceTransport'

// Resolve only build-bound hashes, never a URL supplied by a package.
export const { readBundledPacks, readShippedPacks } = createBundledPackReader(async namespace => {
  if (!Object.hasOwn(__BUNDLED_ARCHIVES__, namespace)) throw Error('SHIPPED_DEPENDENCY_MISMATCH')
  const hash = __BUNDLED_ARCHIVES__[namespace]
  const url = new URL(
    import.meta.env.BASE_URL + 'bundled-packs/' + archiveName(hash, import.meta.env.MODE === 'expedition-toy'),
    location.href,
  )
  return readResourceBytes(url.href, { bundledEnvironment: true, cache: 'default', timeoutMs: 60_000 })
})
