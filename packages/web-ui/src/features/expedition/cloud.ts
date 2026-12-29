import { sha256Hex } from '@arcadia-eternity/const'
import {
  assertCurrentCheckpointHeader,
  readCheckpoint,
  commitCheckpoint,
  journeyKey,
  type Checkpoint,
  type ExpeditionContent,
  type Owner,
  type SaveStore,
  type SyncUpdate,
} from '@arcadia-eternity/expedition'
import { cloudCheckpoint, receivingProgress, sameProgress } from './progress'

export type CloudRecord = { revision: number; updatedAt: number; payload: string; ancestors?: string[] }
export interface CloudSlot {
  readonly verifyLineage?: boolean
  owner: Owner
  check(): void | Promise<void>
  read(): Promise<CloudRecord | null>
  write(
    previous: CloudRecord | null,
    payload: string,
    checkLocal?: () => Promise<void>,
    extend?: boolean,
  ): Promise<void>
}
export function checkRecord(previous: CloudRecord | null, current: CloudRecord | null) {
  if (
    current?.revision !== previous?.revision ||
    current?.payload !== previous?.payload ||
    current?.updatedAt !== previous?.updatedAt ||
    JSON.stringify(current?.ancestors) !== JSON.stringify(previous?.ancestors)
  )
    throw Error('云端存档已变化，请重新读取')
}
const maxPayload = 2 * 1024 * 1024
export function assertUploadSize(payload: string) {
  if (payload.length > maxPayload) throw Error('远征存档过大')
}
export function parseCloudRecord(value: unknown): CloudRecord | null {
  if (value === null) return null
  if (
    !value ||
    typeof value !== 'object' ||
    !('revision' in value) ||
    typeof value.revision !== 'number' ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 1 ||
    !('updatedAt' in value) ||
    typeof value.updatedAt !== 'number' ||
    !Number.isSafeInteger(value.updatedAt) ||
    !('payload' in value) ||
    typeof value.payload !== 'string' ||
    value.payload.length > maxPayload
  )
    throw Error('无法读取云端存档')
  const ancestors =
    'ancestors' in value &&
    Array.isArray(value.ancestors) &&
    value.ancestors.length <= 16 &&
    value.ancestors.every(v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v))
      ? value.ancestors
      : undefined
  return {
    revision: value.revision,
    updatedAt: value.updatedAt,
    payload: value.payload,
    ...(ancestors && { ancestors }),
  }
}
const maxBytes = 32 * 1024 * 1024
async function encode(cp: Checkpoint) {
  const blob = new Blob([JSON.stringify(cp)])
  if (blob.size > maxBytes) throw Error('远征存档过大')
  const data = new Uint8Array(
    await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer(),
  )
  let binary = ''
  for (let i = 0; i < data.length; i += 8192) binary += String.fromCharCode(...data.subarray(i, i + 8192))
  return cp.owner.platform + '1.' + btoa(binary)
}

function combineHistory(
  local: Checkpoint['campaign']['profile']['history'],
  remote: Checkpoint['campaign']['profile']['history'],
) {
  const records = new Map(local.map(record => [journeyKey(record), record]))
  for (const record of remote) {
    const key = journeyKey(record)
    if (!records.has(key)) records.set(key, record)
  }
  return [...records.values()].sort((a, b) => b.serial - a.serial)
}

async function unpack(owner: Owner, payload: string): Promise<unknown> {
  const prefix = owner.platform + '1.'
  if (!payload.startsWith(prefix)) throw Error('存档平台不匹配')
  const bytes = Uint8Array.from(atob(payload.slice(prefix.length)), c => c.charCodeAt(0))
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  const chunks: BlobPart[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if ((total += value.length) > maxBytes) throw Error('远征存档过大')
      chunks.push(value)
    }
  } finally {
    await reader.cancel()
  }
  return JSON.parse(await new Blob(chunks).text())
}

export async function decode(content: ExpeditionContent, owner: Owner, payload: string) {
  return readCheckpoint(content, owner, await unpack(owner, payload))
}

