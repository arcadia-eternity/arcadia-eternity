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
  getCloudStorage(keys: string[]): Promise<Record<string, string>>
  setCloudStorage(items: Record<string, string>): Promise<void>
}
const key = 'arcadia_expedition_v1'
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
  return message ? Error(`Toy 云存储写入失败${code}：${message}`) : error
}

// Toy SDK calls do not accept AbortSignal. Bound each individual call rather than
// racing the entire sequence, so a late profile read cannot start a timed-out write.
async function callHost<T>(sdk: ToyStorage, signal: AbortSignal, run: () => Promise<T>, timeout = 12000): Promise<T> {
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
    !(await callHost(sdk, signal, () => sdk.isSupport('setCloudStorage')))
  )
    throw Error('请在支持云存档的 Toy 客户端中打开')
  const account = await toyAccount(sdk, signal)
  async function check() {
    if ((await toyAccount(sdk, signal)) !== account) throw Error('登录账号已变化')
  }
  async function readOnce() {
    await check()
    const result = await callHost(sdk, signal, () => sdk.getCloudStorage([key]))
    await check()
    return result[key] === undefined ? null : parseCloudRecord(JSON.parse(result[key]))
  }
  const read = () => withQuotaBackoff(readOnce, signal)
  return {
    owner: { platform: 'toy', account },
    check,
    read,
    async write(previous, payload, checkLocal, extend) {
      assertUploadSize(payload)
      // There is no atomic conditional write in Toy. Compare the whole record on
      // every attempt, and read it back separately so a failed check never resends.
      const written = await withQuotaBackoff(async () => {
        checkRecord(previous, await readOnce())
        const ancestors =
          extend && previous ? [sha256Hex(previous.payload), ...(previous.ancestors ?? [])].slice(0, 16) : undefined
        const value = { revision: (previous?.revision ?? 0) + 1, payload, updatedAt: Date.now(), ancestors }
        const items = { [key]: JSON.stringify(value) }
        await checkLocal?.()
        await check()
        try {
          await callHost(sdk, signal, () => sdk.setCloudStorage(items))
        } catch (error) {
          throw hostWriteError(error)
        }
        return value
      }, signal)
      checkRecord(written, await read())
    },
  }
}
