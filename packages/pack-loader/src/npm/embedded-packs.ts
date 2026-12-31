import { builtInApprovals, createBundledPackReader as createReader, readApprovedArchives } from './shipped-packs'

const archives: Record<string, () => Promise<{ default: string }>> = {
  'star-shadow-community': () => import('./shipped/star-shadow.tgz'),
  'expedition-phantom': () => import('./shipped/expedition-phantom.tgz'),
  'phantom-knights-community': () => import('./shipped/phantom-knights.tgz'),
  'joseph-community': () => import('./shipped/joseph.tgz'),
  'northern-spirit-beasts-community': () => import('./shipped/northern-spirit-beasts.tgz'),
  'southern-soul-beasts-community': () => import('./shipped/southern-soul-beasts.tgz'),
  'golden-zodiac-community': () => import('./shipped/golden-zodiac.tgz'),
  'seven-purgatories-community': () => import('./shipped/seven-purgatories.tgz'),
  'celestial-guardians-community': () => import('./shipped/celestial-guardians.tgz'),
}

declare const __ADDITIONAL_ARCHIVES__: Record<string, string>
const additional = typeof __ADDITIONAL_ARCHIVES__ === 'undefined' ? {} : __ADDITIONAL_ARCHIVES__

function decode(encoded: string) {
  return Uint8Array.from(atob(encoded), char => char.charCodeAt(0))
}

async function embeddedArchive(namespace: string) {
  if (!Object.hasOwn(archives, namespace)) throw Error('SHIPPED_DEPENDENCY_MISMATCH')
  return decode((await archives[namespace]()).default)
}

// Keep the original namespace callback for hosts that rely on embedded alternate versions.
function withAdditional(load: (namespace: string) => Promise<Uint8Array>) {
  return async (namespace: string, integrity: string) => {
    const encoded = additional[integrity]
    return typeof encoded === 'string' ? decode(encoded) : load(namespace)
  }
}

export function createBundledPackReader(load: (namespace: string) => Promise<Uint8Array>) {
  return createReader(withAdditional(load))
}

export const { loadOfficialApproval, readShippedPacks, readBundledPacks } = createBundledPackReader(embeddedArchive)

export function readShippedArchives(packages: Parameters<typeof readApprovedArchives>[1]) {
  return readApprovedArchives(withAdditional(embeddedArchive), packages)
}

// Build tools can stage all pinned versions without repacking or consulting a registry.
export async function readEmbeddedArchives({ includeAdditional = false } = {}) {
  const entries = await Promise.all(
    Object.keys(archives).map(async namespace => ({ namespace, bytes: await embeddedArchive(namespace) })),
  )
  if (includeAdditional) {
    const pins = builtInApprovals.flatMap(entry => entry.packages)
    for (const [integrity, encoded] of Object.entries(additional)) {
      const pin = pins.find(item => item.integrity === integrity)
      if (!pin) throw Error('SHIPPED_DEPENDENCY_MISMATCH')
      entries.push({ namespace: pin.namespace, bytes: decode(encoded) })
    }
  }
  return entries
}
