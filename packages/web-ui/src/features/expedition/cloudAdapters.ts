import type { InjectionKey } from 'vue'
import { sha256Hex } from '@arcadia-eternity/const'
import type { useAuthStore } from '@/stores/auth'
import { assertUploadSize, checkRecord, parseCloudRecord, type CloudSlot } from './cloud'

const conflict = () => Error('云端存档已变化，请重新读取')
export function lampCloud(auth: ReturnType<typeof useAuthStore>, signal: AbortSignal): CloudSlot {
  const { serverUrl, serverGeneration, session } = auth
  if (session?.principal.kind !== 'account') throw Error('请先登录账号')
  const { accountId } = session.principal
  const serverId = session.serverId
  function check() {
    signal.throwIfAborted()
    if (
      auth.serverGeneration !== serverGeneration ||
      auth.serverUrl !== serverUrl ||
      auth.session?.serverId !== serverId ||
      auth.session.principal.kind !== 'account' ||
      auth.session.principal.accountId !== accountId
    )
      throw Error('登录账号已变化')
  }
  async function request(write?: { revision: number; payload: string }, checkLocal?: () => Promise<void>) {
    check()
    const send = async () => {
      check()
      const token = auth.getAccessToken(serverGeneration)
      if (!token) throw Error('请重新登录')
      return fetch(serverUrl + '/api/v1/account/expedition', {
        method: write ? 'PUT' : 'GET',
        signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        headers: { Authorization: 'Bearer ' + token, ...(write && { 'Content-Type': 'application/json' }) },
        body: write && JSON.stringify(write),
      })
    }
    const rejected = auth.getAccessToken(serverGeneration)
    let response = await send()
    if (response.status === 401 && rejected) {
      check()
      await auth.restoreAccountProof(serverUrl, rejected)
      await checkLocal?.()
      response = await send()
    }
    check()
    if (response.status === 409) throw conflict()
    if (response.status === 404) throw Error('当前服务器不支持云存档')
    if (response.status === 413) throw Error('远征存档过大')
    if (!response.ok) throw Error('云存档暂不可用')
    const value = await response.json()
    check()
    return value
  }
  return {
    owner: { platform: 'lamp', account: sha256Hex(JSON.stringify([serverId, accountId])) },
    check,
    read: async () => parseCloudRecord(await request()),
    async write(previous, payload, checkLocal) {
      assertUploadSize(payload)
      const revision = previous?.revision ?? 0
      const response = await request({ revision, payload }, checkLocal)
      if (response?.revision !== revision + 1) throw Error('未收到存档确认')
    },
  }
}
export interface ToyStorage {
  isSupport(method: string): Promise<boolean>
  getUserProfile(): Promise<{ toyOpenId?: string; nickname?: string }>
  getCloudStorage(keys?: string[]): Promise<Record<string, string>>
  setCloudStorage(items: Record<string, string>): Promise<void>
  removeCloudStorage(keys: string[]): Promise<void>
}
const key = 'arcadia_expedition_v1'
const chunkPrefix = 'ARCADIAEXPEDITION_V2_'
const cloudFormat = 'arcadia-expedition-cloud'
const chunkBytes = 900
const maxValueBytes = 1024
const maxStorageKeys = 128
const orphanGraceMs = 60 * 60 * 1000
// Each writer announces its own generation in the same batch as its chunks.
// A shared lock key would itself be vulnerable to last-writer-wins. Scope the
// announcement to the exact parent so a lost cleanup never blocks its child.
const writePrefix = 'ARCADIAEXPEDITION_WRITE_'
const writeKey = /^ARCADIAEXPEDITION_WRITE_([0-9A-Z]{17})$/
const generationFromKey = new RegExp(`^${chunkPrefix}([0-9A-Z]{17})_\\d+$`)
const publishWindowMs = 60_000
const hostTimeoutMs = 12_000
const observations = new WeakMap<ToyStorage, { account: string; seen: Map<string, number> }>()

function generationTime(generation: string) {
  return Number.parseInt(generation.slice(0, 9), 36)
}

// Measure the wait locally. Device clocks may differ by hours. A new preview
// reuses observations from this SDK/account, bounded to the latest full snapshot.
function checkWriters(sdk: ToyStorage, account: string, storage: Record<string, string>, parent: string, own?: string) {
  const previous = observations.get(sdk)
  const seen = new Map<string, number>()
  const expired = new Set<string>()
  const now = performance.now()
  let busy = false
  for (const [name, value] of Object.entries(storage)) {
    const writer = writeKey.test(name)
    if (!writer && !generationFromKey.test(name)) continue
    // Chunk keys are immutable. Only retain their names, never player data.
    const id = writer ? name + ':' + value : name
    const start = (previous?.account === account ? previous.seen.get(id) : undefined) ?? now
    seen.set(id, start)
    if (now - start >= (writer ? publishWindowMs : orphanGraceMs)) expired.add(name)
    else if (writer && name !== own && value === parent) busy = true
  }
  observations.set(sdk, { account, seen })
  if (busy) throw Error('另一台设备正在同步，请稍后重新读取云存档')
  return expired
}

