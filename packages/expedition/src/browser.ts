import { checkpointFor, readCheckpoint, type Checkpoint, type SaveStore } from './save'
import type { ExpeditionContent } from './content'
import { standardCampaign } from './standard/departure'

/** Lamp web and desktop only. Never use a player label or email as the account key. */
export function lampLocalStore(account: string, factory: IDBFactory = indexedDB): SaveStore {
  return localStore('lamp', account, factory)
}

export function toyLocalStore(account: string, factory: IDBFactory = indexedDB): SaveStore {
  return localStore('toy', account, factory)
}

function open(platform: 'lamp' | 'toy', factory: IDBFactory): Promise<IDBDatabase> {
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
function localStore(platform: 'lamp' | 'toy', account: string, factory: IDBFactory): SaveStore {
  if (!account.trim() || account !== account.trim()) throw Error('Missing local account key')
  const owner = Object.freeze({ platform, account })
  async function access<T>(mode: IDBTransactionMode, apply: (value: unknown, store: IDBObjectStore) => T) {
    const db = await open(platform, factory)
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

// The legacy Toy slot has no verified owner. Only an explicit local migration can claim it.
// Reset it in the same transaction with an incremented sequence so an old guest tab cannot
// recreate, overwrite, or claim the same adventure twice.
export const toyGuest = 'local'

export async function migrateToyGuest(
  content: ExpeditionContent,
  account: Checkpoint,
  guest: Checkpoint,
  freshSeed: string,
  signal: AbortSignal,
  factory: IDBFactory = indexedDB,
) {
  if (account.owner.platform !== 'toy' || account.owner.account === toyGuest || account.sequence !== 0)
    throw Error('必须使用空白 Toy 档案')
  const owner = account.owner
  const source = { platform: 'toy', account: toyGuest } as const
  const db = await open('toy', factory)
  try {
    signal.throwIfAborted()
    return await new Promise<Checkpoint>((resolve, reject) => {
      const tx = db.transaction('checkpoints', 'readwrite')
      const store = tx.objectStore('checkpoints')
      const destination = store.get(owner.account)
      const original = store.get(toyGuest)
      let next: Checkpoint
      let failure: unknown
      const stop = () => {
        try {
          tx.abort()
        } catch {
          /* already committed */
        }
      }
      signal.addEventListener('abort', stop, { once: true })
      original.onsuccess = () => {
        try {
          signal.throwIfAborted()
          const current = readCheckpoint(content, owner, destination.result).save
          const prior = readCheckpoint(content, source, original.result).save
          if (
            current.sequence !== account.sequence ||
            prior.sequence !== guest.sequence ||
            guest.owner.platform !== 'toy' ||
            guest.owner.account !== toyGuest
          )
            throw Error('Stale expedition save')
          next = checkpointFor(content, owner, current.sequence + 1, prior.campaign, prior.battle, prior.parked)
          const reset = checkpointFor(content, source, prior.sequence + 1, standardCampaign(content, freshSeed))
          store.put(next, owner.account)
          store.put(reset, toyGuest)
        } catch (e) {
          failure = e
          tx.abort()
        }
      }
      tx.onabort = () => {
        signal.removeEventListener('abort', stop)
        reject(failure ?? signal.reason ?? tx.error ?? Error('迁移失败'))
      }
      tx.oncomplete = () => {
        signal.removeEventListener('abort', stop)
        resolve(next)
      }
    })
  } finally {
    db.close()
  }
}
