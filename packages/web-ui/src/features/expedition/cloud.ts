import { sha256Hex } from '@arcadia-eternity/const'
import {
  restore,
  readCheckpoint,
  commitCheckpoint,
  checkpointForWrite,
  journeyKey,
  type Checkpoint,
  type ExpeditionContent,
  type Owner,
  type SaveStore,
} from '@arcadia-eternity/expedition'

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

export function cloudCheckpoint(cp: Checkpoint): Checkpoint {
  return checkpointForWrite({
    ...cp,
    sequence: 0,
    campaign: {
      ...cp.campaign,
      profile: { ...cp.campaign.profile, history: [] },
    },
  })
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

export async function decode(content: ExpeditionContent, owner: Owner, payload: string) {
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
  return readCheckpoint(content, owner, JSON.parse(await new Blob(chunks).text()))
}

// Only the active platform can rebind its own verified checkpoint to the current device.
// Local sequence numbers are device-specific. Never use a cloud revision for a local CAS.
export async function inspectSlot(content: ExpeditionContent, store: SaveStore, local: Checkpoint, slot: CloudSlot) {
  if (slot.owner.platform !== store.owner.platform) throw Error('存档平台不匹配')
  const source = restore(content, store.owner, local)
  if (store.owner.platform === 'toy' && slot.owner.account !== store.owner.account) throw Error('Wrong save owner')
  const record = await slot.read()
  const loaded = record && (await decode(content, slot.owner, record.payload))
  const remote = loaded?.save ?? null
  await slot.check()
  return {
    revision: record?.revision ?? 0,
    fingerprint: record ? sha256Hex(record.payload) : '',
    losses: loaded?.losses ?? [],
    remote,
    updatedAt: record?.updatedAt,
    payload: record?.payload,
    ancestors: record?.ancestors,
    async upload(extend = false, checkBinding?: () => void) {
      const payload = await encode(cloudCheckpoint({ ...source, owner: slot.owner }))
      const checkLocal = async () => {
        const latest = readCheckpoint(content, store.owner, await store.read()).save
        if (latest.sequence !== source.sequence) throw Error('Stale expedition save')
        checkBinding?.()
      }
      await checkLocal()
      await slot.write(record, payload, checkLocal, extend)
      return { revision: (record?.revision ?? 0) + 1, fingerprint: sha256Hex(payload), payload }
    },
    async download(beforeCommit?: () => void, merged?: Checkpoint) {
      if (!remote) throw Error('云端暂无存档')
      checkRecord(record, await slot.read())
      await slot.check()
      beforeCommit?.()
      // After the local CAS succeeds, a network failure cannot roll it back.
      // The mounted view owns this exact account and ignores aborted sessions.
      if (merged) {
        const campaign = {
          ...merged.campaign,
          profile: {
            ...merged.campaign.profile,
            history: combineHistory(source.campaign.profile.history, merged.campaign.profile.history),
          },
        }
        return commitCheckpoint(store, content, source, campaign, merged.parked ?? null, 'merge')
      }
      const campaign = {
        ...remote.campaign,
        profile: {
          ...remote.campaign.profile,
          history: combineHistory(source.campaign.profile.history, remote.campaign.profile.history),
        },
      }
      return commitCheckpoint(store, content, source, campaign, remote.parked ?? null, 'download')
    },
  }
}
