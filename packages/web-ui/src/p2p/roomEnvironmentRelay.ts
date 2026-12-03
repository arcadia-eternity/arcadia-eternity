import {
  ROOM_ENVIRONMENT_RELAY_MAX_BYTES as limit,
  ROOM_ENVIRONMENT_RELAY_CHUNK_BYTES as chunkSize,
  type RoomEnvironmentRelayFrame as Frame,
} from '@arcadia-eternity/protocol'

type Send = (frame: Frame) => Promise<void>
const tooLarge = () => new Error(`环境超过 ${limit / 1024 ** 2} MiB 中转上限。请由房主导出环境文件，再手动导入。`)

export async function sendRoomEnvironment(encode: () => string, send: Send, signal: AbortSignal) {
  async function sendFrame(frame: Frame) {
    signal.throwIfAborted()
    try {
      await send(frame)
    } catch (error) {
      // The server rejects RATE_LIMITED before forwarding the frame or advancing its offset.
      // Only that explicit acknowledgement is safe to replay after the one-second socket window.
      if (!(error instanceof Error) || error.message !== 'RATE_LIMITED') throw error
      await new Promise(resolve => setTimeout(resolve, 1001))
      signal.throwIfAborted()
      await send(frame)
    }
  }
  const bytes = new TextEncoder().encode(encode())
  if (bytes.length > limit) return sendFrame({ kind: 'too-large' })
  await sendFrame({ kind: 'size', bytes: bytes.length })
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    await sendFrame({ kind: 'chunk', offset, bytes: bytes.subarray(offset, offset + chunkSize) })
  }
}

/** Allocate only after an admitted byte count. Socket.IO delivers binary frames as ArrayBuffers in the browser. */
export class RoomRelayReceiver {
  private data?: Uint8Array
  private offset = 0
  private timer?: ReturnType<typeof setTimeout>
  private resolve!: (text: string) => void
  private reject!: (error: unknown) => void
  readonly result = new Promise<string>((resolve, reject) => {
    this.resolve = resolve
    this.reject = reject
  })
  constructor(private readonly progress?: (received: number, total: number) => void) {
    this.resetTimer()
  }
  private resetTimer() {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.cancel(new Error('中转超时，请重试或手动导入环境文件。')), 30_000)
  }
  cancel(error: unknown) {
    clearTimeout(this.timer)
    this.data = undefined
    this.reject(error)
  }
  receive(frame: Frame) {
    try {
      if (frame.kind === 'too-large') throw tooLarge()
      if (frame.kind === 'cancel' || frame.kind === 'unavailable')
        throw new Error('房主未能提供环境，请重试或手动导入文件。')
      this.resetTimer()
      if (
        frame.kind === 'size' &&
        !this.data &&
        Number.isSafeInteger(frame.bytes) &&
        frame.bytes > 0 &&
        frame.bytes <= limit
      ) {
        this.data = new Uint8Array(frame.bytes)
        return
      }
      if (
        !this.data ||
        frame.kind !== 'chunk' ||
        frame.offset !== this.offset ||
        !(
          frame.bytes instanceof ArrayBuffer ||
          (ArrayBuffer.isView(frame.bytes) && frame.bytes.BYTES_PER_ELEMENT === 1)
        ) ||
        frame.bytes.byteLength !== Math.min(chunkSize, this.data.length - this.offset)
      )
        throw new Error('中转环境分块无效')
      this.data.set(new Uint8Array(frame.bytes), this.offset)
      this.offset += frame.bytes.byteLength
      this.progress?.(this.offset, this.data.length)
      if (this.offset === this.data.length) {
        this.resolve(new TextDecoder('utf-8', { fatal: true }).decode(this.data))
        clearTimeout(this.timer)
        this.data = undefined
      }
    } catch (error) {
      this.cancel(error)
    }
  }
}
