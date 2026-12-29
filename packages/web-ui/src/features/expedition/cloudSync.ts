import { nanoid } from 'nanoid'
import { sha256Hex } from '@arcadia-eternity/const'
import { readCheckpoint, type Checkpoint, type ExpeditionContent, type SaveStore } from '@arcadia-eternity/expedition'
import { mergeToy } from './toyMerge'
import { cloudCheckpoint, decode, inspectSlot, type CloudSlot } from './cloud'

function syncKey(store: SaveStore) {
  return ['arcadia', 'expedition', 'sync', store.owner.platform, sha256Hex(store.owner.account)].join('.')
}

type SyncStorage = Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>

export function pauseForRollback(store: SaveStore, storage: SyncStorage = localStorage) {
  const key = syncKey(store)
  const previous = storage.getItem(key)
  // A failed local CAS must never undo another tab's successful restore.
  const marker = JSON.stringify({ rollback: true, id: nanoid() })
  storage.setItem(key, marker)
  return () => {
    if (storage.getItem(key) !== marker) return
    if (previous === null) storage.removeItem?.(key)
    else storage.setItem(key, previous)
  }
}

type Base = {
  account: string
  seed: string
  sequence: number
  revision: number
  fingerprint: string
  progress?: string
}

// Compression headers and the installed content revision aren't player progress.
// Use the validated checkpoint shape, excluding local-only journey history.
function progressFingerprint(save: Checkpoint) {
  const { campaign, parked } = cloudCheckpoint(save)
  return sha256Hex(JSON.stringify([campaign, parked]))
}

// Reading a save can migrate the active and parked runs without rewriting
// IndexedDB. Prove both sides of that migration before discarding local progress.
async function matchesBeforeMigration(
  content: ExpeditionContent,
  store: SaveStore,
  sequence: number,
  previous: string,
  progress: string,
) {
  try {
    const raw = await store.read()
    if (!raw) return false
    const { save, losses } = readCheckpoint(content, store.owner, raw)
    if (losses.length || save.sequence !== sequence || progressFingerprint(save) !== progress) return false
    // Preserve the verified record's original field order and pre-migration shape.
    const { campaign, parked } = raw as { campaign: { profile: object }; parked?: unknown }
    const original = { ...campaign, profile: { ...campaign.profile, history: [] } }
    return sha256Hex(JSON.stringify([original, parked])) === previous
  } catch {
    // An unreadable local record still needs a manual choice.
    return false
  }
}

// Toy cannot publish its manifest with CAS. A competing device can win even
// after our readback succeeded. Check again before discarding this local branch.
export async function checkToyRestore(
  store: SaveStore,
  open: () => Promise<CloudSlot>,
  storage: SyncStorage = localStorage,
) {
  const key = syncKey(store)
  const raw = storage.getItem(key)
  if (!raw) return
  const base: Base & { rollback?: boolean } = JSON.parse(raw)
  if (base.rollback) return
  const slot = await open()
  const latest = await slot.read()
  await slot.check()
  if (
    slot.owner.account !== store.owner.account ||
    base.account !== slot.owner.account ||
    !latest ||
    latest.revision !== base.revision ||
    sha256Hex(latest.payload) !== base.fingerprint ||
    storage.getItem(key) !== raw
  ) {
    throw Error('云端存档已变化，请先选择要保留的进度')
  }
}

