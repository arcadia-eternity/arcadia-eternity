import semver from 'semver'
import type { IndependentEnvironmentRules } from '@arcadia-eternity/const'
export type Release = {
  schemaVersion: number
  version: string
  sha256: string
  defaultEnvironment?: string
  environments?: {
    id: string
    name: string
    packages: Record<string, string>
    sources: unknown[]
    requires?: unknown
    rules?: IndependentEnvironmentRules
  }[]
  packages?: { id: string; name: string; version: string; resolved?: string }[]
}
export type Installed = { release: Release; archive: Uint8Array<ArrayBuffer> }

let activeAssets: ReadonlyMap<string, Uint8Array> | undefined
export function setActiveAssets(assets: ReadonlyMap<string, Uint8Array>) {
  activeAssets = assets
}
export function installedAsset(hash: string) {
  return activeAssets?.get(hash)
}

async function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('arcadia.official-content', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('releases')
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(open.error)
  })
}

export async function readArchiveRecord<T>(key: IDBValidKey): Promise<T | undefined> {
  const db = await database()
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const request = db.transaction('releases').objectStore('releases').get(key)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally {
    db.close()
  }
}

export async function historyVersions(key: string): Promise<string[]> {
  const db = await database()
  try {
    const range = IDBKeyRange.bound([key, ''], [key, []], false, true)
    return await new Promise<string[]>((resolve, reject) => {
      const request = db.transaction('releases').objectStore('releases').getAllKeys(range)
      request.onsuccess = () =>
        resolve(
          request.result
            .flatMap(row =>
              Array.isArray(row) && row.length === 2 && typeof row[1] === 'string' && semver.valid(row[1])
                ? [row[1]]
                : [],
            )
            .sort(semver.rcompare),
        )
      request.onerror = () => reject(request.error)
    })
  } finally {
    db.close()
  }
}

export async function saveArchive(
  key: string,
  installation: Installed,
  expected: Release | undefined,
  assets: Map<string, Uint8Array>,
) {
  const db = await database()
  try {
    return await new Promise<Installed | undefined>((resolve, reject) => {
      const tx = db.transaction('releases', 'readwrite')
      const store = tx.objectStore('releases')
      const request = store.get(key)
      let result: Installed | undefined
      request.onsuccess = () => {
        result = request.result
        if (JSON.stringify(result?.release) === JSON.stringify(expected)) {
          if (result && result.release.sha256 !== installation.release.sha256)
            store.put(result, [key, result.release.version])
          for (const [hash, bytes] of assets) store.put(bytes, [key, 'asset', hash])
          store.put(installation, key)
          result = installation
        }
      }
      tx.oncomplete = () => resolve(result)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

export async function cacheArchive(key: string, installation: Installed, assets: Map<string, Uint8Array>) {
  const db = await database()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('releases', 'readwrite')
      const store = tx.objectStore('releases')
      for (const [hash, bytes] of assets) store.put(bytes, [key, 'asset', hash])
      store.put(installation, [key, 'dependency', installation.release.version])
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}
