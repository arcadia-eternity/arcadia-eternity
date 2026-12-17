import type { Checkpoint, SaveStore } from './save'

/** Lamp web and desktop only. Never use a player label or email as the account key. */
export function lampLocalStore(account: string, factory: IDBFactory = indexedDB): SaveStore {
  return localStore('lamp', account, factory)
}

export function toyLocalStore(account: string, factory: IDBFactory = indexedDB): SaveStore {
  return localStore('toy', account, factory)
}

function localStore(platform: 'lamp' | 'toy', account: string, factory: IDBFactory): SaveStore {
  if (!account.trim() || account !== account.trim()) throw Error('Missing local account key')
  const owner = Object.freeze({ platform, account })
  function open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = factory.open('arcadia.expedition.' + platform, 1)
      let blocked = false
      request.onupgradeneeded = () => request.result.createObjectStore('checkpoints')
      request.onerror = () => reject(request.error)
      request.onblocked = () => {
        blocked = true
        reject(Error('Expedition storage is busy'))
      }
      request.onsuccess = () => {
        if (blocked) request.result.close()
        else resolve(request.result)
      }
    })
  }
  async function access<T>(mode: IDBTransactionMode, apply: (value: unknown, store: IDBObjectStore) => T) {
    const db = await open()
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction('checkpoints', mode)
        const store = tx.objectStore('checkpoints')
        const request = store.get(account)
        let result: T
        let failure: unknown
        request.onsuccess = () => {
          try {
            result = apply(request.result, store)
          } catch (error) {
            failure = error
            tx.abort()
          }
        }
        tx.oncomplete = () => resolve(result)
        tx.onabort = () => reject(failure ?? tx.error ?? Error('Expedition write aborted'))
      })
    } finally {
      db.close()
    }
  }
  return {
    owner,
    read: () => access('readonly', v => v ?? null),
    async compareAndSet(expected, next: Checkpoint) {
      if (
        next.owner.platform !== owner.platform ||
        next.owner.account !== account ||
        next.sequence !== (expected ?? -1) + 1
      )
        throw Error('Invalid local checkpoint')
      const snapshot = structuredClone(next)
      return access('readwrite', (v, store) => {
        if (
          v === undefined
            ? expected !== null
            : !v || typeof v !== 'object' || !('sequence' in v) || v.sequence !== expected
        )
          return false
        store.put(snapshot, account)
        return true
      })
    },
  }
}
