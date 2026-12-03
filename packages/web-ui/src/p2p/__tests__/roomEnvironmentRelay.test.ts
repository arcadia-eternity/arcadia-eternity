import { describe, it, expect, vi } from 'vitest'
import { ROOM_ENVIRONMENT_RELAY_MAX_BYTES } from '@arcadia-eternity/protocol'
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