type CloudManifest = {
  format: typeof cloudFormat
  version: 2
  generation: string
  chunks: number
  bytes: number
  digest: string
}

function parseManifest(value: unknown): CloudManifest {
  if (
    !value ||
    typeof value !== 'object' ||
    !('format' in value) ||
    value.format !== cloudFormat ||
    !('version' in value) ||
    value.version !== 2 ||
    !('generation' in value) ||
    typeof value.generation !== 'string' ||
    !/^[0-9A-Z]{17}$/.test(value.generation) ||
    !('chunks' in value) ||
    typeof value.chunks !== 'number' ||
    !Number.isSafeInteger(value.chunks) ||
    value.chunks < 1 ||
    value.chunks > maxStorageKeys ||
    !('bytes' in value) ||
    typeof value.bytes !== 'number' ||
    !Number.isSafeInteger(value.bytes) ||
    value.bytes < 1 ||
    value.bytes > 2 * 1024 * 1024 + 2048 ||
    !('digest' in value) ||
    typeof value.digest !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value.digest)
  )
    throw Error('无法读取云端存档索引')
  return value as CloudManifest
}

function generationId() {
  const random = new Uint8Array(4)
  crypto.getRandomValues(random)
  const suffix = Array.from(random, value => value.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
  return Date.now().toString(36).toUpperCase().padStart(9, '0') + suffix
}

function chunkKey(generation: string, index: number) {
  const value = `${chunkPrefix}${generation}_${index}`
  if (value.length > 128 || !/^[A-Z0-9_-]+$/.test(value)) throw Error('云存档分片 key 无效')
  return value
}

function splitCloudRecord(value: string) {
  const encoder = new TextEncoder()
  const chunks: string[] = []
  let current = ''
  let bytes = 0
  for (const character of value) {
    const size = encoder.encode(character).length
    if (bytes + size > chunkBytes && current) {
      chunks.push(current)
      current = ''
      bytes = 0
    }
    current += character
    bytes += size
  }
  if (current) chunks.push(current)
  return chunks
}

// Retry only explicit quota rejections. Preserve host error details for other failures.
async function withQuotaBackoff<T>(operation: () => Promise<T>, signal: AbortSignal, attempt = 0): Promise<T> {
  signal.throwIfAborted()
  try {
    return await operation()
  } catch (error) {
    if (!error || typeof error !== 'object' || !('code' in error) || Number(error.code) !== 307044) throw error
    if (attempt >= 2) throw Error('同步请求过于频繁，请稍后再试')
    await new Promise<void>((resolve, reject) => {
      signal.throwIfAborted()
      const timer = setTimeout(
        () => {
          signal.removeEventListener('abort', cancel)
          resolve()
        },
        1000 * 2 ** attempt,
      )
      function cancel() {
        clearTimeout(timer)
        reject(signal.reason)
      }
      signal.addEventListener('abort', cancel, { once: true })
    })
    return withQuotaBackoff(operation, signal, attempt + 1)
  }
}

function hostWriteError(error: unknown) {
  if (!error || typeof error !== 'object') return error
  const detail = error as { message?: unknown; msg?: unknown; code?: unknown }
  const message = typeof detail.message === 'string' ? detail.message : typeof detail.msg === 'string' ? detail.msg : ''
  const code = detail.code === undefined ? '' : ` (${String(detail.code)})`
  if (!message) return error
  return Object.assign(
    Error(`Toy 云存储写入失败${code}：${message}`),
    detail.code === undefined ? {} : { code: detail.code },
  )
}

// Toy SDK calls do not accept AbortSignal. Bound each individual call rather than
// racing the entire sequence, so a late profile read cannot start a timed-out write.
async function callHost<T>(
  sdk: ToyStorage,
  signal: AbortSignal,
  run: () => Promise<T>,
  timeout = hostTimeoutMs,
): Promise<T> {
  const verify = () => {
    signal.throwIfAborted()
    if (typeof window !== 'undefined' && toySDK() !== sdk) throw Error('登录账号已变化')
  }
  verify()
  const value = await new Promise<T>((resolve, reject) => {
    const expire = setTimeout(() => finish(() => reject(Error('Toy 请求超时，请重新读取'))), timeout)
    const cancel = () => finish(() => reject(signal.reason))
    function finish(done: () => void) {
      clearTimeout(expire)
      signal.removeEventListener('abort', cancel)
      done()
    }
    signal.addEventListener('abort', cancel, { once: true })
    try {
      run().then(
        value => finish(() => resolve(value)),
        error => finish(() => reject(error)),
      )
    } catch (error) {
      finish(() => reject(error))
    }
  })
  verify()
  return value
}
export const recheckToyAccount: InjectionKey<() => Promise<void>> = Symbol('toyAccount')
export function toySDK() {
  return (window as Window & { toy?: ToyStorage }).toy
}
export async function toyAccount(sdk: ToyStorage, signal: AbortSignal, timeout?: number) {
  return (await toyProfile(sdk, signal, timeout)).account
}
export async function toyProfile(sdk: ToyStorage, signal: AbortSignal, timeout?: number) {
  const { toyOpenId, nickname } = await callHost(sdk, signal, () => sdk.getUserProfile(), timeout)
  signal.throwIfAborted()
  if (typeof toyOpenId !== 'string' || !toyOpenId.trim()) throw Error('无法确认 Toy 账号')
  return { account: sha256Hex(toyOpenId), name: typeof nickname === 'string' ? nickname.trim() : '' }
}
export async function toyCloud(sdk: ToyStorage, signal: AbortSignal): Promise<CloudSlot> {
  if (
    !(await callHost(sdk, signal, () => sdk.isSupport('getCloudStorage'))) ||
    !(await callHost(sdk, signal, () => sdk.isSupport('setCloudStorage'))) ||
    !(await callHost(sdk, signal, () => sdk.isSupport('removeCloudStorage')))
  )
    throw Error('请在支持云存档的 Toy 客户端中打开')
  const account = await toyAccount(sdk, signal)
  async function check() {
    if ((await toyAccount(sdk, signal)) !== account) throw Error('登录账号已变化')
  }
  async function readOnce(all = false) {
    await check()
    const storage = await callHost(sdk, signal, () => (all ? sdk.getCloudStorage() : sdk.getCloudStorage([key])))
    await check()
    const raw = storage[key]
    if (raw === undefined) return { record: null, manifest: undefined, storage, raw }
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || !('format' in parsed) || parsed.format !== cloudFormat)
      return { record: parseCloudRecord(parsed), manifest: undefined, storage, raw }

    const currentManifest = parseManifest(parsed)
    if (new TextEncoder().encode(raw).length > maxValueBytes) throw Error('云存档索引过大')
    const keys = Array.from({ length: currentManifest.chunks }, (_, index) =>
      chunkKey(currentManifest.generation, index),
    )
    const chunks = all ? storage : await callHost(sdk, signal, () => sdk.getCloudStorage(keys))
    await check()
    const parts = keys.map(name => chunks[name])
    if (parts.some(part => typeof part !== 'string' || new TextEncoder().encode(part).length > maxValueBytes))
      throw Error('云端存档分片不完整')
    const serialized = (parts as string[]).join('')
    if (
      new TextEncoder().encode(serialized).length !== currentManifest.bytes ||
      sha256Hex(serialized) !== currentManifest.digest
    )
      throw Error('云端存档校验失败')
    const record = parseCloudRecord(JSON.parse(serialized))
    if (!record) throw Error('云端存档内容无效')
    return { record, manifest: currentManifest, storage, raw }
  }
  const read = async () => (await withQuotaBackoff(() => readOnce(), signal)).record
  async function removeKeys(keys: string[]) {
    if (!keys.length) return
    await check()
    await callHost(sdk, signal, () => sdk.removeCloudStorage(keys))
  }
  return {
    owner: { platform: 'toy', account },
    verifyLineage: true,
    check,
    read,
    async write(previous, payload, checkLocal, extend) {
      assertUploadSize(payload)
      // There is no atomic conditional write in Toy. Compare the whole record on
      // every attempt, and read it back separately so a failed check never resends.
      const { committed, priorManifest, claim } = await withQuotaBackoff(async () => {
        const current = await readOnce(true)
        checkRecord(previous, current.record)
        const parent = sha256Hex(current.raw ?? '')
        const expired = checkWriters(sdk, account, current.storage, parent)
        const ancestors =
          extend && previous ? [sha256Hex(previous.payload), ...(previous.ancestors ?? [])].slice(0, 16) : undefined
        const value = { revision: (previous?.revision ?? 0) + 1, payload, updatedAt: Date.now(), ancestors }
        const serialized = JSON.stringify(value)
        const chunks = splitCloudRecord(serialized)
        const generation = generationId()
        const keys = chunks.map((_, index) => chunkKey(generation, index))
        const claim = writePrefix + generation
        const staged = [...keys, claim]
        const nextManifest: CloudManifest = {
          format: cloudFormat,
          version: 2,
          generation,
          chunks: chunks.length,
          bytes: new TextEncoder().encode(serialized).length,
          digest: sha256Hex(serialized),
        }
        const manifestValue = JSON.stringify(nextManifest)
        if (new TextEncoder().encode(manifestValue).length > maxValueBytes) throw Error('云存档索引过大')

        const now = Date.now()
        const staleKeys = Object.keys(current.storage).filter(name => {
          const writer = writeKey.exec(name)?.[1]
          if (writer) return writer === current.manifest?.generation || expired.has(name)
          const match = generationFromKey.exec(name)
          if (!match || match[1] === current.manifest?.generation) return false
          const pending = writePrefix + match[1]
          if (Object.hasOwn(current.storage, pending) && !expired.has(pending)) return false
          return expired.has(name) || now - generationTime(match[1]) > orphanGraceMs
        })
        if (staleKeys.length) {
          checkRecord(previous, (await readOnce()).record)
          try {
            await removeKeys(staleKeys)
          } catch (error) {
            throw hostWriteError(error)
          }
          for (const staleKey of staleKeys) delete current.storage[staleKey]
        }
        const activeChunkKeys = current.manifest?.chunks ?? 0
        // Both peaks include one manifest and one in-flight writer, even on first upload.
        const retained = Object.keys(current.storage).length - activeChunkKeys - Number(current.raw !== undefined)
        const stageKeyCount = retained + 2 + activeChunkKeys + chunks.length
        const nextStageKeyCount = retained + 2 + chunks.length * 2
        const requiredKeyCount = Math.max(stageKeyCount, nextStageKeyCount)
        if (requiredKeyCount > maxStorageKeys) {
          throw Error(
            `云存档空间不足，当前云档未更改（现有 ${Object.keys(current.storage).length} 项，旧档 ${activeChunkKeys} 个分片，新档 ${chunks.length} 个分片，替换峰值 ${stageKeyCount} 项，后续更新预留 ${nextStageKeyCount} 项，上限 ${maxStorageKeys} 项）`,
          )
        }
        await checkLocal?.()
        await check()
        const announced = performance.now()
        try {
          const chunkItems = Object.fromEntries(chunks.map((chunk, index) => [keys[index], chunk]))
          await callHost(sdk, signal, () => sdk.setCloudStorage({ ...chunkItems, [claim]: parent }))
          const stored = await callHost(sdk, signal, () => sdk.getCloudStorage(keys))
          const parts = keys.map(name => stored[name])
          const reconstructed = parts.every(part => typeof part === 'string') ? (parts as string[]).join('') : ''
          if (
            new TextEncoder().encode(reconstructed).length !== nextManifest.bytes ||
            sha256Hex(reconstructed) !== nextManifest.digest
          )
            throw Error('Toy 云存档分片写入校验失败')
        } catch (error) {
          await removeKeys(staged).catch(() => undefined)
          throw hostWriteError(error)
        }
        try {
          await checkLocal?.()
          await check()
          const latestIndex = await callHost(sdk, signal, () => sdk.getCloudStorage())
          await check()
          if (latestIndex[key] !== current.raw) throw conflict()
          // Leave time for the final host call before a peer can expire the announcement.
          if (latestIndex[claim] !== parent || performance.now() - announced >= publishWindowMs - hostTimeoutMs)
            throw Error('本次上传已失效，请重新读取云存档')
          checkWriters(sdk, account, latestIndex, parent, claim)
        } catch (error) {
          await removeKeys(staged).catch(() => undefined)
          throw error
        }
        try {
          await callHost(sdk, signal, () => sdk.setCloudStorage({ [key]: manifestValue }))
        } catch (error) {
          const latest = await readOnce().catch(() => undefined)
          if (latest?.manifest?.generation !== generation) {
            if (
              latest &&
              (latest.record?.revision !== previous?.revision ||
                latest.manifest?.generation !== current.manifest?.generation)
            )
              throw conflict()
            // Only a definite quota rejection permits a retry. Leave uncertain
            // generations intact in case a delayed host call still commits.
            if (error && typeof error === 'object' && 'code' in error && Number(error.code) === 307044) {
              await removeKeys(staged)
            }
            throw hostWriteError(error)
          }
        }
        return { committed: value, priorManifest: current.manifest, claim }
      }, signal)
      const verified = await readOnce()
      checkRecord(committed, verified.record)
      const obsolete = [claim]
      if (priorManifest && priorManifest.generation !== verified.manifest?.generation) {
        for (let i = 0; i < priorManifest.chunks; i++) obsolete.push(chunkKey(priorManifest.generation, i))
      }
      await removeKeys(obsolete).catch(() => undefined)
    },
  }
}
