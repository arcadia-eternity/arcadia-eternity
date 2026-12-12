import { ElMessageBox } from 'element-plus'
import { PROTOCOL_VERSION } from '@arcadia-eternity/protocol'
import { checkBackendSelection } from '@/bootstrap/deployment'
import { useAuthStore } from '@/stores/auth'
import { useBattleClientStore } from '@/stores/battleClient'
import { useMatchmakingStore } from '@/stores/matchmaking'
import { usePrivateRoomStore } from '@/stores/privateRoom'

export async function enterLocalServer(): Promise<boolean> {
  const status = await window.arcadiaDesktop?.getLocalBattleStatus?.()
  if (status?.status !== 'running') throw new Error('本机服务器尚未启动')
  return enterServer(status.url)
}

async function checkServer(origin: string, signal?: AbortSignal) {
  const url = new URL(origin)
  if (
    ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) &&
    Number(url.port) === (await window.arcadiaDesktop?.getLocalServerPort?.())
  )
    throw new Error('这是本机管理地址，请输入对战服务器地址')
  const timeout = AbortSignal.timeout(12000)
  const info = await fetch(`${origin}/api/v1/server-info`, {
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
    .then(response => (response.ok ? response.json() : null))
    .catch(() => null)
  signal?.throwIfAborted()
  if (!info?.serverId) throw new Error('无法访问目标服务器，请检查地址和服务器是否允许此客户端连接')
  if (info.protocolVersion !== PROTOCOL_VERSION) throw new Error('目标服务器与当前客户端的对战协议版本不兼容')
}

export async function enterServer(address: string, signal?: AbortSignal): Promise<boolean> {
  const client = useBattleClientStore()
  const rooms = usePrivateRoomStore()
  const origin = serverOrigin(address)
  checkBackendSelection(origin)
  if (origin === client.serverUrl) {
    if (!client.isConnected) await client.connect()
    return true
  }
  const previous = client.serverUrl
  await checkServer(origin, signal)
  const consequences = []
  if (rooms.currentRoom)
    consequences.push(rooms.currentRoom.status === 'started' ? '将离开房间并中断当前对局。' : '将离开当前房间。')
  else if (useMatchmakingStore().waiting) consequences.push('将取消当前匹配。')
  if (useAuthStore().isAccount) consequences.push('当前账号不会随你切换，返回此服时可能需要重新登录。')
  if (consequences.length) {
    try {
      await ElMessageBox.confirm(`切换到 ${origin}？${consequences.join('')}`, '切换服务器', {
        confirmButtonText: '确认切换',
        cancelButtonText: '留在当前服务器',
        type: 'warning',
      })
    } catch {
      return false
    }
  }
  signal?.throwIfAborted()
  if (client.serverUrl !== previous || rooms.isSwitchingServer) return false
  await rooms.switchServer(origin)
  return true
}

export function serverOrigin(value: string): string {
  if (!URL.canParse(value.trim())) throw new Error('请输入完整的 HTTP 或 HTTPS 主机地址')
  const url = new URL(value.trim())
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new Error('请输入完整的 HTTP 或 HTTPS 主机地址')
  return url.origin
}
