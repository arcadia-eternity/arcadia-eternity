import type { PersonalEnvironmentReference, RoomEnvironmentShare } from '@arcadia-eternity/protocol'
import type { PersonalEnvironmentBundle } from '@/services/personalEnvironment'
import type { ManagedEnvironmentDocument } from '@/types/management'
import type { WorkshopProject } from '@arcadia-eternity/pack-loader/workshop'
import type { WorkshopRequest } from '@/types/workshop'

import type { PackageEnvironmentTarget } from '../content/packageTarget'

export interface BrowserInstallRequest {
  input: Extract<WorkshopRequest, { action: 'install' }>
  destination?: PackageEnvironmentTarget
  project: WorkshopProject
}

export interface BrowserEditRequest {
  document: ManagedEnvironmentDocument
  expectedRevision: string | null
  copyFrom?: { id: string; revision: string }
}

export interface RoomWorkshopRequest {
  workshopLock?: string
  workshop: NonNullable<RoomEnvironmentShare['workshop']>
  reference: PersonalEnvironmentReference
}
type InstallerRequest = BrowserInstallRequest | BrowserEditRequest | RoomWorkshopRequest
type RoomResult = { bundle: PersonalEnvironmentBundle }
type Result = { browserEnvironmentId: string }
type Reply = Result | RoomResult | { error: string }

const channelName = (token: string) => 'arcadia.workshop.install.' + token

function receive<T>(channel: BroadcastChannel, timeout?: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = timeout && window.setTimeout(() => reject(new Error('安装窗口连接超时，请重新安装。')), timeout)
    channel.onmessage = (event: MessageEvent<T>) => {
      window.clearTimeout(timer)
      resolve(event.data)
    }
  })
}

export function openInstaller(request: RoomWorkshopRequest): Promise<RoomResult>
export function openInstaller(request: BrowserInstallRequest | BrowserEditRequest): Promise<Result>
export async function openInstaller(request: InstallerRequest): Promise<Result | RoomResult> {
  if (!window.isSecureContext) throw new Error('网页工坊安装需要 HTTPS 或 localhost。')
  const token = crypto.randomUUID()
  const url = new URL(import.meta.env.BASE_URL + 'workshop-install.html', document.baseURI)
  url.hash = token
  const channel = new BroadcastChannel(channelName(token))
  try {
    if (!window.open(url, '_blank', 'popup,width=480,height=320')) {
      throw new Error('请允许此站点打开弹出窗口，然后重新安装。')
    }
    await receive<'ready'>(channel, 30_000)
    // COOP severs the popup handle. Closing the window releases its exclusive lock.
    const closed = navigator.locks.request(channel.name, () => {
      throw new Error('安装窗口已关闭，可重新安装。')
    })
    const reply = receive<Reply>(channel)
    channel.postMessage(request)
    const result = await Promise.race([reply, closed])
    channel.postMessage('received')
    if ('error' in result) throw new Error(result.error)
    return result
  } finally {
    channel.close()
  }
}

export async function runInstallWindow(install: (request: InstallerRequest) => Promise<Result | RoomResult>) {
  const token = location.hash.slice(1)
  if (!token || window.top !== window) throw new Error('请从创意工坊打开安装窗口。')
  const channel = new BroadcastChannel(channelName(token))
  try {
    await navigator.locks.request(channel.name, async () => {
      channel.postMessage('ready')
      const request = await receive<InstallerRequest>(channel, 30_000)
      let result: Reply
      try {
        result = await install(request)
      } catch (cause) {
        result = { error: cause instanceof Error ? cause.message : '工坊安装失败' }
      }
      channel.postMessage(result)
      // Keep the lock until the workshop receives the result, or until its tab has gone away.
      await receive<'received'>(channel, 10_000)
      if ('error' in result) throw new Error(result.error)
    })
  } finally {
    channel.close()
  }
}
