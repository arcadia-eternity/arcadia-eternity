import { createBundledPackReader } from '@arcadia-eternity/pack-loader/staged-install'
import { archiveName, bundledArchiveKey } from './installationPaths'
import { readResourceBytes } from './resourceTransport'

export * from '@arcadia-eternity/pack-loader/staged-install'

// Resolve only build-bound hashes, never a URL supplied by a package.
export const { readBundledPacks, readShippedPacks, loadOfficialApproval } = createBundledPackReader(
  async (namespace, integrity) => {
    const key = bundledArchiveKey(namespace, integrity)
    if (!Object.hasOwn(__BUNDLED_ARCHIVES__, key)) throw Error('SHIPPED_DEPENDENCY_MISMATCH')
    const hash = __BUNDLED_ARCHIVES__[key]
    const url = new URL(
      import.meta.env.BASE_URL + 'bundled-packs/' + archiveName(hash, import.meta.env.MODE === 'expedition-toy'),
      location.href,
    )
    return readResourceBytes(url.href, { bundledEnvironment: true, cache: 'default', timeoutMs: 60_000 })
  },
)