// One binding per local profile. Lamp's local player id is independent of
// the signed-in server account, so never silently rebind it on account switch.
export async function inspectSync(
  content: ExpeditionContent,
  store: SaveStore,
  local: Checkpoint,
  slot: CloudSlot,
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
) {
  const key = syncKey(store)
  const account = slot.owner.account
  let binding: string | null | undefined
  let base: (Base & { rollback?: boolean }) | undefined
  try {
    binding = (storage ?? localStorage).getItem(key)
    base = JSON.parse(binding ?? 'null')
  } catch {
    // Manual transfers remain available without persistent sync metadata.
  }
  const current = await inspectSlot(content, store, local, slot)
  const { remote, revision, fingerprint } = current
  const progress = progressFingerprint(local)
  const checkBinding = () => {
    if (binding !== undefined && (storage ?? localStorage).getItem(key) !== binding)
      throw Error('本机同步设置已变化，请重新读取')
  }
  function remember(
    save: Checkpoint,
    version: Pick<Base, 'revision' | 'fingerprint'> & { payload?: string },
    confirmed = save,
  ) {
    const value: Base = {
      account,
      seed: save.campaign.profile.seed,
      sequence: save.sequence,
      revision: version.revision,
      fingerprint: version.fingerprint,
      progress: confirmed === local ? progress : progressFingerprint(confirmed),
    }
    try {
      checkBinding()
      const cache = storage ?? localStorage
      cache.setItem(key, JSON.stringify(value))
      if (store.owner.platform === 'toy' && version.payload) cache.setItem(key + '.ancestor', version.payload)
    } catch {
      /* A completed transfer is still valid. */
    }
  }
  async function decide() {
    if (base?.rollback) return 'conflict'
    if (
      base &&
      (base.account !== account ||
        base.seed !== local.campaign.profile.seed ||
        !Number.isSafeInteger(base.sequence) ||
        base.sequence > local.sequence)
    )
      return 'conflict'
    if (!remote) {
      if (base) return 'conflict'
      if (local.sequence === 0) return 'idle'
      return store.owner.platform === 'toy' ? 'upload' : 'unbound'
    }
    if (current.losses.length) return 'conflict'
    if (!base) {
      if (local.sequence === 0 && !local.campaign.attempts && !local.campaign.profile.serial) return 'download'
      return progress === progressFingerprint(remote) ? 'equal' : 'conflict'
    }
    const sameRemote = base.revision === revision && base.fingerprint === fingerprint
    if (!base.progress) {
      // Bind legacy metadata without losing an offline edit or silently
      // accepting another device's divergent branch.
      if (sameRemote && progress === progressFingerprint(remote)) return 'equal'
      if (base.sequence === local.sequence) return 'conflict'
    }
    const changed = progress !== base.progress
    if (sameRemote) {
      if (!changed) return 'idle'
      return progress === progressFingerprint(remote) ? 'equal' : 'upload'
    }
    // Toy may persist a write even when its acknowledgement or readback times out.
    if (
      store.owner.platform === 'toy' &&
      changed &&
      revision > base.revision &&
      progress === progressFingerprint(remote)
    )
      return 'equal'
    // A Toy manifest may have overwritten our latest upload and then advanced
    // again. Never auto-download an unrelated branch over the last local copy.
    if (
      slot.verifyLineage &&
      revision > base.revision &&
      current.ancestors?.[revision - base.revision - 1] !== base.fingerprint
    )
      return progress === progressFingerprint(remote) ? 'equal' : 'conflict'
    if (!Number.isSafeInteger(base.revision) || revision <= base.revision) return 'conflict'
    if (!changed) return 'download'
    if (
      base.progress &&
      base.sequence === local.sequence &&
      (await matchesBeforeMigration(content, store, local.sequence, base.progress, progress))
    )
      return 'download'
    return 'conflict'
  }
  const decision = await decide()
  let merged: Checkpoint | undefined
  if (
    decision === 'conflict' &&
    store.owner.platform === 'toy' &&
    remote &&
    !current.losses.length &&
    base &&
    !base.rollback &&
    base.account === account &&
    base.seed === local.campaign.profile.seed &&
    Number.isSafeInteger(base.sequence) &&
    local.sequence > base.sequence &&
    revision > base.revision &&
    current.ancestors?.[revision - base.revision - 1] === base.fingerprint
  ) {
    try {
      const payload = (storage ?? localStorage).getItem(key + '.ancestor')
      if (payload && sha256Hex(payload) === base.fingerprint) {
        const ancestor = await decode(content, store.owner, payload)
        if (!ancestor.losses.length) merged = mergeToy(content, ancestor.save, local, remote)
      }
    } catch {
      // Missing storage, failed migration or invalid combinations require a manual choice.
    }
  }
  return {
    ...current,
    decision: merged ? ('merge' as const) : decision,
    async merge(beforeCommit?: () => void) {
      if (!merged || !remote) throw Error('无法自动合并')
      const saved = await current.download(() => {
        checkBinding()
        beforeCommit?.()
      }, merged)
      // The merge can equal the pre-merge local state. Only the remote branch
      // has been published, so compare subsequent edits against that progress.
      remember(local, current, remote)
      return saved
    },
    link() {
      remember(local, current)
    },
    async upload() {
      remember(local, await current.upload(decision === 'upload', checkBinding))
    },
    async download(beforeCommit?: () => void) {
      const saved = await current.download(() => {
        checkBinding()
        beforeCommit?.()
      })
      remember(saved, current)
      return saved
    },
  }
}
