import { PROTOCOL_VERSION } from '@arcadia-eternity/protocol'

export class ClientUpdateRequiredError extends Error {}

export function assertServerProtocol(version: unknown, message = '服务器协议版本不兼容') {
  if (version === PROTOCOL_VERSION) return
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1) throw new Error(message)
  if (version > PROTOCOL_VERSION) throw new ClientUpdateRequiredError(`${message}，请更新客户端`)
  throw new Error(`${message}，请等待服务器更新`)
}
