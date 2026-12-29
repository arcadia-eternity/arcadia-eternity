import { z } from 'zod'
import { sha256Hex } from '@arcadia-eternity/const'
import type { Checkpoint, ExpeditionContent, SaveStore } from '@arcadia-eternity/expedition'
import { decode, type CloudPreview, type CloudVersion } from './cloud'
import { sameProgress } from './progress'

const hash = z.string().regex(/^[a-f0-9]{64}$/)
const reference = z.object({
  account: z.string().min(1),
  seed: z.string().min(1),
  sequence: z.int().nonnegative(),
  revision: z.int().positive(),
  fingerprint: hash,
})
const snapshot = reference
  .extend({ payload: z.string().max(2 * 1024 * 1024) })
  .refine(s => sha256Hex(s.payload) === s.fingerprint)
const binding = z
  .strictObject({
    version: z.literal(2),
    base: snapshot.optional(),
    pending: snapshot.optional(),
    rollback: z.literal(true).optional(),
  })
  .refine(s => s.base || s.pending || s.rollback)

export type Snapshot = z.infer<typeof snapshot>
export type Binding = z.infer<typeof binding>
export type LegacyStorage = Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>
export type Base = {
  reference: z.infer<typeof reference>
  save: Checkpoint
  snapshot?: Snapshot
  linked: boolean
}

const legacyBinding = reference.extend({ progress: hash.optional() }).strict()
const changed = () => Error('本机同步设置已变化，请重新读取')

// Keep an old client from acting on obsolete metadata. A later v1 rollback
// writes its own marker, which must still stop a newer client from uploading.
const retired = JSON.stringify({ rollback: true, version: 2 })

// Failure to read the old account binding is not evidence of a new profile.
export async function readBinding(store: SaveStore, storage?: LegacyStorage) {
  if (!store.readSync) throw Error('无法读取本机同步设置')
  let expected = await store.readSync()
  const key = ['arcadia', 'expedition', 'sync', store.owner.platform, sha256Hex(store.owner.account)].join('.')
  let legacy: string | null = null
  let ancestor: string | null = null
  let state: Binding | undefined
  let old: z.infer<typeof legacyBinding> | undefined
  let invalid = false
  let superseded = false
  try {
    storage ??= globalThis.localStorage
    legacy = storage?.getItem(key) ?? null
  } catch {
    storage = undefined
    invalid = expected === null
  }
  try {
    if (expected !== null) {
      state = binding.parse(JSON.parse(expected))
      superseded = legacy !== null && legacy !== retired
    } else if (legacy !== null) {
      const value = JSON.parse(legacy)
      if (value?.rollback === true) state = { version: 2, rollback: true }
      else {
        old = legacyBinding.parse(value)
        if (store.owner.platform === 'toy') ancestor = storage?.getItem(key + '.ancestor') ?? null
      }
    }
  } catch {
    invalid = true
  }

  function checkLegacy() {
    if (storage && storage.getItem(key) !== legacy) throw changed()
  }
  function retireLegacy() {
    if (!storage || legacy === retired) return
    try {
      checkLegacy()
      storage.setItem(key, retired)
      legacy = retired
      storage.removeItem?.(key + '.ancestor')
    } catch {
      // The full snapshot is already durable in IndexedDB.
    }
  }
  return {
    state,
    old,
    invalid,
    superseded,
    ancestor,
    retireLegacy,
    update(value: Binding) {
      checkLegacy()
      return { expected, next: JSON.stringify(value) }
    },
    async check() {
      if ((await store.readSync!()) !== expected) throw changed()
      checkLegacy()
    },
    async replace(sequence: number, value: Binding) {
      const { next } = this.update(value)
      if (!store.compareAndSetSync || !(await store.compareAndSetSync(sequence, expected, next))) throw changed()
      retireLegacy()
      expected = next
    },
  }
}
export type BindingRead = Awaited<ReturnType<typeof readBinding>>

export function matchesVersion(ref: z.infer<typeof reference>, version: CloudVersion | null) {
  return version?.revision === ref.revision && version.fingerprint === ref.fingerprint
}

export function capture(account: string, local: Checkpoint, version: CloudVersion): Snapshot {
  return { account, seed: local.campaign.profile.seed, sequence: local.sequence, ...version }
}

// Only v1 needs the original serialization. Recover an ancestor from the
// disk record iff its old digest and sequence both match. readLocal has
// independently validated that this exact record migrates to the live save.
function provesLegacyLocal(raw: unknown, digest: string) {
  const { campaign, parked } = raw as Checkpoint
  const original = { ...campaign, profile: { ...campaign.profile, history: [] } }
  return sha256Hex(JSON.stringify([original, parked])) === digest
}

export async function resolveBase(
  content: ExpeditionContent,
  local: Checkpoint,
  raw: unknown,
  stored: BindingRead,
  preview: CloudPreview,
): Promise<Base | null | 'conflict'> {
  const { owner, remote, version, ancestors } = preview
  if (stored.invalid || stored.superseded || preview.losses.length || preview.unreadable) return 'conflict'
  const { state, old, ancestor } = stored
  const pending = state?.pending
  const belongs = (value: z.infer<typeof reference>) =>
    value.account === owner.account && value.seed === local.campaign.profile.seed && value.sequence <= local.sequence
  if (pending && !belongs(pending)) return 'conflict'
  // A timeout can mean the upload committed. A revision by itself is
  // insufficient, especially when two Toy writers used the same parent.
  const acknowledged =
    pending &&
    (matchesVersion(pending, version) ||
      (preview.verifyLineage &&
        version &&
        version.revision > pending.revision &&
        ancestors?.[version.revision - pending.revision - 1] === pending.fingerprint))
  if (state?.rollback && !acknowledged) return 'conflict'
  let snapshot = acknowledged ? pending : state?.base
  const ref = snapshot ?? old
  if (!ref) return null
  if (!belongs(ref) || !remote || !version) return 'conflict'
  const exact = matchesVersion(ref, version)
  if (!snapshot && old) {
    if (exact) {
      if (!old.progress && old.sequence === local.sequence && !sameProgress(local, remote)) return 'conflict'
      snapshot = { ...reference.parse(ref), payload: version.payload }
    } else if (ancestor !== null) {
      if (sha256Hex(ancestor) !== ref.fingerprint) return 'conflict'
      snapshot = { ...reference.parse(ref), payload: ancestor }
    } else if (old.progress && old.sequence === local.sequence && provesLegacyLocal(raw, old.progress)) {
      return { reference: ref, save: local, linked: false }
    }
  }
  if (!snapshot) return 'conflict'
  const loaded = exact ? { save: remote, losses: [] } : await decode(content, owner, snapshot.payload)
  if (loaded.losses.length || loaded.save.campaign.profile.seed !== ref.seed) return 'conflict'
  return { reference: ref, save: loaded.save, snapshot, linked: !pending && !!state?.base }
}
