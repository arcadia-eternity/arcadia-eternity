import { sha256Hex } from '@arcadia-eternity/const'
import { commitCheckpoint, type Checkpoint, type ExpeditionContent, type SaveStore } from '@arcadia-eternity/expedition'
import { toyGuest } from '@arcadia-eternity/expedition/browser'
import { inspectSlot, type CloudSlot } from './cloud'
import { capture, matchesVersion, readBinding, resolveBase, type Base, type LegacyStorage } from './syncBase'
import { decideSync } from './syncDecision'

// A later Toy manifest can replace a confirmed upload. Check the account
// even on an unbound device, before discarding the last local copy.
export async function checkToyRestore(store: SaveStore, open: () => Promise<CloudSlot>, storage?: LegacyStorage) {
  const stored = await readBinding(store, storage)
  const slot = await open()
  if (slot.owner.platform !== 'toy' || slot.owner.account !== store.owner.account) throw Error('登录账号已变化')
  const { base, pending } = stored.state ?? {}
  const previous = base ?? stored.old
  if (stored.invalid) throw Error('无法核对云端存档，本机进度已保留')
  if (pending || previous) {
    const record = await slot.read()
    const version = record && { ...record, fingerprint: sha256Hex(record.payload) }
    const empty = !record && !previous && pending?.revision === 1
    if (
      !empty &&
      ![pending, previous].some(ref => ref && ref.account === slot.owner.account && matchesVersion(ref, version))
    )
      throw Error('云端存档已变化，请先选择要保留的进度')
  }
  await slot.check()
  await stored.check()
  return stored
}

// A failed CAS leaves both the checkpoint and the previous binding untouched.
export async function restoreLocal(
  store: SaveStore,
  content: ExpeditionContent,
  local: Checkpoint,
  candidate: Checkpoint,
  backup: 'download' | 'rollback',
  openToy?: () => Promise<CloudSlot>,
  signal?: AbortSignal,
) {
  const guest = store.owner.platform === 'toy' && store.owner.account === toyGuest
  const stored = guest
    ? undefined
    : openToy
      ? await checkToyRestore(store, openToy)
      : await readBinding(store).catch(() => {
          throw Error('无法暂停自动同步，本机进度已保留')
        })
  signal?.throwIfAborted()
  const saved = await commitCheckpoint(
    store,
    content,
    local,
    candidate.campaign,
    candidate.parked ?? null,
    backup,
    stored?.update({ version: 2, rollback: true }),
  )
  stored?.retireLegacy()
  return saved
}

export async function inspectSync(
  content: ExpeditionContent,
  store: SaveStore,
  local: Checkpoint,
  slot: CloudSlot,
  storage?: LegacyStorage,
) {
  const stored = await readBinding(store, storage)
  const current = await inspectSlot(content, store, local, slot)
  const { source, remote, version, owner } = current
  const account = owner.account
  let base: Base | null | 'conflict' = 'conflict'
  let validLocal = false
  try {
    const raw = await current.readLocal()
    validLocal = true
    base = await resolveBase(content, source, raw, stored, current)
  } catch {
    // Missing/corrupt local storage or an unreadable ancestor cannot authorize automatic writes.
  }
  const plan = decideSync(content, base, source, current)
  const { decision } = plan
  async function receive(beforeCommit?: () => void, merged?: Checkpoint) {
    if (!validLocal) throw Error('Stale expedition save')
    if (!version || !remote) throw Error('云端暂无存档')
    // A local merge has incorporated this remote version. Its unpublished
    // result must still compare as a local edit on the next launch.
    const confirmed = capture(account, { ...remote, sequence: source.sequence + 1 }, version)
    const update = stored.update(
      current.losses.length ? { version: 2, rollback: true } : { version: 2, base: confirmed },
    )
    const saved = await current.download(beforeCommit, merged, update)
    stored.retireLegacy()
    return saved
  }
  return {
    ...current,
    decision,
    async merge(beforeCommit?: () => void) {
      if (plan.decision !== 'merge') throw Error('无法自动合并')
      return receive(beforeCommit, plan.merged)
    },
    async link() {
      if (decision !== 'equal' || !version) throw Error('无法确认同步')
      await current.recheck()
      await stored.replace(source.sequence, { version: 2, base: capture(account, source, version) })
    },
    async upload() {
      if (!validLocal) throw Error('Stale expedition save')
      const previous = base && base !== 'conflict' ? base.snapshot : stored.state?.base
      // The player chose to keep local progress. Even compression or an
      // account check can fail before an upload candidate is ready.
      if (decision === 'download' || decision === 'merge')
        await stored.replace(source.sequence, { version: 2, base: previous, rollback: true })
      const confirmed = await current.upload(
        decision === 'upload',
        async candidate => {
          // Only one in-flight candidate is kept. Never promote on send:
          // Lamp must acknowledge its CAS, Toy must read the exact record back.
          await stored.replace(source.sequence, {
            version: 2,
            base: previous,
            pending: capture(account, source, candidate),
            // A failed manual override must not later download the branch
            // that the player just declined.
            ...(decision !== 'upload' && { rollback: true }),
          })
        },
        stored.check,
      )
      await stored.replace(source.sequence, { version: 2, base: capture(account, source, confirmed) })
    },
    download: (beforeCommit?: () => void) => receive(beforeCommit),
  }
}
