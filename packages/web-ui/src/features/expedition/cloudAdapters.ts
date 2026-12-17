import { sha256Hex } from '@arcadia-eternity/const'
import type { useAuthStore } from '@/stores/auth'
import { parseCloudRecord, type CloudSlot } from './cloud'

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
  async function request(write?: { revision: number; payload: string }) {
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
      response = await send()
    }
    check()
    if (response.status === 409) throw conflict()
    if (response.status === 404) throw Error('当前服务器不支持云存档')
    if (response.status === 413) throw Error('远征存档过大')
    if (!response.ok) throw Error('云存档暂不可用')
    return response.json()
  }
  return {
    owner: { platform: 'lamp', account: sha256Hex(JSON.stringify([serverId, accountId])) },
    check,
    read: async () => parseCloudRecord(await request()),
    async write(previous, payload) {
      const revision = previous?.revision ?? 0
      const response = await request({ revision, payload })
      if (response?.revision !== revision + 1) throw Error('未收到存档确认')
    },
  }
}
export interface ToyStorage {
  isSupport(method: string): Promise<boolean>
  getUserProfile(): Promise<{ toyOpenId?: string }>
  getCloudStorage(keys: string[]): Promise<Record<string, string>>
  setCloudStorage(items: Record<string, string>): Promise<void>
}
const key = 'arcadia_expedition_v1'
export async function toyCloud(sdk: ToyStorage, signal: AbortSignal): Promise<CloudSlot> {
  if (!(await sdk.isSupport('getCloudStorage')) || !(await sdk.isSupport('setCloudStorage')))
    throw Error('请在支持云存档的 Toy 客户端中打开')
  const { toyOpenId } = await sdk.getUserProfile()
  if (!toyOpenId) throw Error('无法确认 Toy 账号')
  const check = () => signal.throwIfAborted()
  async function read() {
    check()
    const result = await sdk.getCloudStorage([key])
    check()
    return result[key] === undefined ? null : parseCloudRecord(JSON.parse(result[key]))
  }
  return {
    owner: { platform: 'toy', account: sha256Hex(toyOpenId) },
    check,
    read,
    async write(previous, payload) {
      // Toy exposes get/set without an atomic revision predicate. Recheck before explicit overwrite.
      const current = await read()
      if (current?.revision !== previous?.revision || current?.payload !== previous?.payload) throw conflict()
      if ((await sdk.getUserProfile()).toyOpenId !== toyOpenId) throw Error('登录账号已变化')
      check()
      const value = { revision: (previous?.revision ?? 0) + 1, payload, updatedAt: Date.now() }
      await sdk.setCloudStorage({ [key]: JSON.stringify(value) })
    },
  }
}
