import { describe, it, expect, vi } from 'vitest'
import { ROOM_ENVIRONMENT_RELAY_CHUNK_BYTES, ROOM_ENVIRONMENT_RELAY_MAX_BYTES } from '@arcadia-eternity/protocol'
import { RoomRelayReceiver, sendRoomEnvironment } from '../roomEnvironmentRelay'

describe('room environment relay', () => {
  it('round-trips exactly the byte limit, including split multibyte characters', async () => {
    const text = 'a' + '环'.repeat(Math.floor((ROOM_ENVIRONMENT_RELAY_MAX_BYTES - 1) / 3)) + 'b'
    expect(new TextEncoder().encode(text).length).toBe(ROOM_ENVIRONMENT_RELAY_MAX_BYTES)
    const receiver = new RoomRelayReceiver()
    await sendRoomEnvironment(
      () => text,
      async frame => receiver.receive(frame),
      new AbortController().signal,
    )
    expect((await receiver.result) === text).toBe(true)
  })

  it('finishes across the server’s 120-event window without skipping or duplicating a chunk', async () => {
    vi.useFakeTimers()
    try {
      const text = 'x'.repeat(145 * ROOM_ENVIRONMENT_RELAY_CHUNK_BYTES)
      const receiver = new RoomRelayReceiver()
      let windowStart = Date.now()
      let count = 0
      let rejected = 0
      const transfer = sendRoomEnvironment(
        () => text,
        async frame => {
          if (Date.now() - windowStart > 1000) {
            windowStart = Date.now()
            count = 0
          }
          if (++count > 120) {
            rejected++
            throw new Error('RATE_LIMITED')
          }
          receiver.receive(frame)
        },
        new AbortController().signal,
      )
      const completed = expect(
        Promise.all([transfer, receiver.result]).then(([, received]) => received === text),
      ).resolves.toBe(true)
      await vi.advanceTimersByTimeAsync(2000)
      await completed
      expect(rejected).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not replay a frame after an ambiguous acknowledgement or a cancelled backoff', async () => {
    const controller = new AbortController()
    const send = vi.fn().mockRejectedValueOnce(new Error('Send private room peer signal timeout'))
    await expect(sendRoomEnvironment(() => 'data', send, controller.signal)).rejects.toThrow('timeout')
    expect(send).toHaveBeenCalledTimes(1)
    vi.useFakeTimers()
    try {
      send.mockRejectedValueOnce(new Error('RATE_LIMITED'))
      const cancelled = expect(sendRoomEnvironment(() => 'data', send, controller.signal)).rejects.toThrow('cancelled')
      await vi.advanceTimersByTimeAsync(0)
      controller.abort(new Error('cancelled'))
      await vi.advanceTimersByTimeAsync(2000)
      await cancelled
      expect(send).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('sends only the file fallback notice for an oversized UTF-8 snapshot', async () => {
    const send = vi.fn(async () => {})
    await sendRoomEnvironment(
      () => '环'.repeat(Math.ceil(ROOM_ENVIRONMENT_RELAY_MAX_BYTES / 3)),
      send,
      new AbortController().signal,
    )
    expect(send.mock.calls).toEqual([[{ kind: 'too-large' }]])
    const receiver = new RoomRelayReceiver()
    receiver.receive({ kind: 'too-large' })
    await expect(receiver.result).rejects.toThrow('手动导入')
  })
})