export type CloudVersion = { revision: number; fingerprint: string; payload: string }

// A preview belongs to one local head and one remote record. Re-read before
// destructive actions, even if the view still holds the same checkpoint.
export async function inspectSlot(content: ExpeditionContent, store: SaveStore, local: Checkpoint, slot: CloudSlot) {
  const { platform, account } = slot.owner
  if (platform !== store.owner.platform) throw Error('存档平台不匹配')
  if (platform === 'toy' && account !== store.owner.account) throw Error('Wrong save owner')
  const { save: source, losses: localLosses } = readCheckpoint(content, store.owner, local)
  const record = await slot.read()
  // Keep the version for explicit CAS repair. A damaged record is never an empty slot.
  const owner = { platform, account }
  let unreadable = false
  let loaded: ReturnType<typeof readCheckpoint> | undefined
  if (record) {
    const raw = await unpack(owner, record.payload).catch(error => {
      if (!record.payload.startsWith(platform + '1.')) throw error
      unreadable = true
    })
    if (!unreadable) {
      try {
        loaded = readCheckpoint(content, owner, raw)
      } catch {
        // A failed migration or foreign save must not offer an overwrite.
        assertCurrentCheckpointHeader(content, owner, raw)
        unreadable = true
      }
    }
  }
  const remote = loaded?.save ?? null
  const version = record && {
    revision: record.revision,
    fingerprint: sha256Hex(record.payload),
    payload: record.payload,
  }
  async function checkAccount() {
    await slot.check()
    if (platform !== slot.owner.platform || account !== slot.owner.account) throw Error('登录账号已变化')
  }
  async function recheck() {
    checkRecord(record, await slot.read())
    await checkAccount()
  }
  async function readLocal() {
    const raw = await store.read()
    const { save, losses } = readCheckpoint(content, store.owner, raw)
    if (losses.length || localLosses.length || save.sequence !== source.sequence || !sameProgress(save, source))
      throw Error('Stale expedition save')
    return raw
  }
  await checkAccount()
  return {
    owner,
    source,
    unreadable,
    verifyLineage: !!slot.verifyLineage,
    readLocal,
    recheck,
    version,
    revision: record?.revision ?? 0,
    losses: loaded?.losses ?? [],
    remote,
    updatedAt: record?.updatedAt,
    ancestors: record?.ancestors,
    async upload(
      extend = false,
      prepare?: (candidate: CloudVersion) => Promise<void>,
      checkBinding?: () => Promise<void>,
    ) {
      const payload = await encode(cloudCheckpoint({ ...source, owner: { platform, account } }))
      assertUploadSize(payload)
      const candidate = { revision: (record?.revision ?? 0) + 1, fingerprint: sha256Hex(payload), payload }
      const checkLocal = async () => {
        await readLocal()
        await checkBinding?.()
      }
      await checkLocal()
      await checkAccount()
      if (prepare) {
        await prepare(candidate)
        await checkAccount()
        await checkLocal()
      }
      await slot.write(record, payload, checkLocal, extend)
      await checkAccount()
      return candidate
    },
    async download(beforeCommit?: () => void, merged?: Checkpoint, sync?: SyncUpdate) {
      if (!remote) throw Error('云端暂无存档')
      await recheck()
      beforeCommit?.()
      const next = merged ?? receivingProgress(source, remote)
      const campaign = {
        ...next.campaign,
        profile: {
          ...next.campaign.profile,
          history: combineHistory(source.campaign.profile.history, remote.campaign.profile.history),
        },
      }
      // After the local CAS succeeds, a network failure cannot roll it back.
      return commitCheckpoint(
        store,
        content,
        source,
        campaign,
        next.parked ?? null,
        merged ? 'merge' : 'download',
        sync,
      )
    },
  }
}

export type CloudPreview = Pick<
  Awaited<ReturnType<typeof inspectSlot>>,
  'owner' | 'remote' | 'version' | 'ancestors' | 'verifyLineage' | 'unreadable' | 'losses'
>
