import {
  encodePersonalEnvironmentBundle,
  parsePersonalEnvironmentBundle,
  type PreparedPersonalEnvironment,
} from './personalEnvironment'

interface SavedRoomEnvironment {
  id: string
  name: string
  text: string
  share?: PreparedPersonalEnvironment['share']
  source: PreparedPersonalEnvironment['reference']['source']
}
async function access<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  const open = indexedDB.open('arcadia.personal-environments', 2)
  open.onupgradeneeded = event => {
    const store =
      event.oldVersion === 0
        ? open.result.createObjectStore('snapshots', { keyPath: 'id' })
        : open.transaction!.objectStore('snapshots')
    if (event.oldVersion === 0) store.createIndex('labels', ['name', 'id'])
    store.createIndex('installationVersions', 'share.installationVersion')
  }
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(open.error)
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction('snapshots', mode)
      const request = action(transaction.objectStore('snapshots'))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error ?? new Error('环境存储不可用'))
    })
  } finally {
    db.close()
  }
}
export function listSavedRoomEnvironments() {
  if (typeof indexedDB === 'undefined') return Promise.resolve([])
  const rows: { id: string; name: string }[] = []
  const versions = new Map<string, string>()
  return access('readonly', store => {
    const versionRequest = store.index('installationVersions').openKeyCursor()
    versionRequest.onsuccess = () => {
      const cursor = versionRequest.result
      if (!cursor) return
      versions.set(String(cursor.primaryKey), String(cursor.key))
      cursor.continue()
    }
    const request = store.index('labels').openKeyCursor()
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor) return
      rows.push({ id: String(cursor.primaryKey), name: String((cursor.key as string[])[0]) })
      cursor.continue()
    }
    return request
  }).then(() => rows.map(row => ({ ...row, environmentVersion: versions.get(row.id) })))
}
export async function saveRoomEnvironment(prepared: PreparedPersonalEnvironment) {
  const record: SavedRoomEnvironment = {
    id: prepared.reference.descriptor.id,
    name:
      prepared.reference.descriptor.packages
        .filter(p => p.namespace !== 'base')
        .map(p => p.name)
        .join('、') || '基础环境',
    text: encodePersonalEnvironmentBundle(prepared.bundle),
    source: JSON.parse(JSON.stringify(prepared.reference.source)),
    share: prepared.share && JSON.parse(JSON.stringify(prepared.share)),
  }
  await access('readwrite', store => store.put(record))
}
export async function loadRoomEnvironment(id: string, signal: AbortSignal) {
  const record: SavedRoomEnvironment | undefined = await access('readonly', store => store.get(id))
  if (!record) throw new Error('找不到已保存的房间环境')
  const prepared = await parsePersonalEnvironmentBundle(record.text, record.source, signal)
  if (prepared.reference.descriptor.id !== id) {
    prepared.release()
    throw new Error('已保存的环境版本不符')
  }
  prepared.share = record.share
  return prepared
}
