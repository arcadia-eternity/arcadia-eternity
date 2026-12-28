import { sha256Hex } from '@arcadia-eternity/const'
import type { Checkpoint, ExpeditionContent, SaveStore } from '@arcadia-eternity/expedition'
import { mergeToy } from './toyMerge'
import { cloudCheckpoint, decode, inspectSlot, type CloudSlot } from './cloud'

function syncKey(store: SaveStore) {
  return ['arcadia', 'expedition', 'sync', store.owner.platform, sha256Hex(store.owner.account)].join('.')
}

export function pauseForRollback(store: SaveStore, storage: Pick<Storage, 'setItem'> = localStorage) {
  storage.setItem(syncKey(store), JSON.stringify({ rollback: true }))
}

type Base = { account: string; seed: string; sequence: number; revision: number; fingerprint: string }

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
  const current = await inspectSlot(content, store, local, slot)
  const { remote, revision, fingerprint, localFingerprint } = current
  let base: (Base & { rollback?: boolean }) | undefined
  try {
    base = JSON.parse((storage ?? localStorage).getItem(key) ?? 'null')
  } catch {
    // Manual transfers remain available without persistent sync metadata.
  }
  function remember(save: Checkpoint, version: Pick<Base, 'revision' | 'fingerprint'> & { payload?: string }) {
    const value: Base = {
      account,
      seed: save.campaign.profile.seed,
      sequence: save.sequence,
      revision: version.revision,
      fingerprint: version.fingerprint,
    }
    try {
      const cache = storage ?? localStorage
      cache.setItem(key, JSON.stringify(value))
      if (store.owner.platform === 'toy' && version.payload) cache.setItem(key + '.ancestor', version.payload)
    } catch {
      /* A completed transfer is still valid. */
    }
  }
  function decide() {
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
    const cloudState = (cp: Checkpoint) => {
      const { campaign, parked } = cloudCheckpoint(cp)
      return JSON.stringify([campaign, parked])
    }
    if (!base) {
      if (local.sequence === 0 && !local.campaign.attempts && !local.campaign.profile.serial) return 'download'
      return cloudState(local) === cloudState(remote) ? 'equal' : 'conflict'
    }
    const changed = localFingerprint !== base.fingerprint
    if (base.revision === revision && base.fingerprint === fingerprint) return changed ? 'upload' : 'idle'
    // Toy may persist a write even when its acknowledgement or readback times out.
    if (
      store.owner.platform === 'toy' &&
      changed &&
      revision > base.revision &&
      cloudState(local) === cloudState(remote)
    )
      return 'equal'
    return !changed && revision > base.revision ? 'download' : 'conflict'
  }
  const decision = decide()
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
      if (!merged) throw Error('无法自动合并')
      const saved = await current.download(beforeCommit, merged)
      // The merged checkpoint is one local write ahead of the verified remote.
      // The next sync rechecks the remote before publishing, even after restart.
      remember(local, current)
      return saved
    },
    link() {
      remember(local, current)
    },
    async upload() {
      remember(local, await current.upload(decision === 'upload'))
    },
    async download(beforeCommit?: () => void) {
      const saved = await current.download(beforeCommit)
      remember(saved, current)
      return saved
    },
  }
}
