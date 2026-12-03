import type { RoomEnvironmentSignalEvent } from '@arcadia-eternity/protocol'
import { PERSONAL_ENVIRONMENT_MAX_BYTES } from '../services/personalEnvironment'

type Description = RoomEnvironmentSignalEvent['description']
const chunkSize = 16 * 1024
const unavailable = () => new Error('无法连接房主，请重试或使用环境链接、文件。')

async function inflate(buffer: Uint8Array<ArrayBuffer>, size: number, signal: AbortSignal) {
  const output = new Uint8Array(size)
  let offset = 0
  await new Blob([buffer])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'))
    .pipeTo(
      new WritableStream({
        write(chunk) {
          if (offset + chunk.length > size) throw new Error('环境解压大小不符')
          output.set(chunk, offset)
          offset += chunk.length
        },
      }),
      { signal },
    )
  if (offset !== size) throw new Error('环境传输不完整')
  return output
}

/** A transfer owns its ICE session. Battle relay and battle readiness are independent. */
export class RoomEnvironmentTransfer {
  private readonly pc: RTCPeerConnection
  private channel?: RTCDataChannel
  private readonly controller = new AbortController()
  private timer?: ReturnType<typeof setTimeout>
  private resolve!: (text: string) => void
  private reject!: (error: unknown) => void
  readonly result = new Promise<string>((resolve, reject) => {
    this.resolve = resolve
    this.reject = reject
  })

  constructor() {
    const urls = (import.meta.env.VITE_ROOM_STUN_URLS ?? 'stun:stun.cloudflare.com:3478')
      .split(',')
      .map((url: string) => url.trim())
      .filter(Boolean)
    this.pc = new RTCPeerConnection({ iceServers: urls.length ? [{ urls }] : [] })
    this.pc.onconnectionstatechange = () => {
      if (this.pc.connectionState === 'failed') this.close(unavailable())
    }
    this.armTimeout()
  }

  private armTimeout() {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.close(unavailable()), 30_000)
  }

  close(error?: unknown) {
    if (this.controller.signal.aborted) return
    this.controller.abort()
    clearTimeout(this.timer)
    if (error) this.reject(error)
    this.channel?.close()
    this.pc.close()
  }

  private attach(channel: RTCDataChannel) {
    this.channel = channel
    channel.binaryType = 'arraybuffer'
    channel.onerror = channel.onclose = () => this.close(unavailable())
  }

  private async localDescription(): Promise<Description> {
    // Send SDP and candidates together so no late candidate can enter a later transfer.
    const { signal } = this.controller
    const pc = this.pc
    await pc.setLocalDescription()
    if (pc.iceGatheringState !== 'complete')
      await new Promise<void>(resolve => {
        const finish = () => {
          clearTimeout(timeout)
          pc.removeEventListener('icegatheringstatechange', changed)
          signal.removeEventListener('abort', finish)
          resolve()
        }
        const changed = () => {
          if (pc.iceGatheringState === 'complete') finish()
        }
        const timeout = setTimeout(finish, 4000)
        pc.addEventListener('icegatheringstatechange', changed)
        signal.addEventListener('abort', finish, { once: true })
        if (signal.aborted) finish()
      })
    signal.throwIfAborted()
    const description = pc.localDescription!
    return { type: description.type as Description['type'], sdp: description.sdp }
  }

  async offer(progress?: (received: number, total: number) => void): Promise<Description> {
    const label = typeof DecompressionStream === 'undefined' ? 'room-environment' : 'room-environment.gzip'
    const channel = this.pc.createDataChannel(label, { ordered: true })
    this.attach(channel)
    let buffer: Uint8Array<ArrayBuffer> | undefined
    let rawSize = 0
    let offset = 0
    channel.onmessage = async ({ data }) => {
      try {
        this.armTimeout()
        if (!buffer) {
          const header = typeof data === 'string' && /^([1-9]\d{0,8}) (0|[1-9]\d{0,8})$/.exec(data)
          if (
            !header ||
            Number(header[1]) > PERSONAL_ENVIRONMENT_MAX_BYTES ||
            Number(header[2]) > PERSONAL_ENVIRONMENT_MAX_BYTES
          )
            throw new Error('房主提供的环境大小无效')
          rawSize = Number(header[2])
          buffer = new Uint8Array(Number(header[1]))
        } else {
          if (
            offset === buffer.length ||
            !(data instanceof ArrayBuffer) ||
            data.byteLength !== Math.min(chunkSize, buffer.length - offset)
          )
            throw new Error('房间环境分块无效')
          buffer.set(new Uint8Array(data), offset)
          offset += data.byteLength
          progress?.(offset, buffer.length)
          if (offset === buffer.length) {
            const bytes = rawSize ? await inflate(buffer, rawSize, this.controller.signal) : buffer
            const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
            channel.send('received')
            this.resolve(text)
          } else channel.send(String(offset))
        }
      } catch (error) {
        this.close(error)
      }
    }
    return this.localDescription()
  }

  async receiveAnswer(description: Description) {
    await this.pc.setRemoteDescription(description)
  }

  async answer(description: Description, encode: () => string): Promise<Description> {
    this.pc.ondatachannel = ({ channel }) => {
      if (this.channel || !['room-environment', 'room-environment.gzip'].includes(channel.label)) {
        channel.close()
        return
      }
      this.attach(channel)
      let sent = 0
      let acknowledged = 0
      channel.onmessage = ({ data }) => {
        const offset = typeof data === 'string' && data.length <= 9 ? Number(data) : NaN
        if (offset > acknowledged && offset <= sent) {
          acknowledged = offset
          this.armTimeout()
        }
        if (data === 'received') {
          this.resolve('')
          this.close()
        }
      }
      const send = async () => {
        try {
          const raw = new TextEncoder().encode(encode())
          let bytes = raw
          if (channel.label.endsWith('.gzip') && typeof CompressionStream !== 'undefined') {
            const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))
            const zipped = new Uint8Array(await new Response(stream).arrayBuffer())
            if (zipped.length < raw.length) bytes = zipped
          }
          this.controller.signal.throwIfAborted()
          channel.send(bytes.length + ' ' + (bytes === raw ? 0 : raw.length))
          channel.bufferedAmountLowThreshold = 128 * 1024
          const pump = () => {
            try {
              this.armTimeout()
              while (sent < bytes.length && channel.bufferedAmount < 256 * 1024) {
                channel.send(bytes.subarray(sent, sent + chunkSize))
                sent = Math.min(sent + chunkSize, bytes.length)
              }
              if (sent >= bytes.length) channel.onbufferedamountlow = null
            } catch (error) {
              this.close(error)
            }
          }
          channel.onbufferedamountlow = pump
          pump()
        } catch (error) {
          this.close(error)
        }
      }
      if (channel.readyState === 'open') send()
      else channel.onopen = send
    }
    await this.pc.setRemoteDescription(description)
    return this.localDescription()
  }
}
