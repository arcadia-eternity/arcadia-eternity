import { sha256Hex } from '@arcadia-eternity/const'
import type { Checkpoint, ExpeditionContent, SaveStore } from '@arcadia-eternity/expedition'
import { inspectSlot, type CloudSlot } from './cloud'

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
  const key = ['arcadia', 'expedition', 'sync', store.owner.platform, sha256Hex(store.owner.account)].join('.')
  const account = slot.owner.account
  const current = await inspectSlot(content, store, local, slot)
  const { remote, revision, fingerprint } = current
  let base: Base | undefined
  try {
    base = JSON.parse((storage ?? localStorage).getItem(key) ?? 'null')
  } catch {
    // Manual transfers remain available without persistent sync metadata.
  }
  function remember(save: Checkpoint, version: Pick<Base, 'revision' | 'fingerprint'>) {
    const value: Base = {
      account,
      seed: save.campaign.profile.seed,
      sequence: save.sequence,
      revision: version.revision,
      fingerprint: version.fingerprint,
    }
    try {
      ;(storage ?? localStorage).setItem(key, JSON.stringify(value))
    } catch {
      /* A completed transfer is still valid. */
    }
  }
  function decide() {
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
      const state = (cp: Checkpoint) => JSON.stringify([cp.campaign, cp.battle, cp.parked])
      return state(local) === state(remote) ? 'equal' : 'conflict'
    }
    const changed = local.sequence !== base.sequence
    if (base.revision === revision && base.fingerprint === fingerprint) return changed ? 'upload' : 'idle'
    return !changed && revision > base.revision ? 'download' : 'conflict'
  }
  return {
    ...current,
    decision: decide(),
    link() {
      remember(local, current)
    },
    async upload() {
      remember(local, await current.upload())
    },
    async download(beforeCommit?: () => void) {
      const saved = await current.download(beforeCommit)
      remember(saved, current)
      return saved
    },
  }
}
