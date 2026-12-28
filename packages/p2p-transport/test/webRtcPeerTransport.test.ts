import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { PeerTransportSignal } from '../src/peerTransport'
import { WebRTCPeerTransport } from '../src/webRtcPeerTransport'

class FakeRTCDataChannel {
  readyState: RTCDataChannelState = 'connecting'
  onopen: (() => void) | null = null
  onclose: (() => void) | null = null
  onerror: (() => void) | null = null
  onmessage: ((event: MessageEvent) => void) | null = null
  counterpart?: FakeRTCDataChannel
  sent: string[] = []

  send(data: string): void {
    this.sent.push(data)
    this.counterpart?.onmessage?.({ data } as MessageEvent)
  }

  close(): void {
    this.readyState = 'closed'
    this.onclose?.()
  }

  open(): void {
    this.readyState = 'open'
    this.onopen?.()
  }
}

class FakeRTCPeerConnection {
  static instances: FakeRTCPeerConnection[] = []
  static hostChannel?: FakeRTCDataChannel

  connectionState: RTCPeerConnectionState = 'new'
  localDescription: RTCSessionDescription | null = null
  remoteDescription: RTCSessionDescription | null = null
  onicecandidate: ((event: RTCPeerConnectionIceEvent) => void) | null = null
  onconnectionstatechange: (() => void) | null = null
  ondatachannel: ((event: RTCDataChannelEvent) => void) | null = null
  readonly role: 'host' | 'peer'
  addedCandidates: RTCIceCandidateInit[] = []
  closed = false

  constructor() {
    this.role = FakeRTCPeerConnection.instances.length === 0 ? 'host' : 'peer'
    FakeRTCPeerConnection.instances.push(this)
  }

  createDataChannel(): RTCDataChannel {
    const channel = new FakeRTCDataChannel()
    FakeRTCPeerConnection.hostChannel = channel
    return channel as unknown as RTCDataChannel
  }

  async createOffer(): Promise<RTCSessionDescriptionInit> {
    return { type: 'offer', sdp: 'fake-offer' }
  }

  async createAnswer(): Promise<RTCSessionDescriptionInit> {
    return { type: 'answer', sdp: 'fake-answer' }
  }

  async setLocalDescription(description: RTCSessionDescriptionInit): Promise<void> {
    this.localDescription = {
      ...description,
      toJSON: () => description,
    } as RTCSessionDescription
    this.onicecandidate?.({
      candidate: {
        candidate: 'candidate:1',
        sdpMid: '0',
        sdpMLineIndex: 0,
        toJSON() {
          return {
            candidate: 'candidate:1',
            sdpMid: '0',
            sdpMLineIndex: 0,
          }
        },
      } as RTCIceCandidate,
    } as RTCPeerConnectionIceEvent)
  }

  async setRemoteDescription(description: RTCSessionDescriptionInit): Promise<void> {
    this.remoteDescription = {
      ...description,
      toJSON: () => description,
    } as RTCSessionDescription

    if (description.type === 'offer' && this.role === 'peer') {
      const peerChannel = new FakeRTCDataChannel()
      const hostChannel = FakeRTCPeerConnection.hostChannel
      if (hostChannel) {
        hostChannel.counterpart = peerChannel
        peerChannel.counterpart = hostChannel
        this.ondatachannel?.({ channel: peerChannel as unknown as RTCDataChannel } as RTCDataChannelEvent)
        hostChannel.open()
        peerChannel.open()
      }
    }
  }

  async addIceCandidate(candidate: RTCIceCandidateInit): Promise<void> {
    if (!this.remoteDescription) throw new DOMException('Missing remote description', 'InvalidStateError')
    this.addedCandidates.push(candidate)
  }

  transition(state: RTCPeerConnectionState): void {
    this.connectionState = state
    this.onconnectionstatechange?.()
  }

  close(): void {
    this.closed = true
    this.connectionState = 'closed'
    this.onconnectionstatechange?.()
  }
}

describe('WebRTCPeerTransport', () => {
  beforeEach(() => {
    FakeRTCPeerConnection.instances = []
    FakeRTCPeerConnection.hostChannel = undefined
    vi.stubGlobal('RTCPeerConnection', FakeRTCPeerConnection)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  test('recovers once on the same open channel after a temporary ICE disconnect', async () => {
    const peer = new WebRTCPeerTransport({ localPeerId: 'peer' })
    const states: string[] = []
    peer.onStateChange(state => states.push(state))
    await peer.connect({ role: 'peer', remotePeerId: 'host' })
    const [connection] = FakeRTCPeerConnection.instances
    const channel = new FakeRTCDataChannel()
    connection.transition('connected')
    expect(peer.getState()).toBe('connecting')
    connection.ondatachannel?.({ channel } as unknown as RTCDataChannelEvent)
    channel.open()
    connection.transition('disconnected')
    connection.transition('connected')
    connection.transition('connected')
    expect(states).toEqual(['connecting', 'connected', 'connecting', 'connected'])
    const message = { type: 'sync', payload: { after: 12 } }
    await peer.send(message)
    expect(channel.sent).toEqual([JSON.stringify(message)])
    await peer.close()
  })

  test('ignores stale channel events after replacing a channel or leaving', async () => {
    const peer = new WebRTCPeerTransport({ localPeerId: 'peer' })
    const message = vi.fn()
    peer.onMessage(message)
    await peer.connect({ role: 'peer', remotePeerId: 'host' })
    const [connection] = FakeRTCPeerConnection.instances
    const old = new FakeRTCDataChannel()
    const current = new FakeRTCDataChannel()
    const attach = connection.ondatachannel!
    attach({ channel: old } as unknown as RTCDataChannelEvent)
    old.open()
    attach({ channel: current } as unknown as RTCDataChannelEvent)
    old.open()
    expect(peer.getState()).toBe('connecting')
    current.open()
    old.onmessage?.({ data: '{"type":"stale","payload":{}}' } as MessageEvent)
    old.onerror?.()
    old.close()
    expect(peer.getState()).toBe('connected')
    expect(message).not.toHaveBeenCalled()
    await peer.close()
    current.open()
    attach({ channel: old } as unknown as RTCDataChannelEvent)
    old.open()
    expect(peer.getState()).toBe('closed')
  })

  test('only a new connection can recover a permanently failed transport', async () => {
    const host = new WebRTCPeerTransport({ localPeerId: 'host' })
    const options = { role: 'host', remotePeerId: 'peer' } as const
    await host.connect(options)
    const [connection] = FakeRTCPeerConnection.instances
    const old = FakeRTCPeerConnection.hostChannel!
    const late = connection.onconnectionstatechange!
    old.open()
    connection.transition('failed')
    connection.connectionState = 'connected'
    late()
    old.open()
    expect(host.getState()).toBe('failed')
    await expect(host.send({ type: 'sync', payload: {} })).rejects.toThrow('not open')
    await host.connect(options)
    FakeRTCPeerConnection.hostChannel!.open()
    connection.connectionState = 'failed'
    late()
    expect(host.getState()).toBe('connected')
    await host.close()
  })

  test('host emits offer and peer answers through signaling', async () => {
    const host = new WebRTCPeerTransport({ localPeerId: 'host' })
    const peer = new WebRTCPeerTransport({ localPeerId: 'peer' })
    const hostSignals: PeerTransportSignal[] = []
    const peerSignals: PeerTransportSignal[] = []

    host.onLocalSignal(signal => hostSignals.push(signal))
    peer.onLocalSignal(signal => peerSignals.push(signal))

    await host.connect({ role: 'host', remotePeerId: 'peer' })
    await peer.connect({ role: 'peer', remotePeerId: 'host' })

    // The fake gathers ICE inside setLocalDescription, before its promise settles.
    expect(hostSignals.map(signal => signal.kind)).toEqual(['offer', 'ice-candidate'])
    for (const signal of hostSignals) await peer.handleSignal(signal)
    expect(peerSignals.map(signal => signal.kind)).toEqual(['answer', 'ice-candidate'])
    for (const signal of peerSignals) await host.handleSignal(signal)

    expect(host.getState()).toBe('connected')
    expect(peer.getState()).toBe('connected')
  })

  test('buffers early ICE from older peers until the matching remote description and forgets it on reconnect', async () => {
    const host = new WebRTCPeerTransport({ localPeerId: 'host' })
    const peer = new WebRTCPeerTransport({ localPeerId: 'peer' })
    const options = { role: 'host', remotePeerId: 'peer' } as const
    await host.connect(options)
    const ice = (candidate: string): PeerTransportSignal => ({
      kind: 'ice-candidate',
      payload: { candidate, sdpMLineIndex: 0 },
    })
    await host.handleSignal(ice('retired'))
    await host.connect(options)
    await peer.connect({ role: 'peer', remotePeerId: 'host' })
    const [, current, remote] = FakeRTCPeerConnection.instances
    await host.handleSignal(ice('peer-first'))
    await host.handleSignal(ice('peer-second'))
    await peer.handleSignal(ice('host'))
    expect(current.addedCandidates).toEqual([])
    expect(remote.addedCandidates).toEqual([])
    await peer.handleSignal({ kind: 'offer', payload: { type: 'offer', sdp: 'fake-offer' } })
    await host.handleSignal({ kind: 'answer', payload: { type: 'answer', sdp: 'fake-answer' } })
    await host.handleSignal(ice('peer-late'))
    expect(current.addedCandidates.map(item => item.candidate)).toEqual(['peer-first', 'peer-second', 'peer-late'])
    expect(remote.addedCandidates.map(item => item.candidate)).toEqual(['host'])
    await host.close()
    await peer.close()
  })

  test('messages flow over the data channel after signaling completes', async () => {
    const host = new WebRTCPeerTransport({ localPeerId: 'host' })
    const peer = new WebRTCPeerTransport({ localPeerId: 'peer' })
    const received: Array<{ type: string; payload: unknown }> = []
    const hostSignals: PeerTransportSignal[] = []
    const peerSignals: PeerTransportSignal[] = []

    host.onLocalSignal(signal => hostSignals.push(signal))
    peer.onLocalSignal(signal => peerSignals.push(signal))
    peer.onMessage(message => received.push(message))

    await host.connect({ role: 'host', remotePeerId: 'peer' })
    await peer.connect({ role: 'peer', remotePeerId: 'host' })
    await peer.handleSignal(hostSignals.find(signal => signal.kind === 'offer')!)
    await host.handleSignal(peerSignals.find(signal => signal.kind === 'answer')!)

    await host.send({ type: 'battle-event', payload: { sequenceId: 1 } })

    expect(received).toEqual([{ type: 'battle-event', payload: { sequenceId: 1 } }])

    await host.close()
    await peer.close()
  })

  test('messages queued before data channel open are flushed after signaling completes', async () => {
    const host = new WebRTCPeerTransport({ localPeerId: 'host' })
    const peer = new WebRTCPeerTransport({ localPeerId: 'peer' })
    const received: Array<{ type: string; payload: unknown }> = []
    const hostSignals: PeerTransportSignal[] = []
    const peerSignals: PeerTransportSignal[] = []

    host.onLocalSignal(signal => hostSignals.push(signal))
    peer.onLocalSignal(signal => peerSignals.push(signal))
    peer.onMessage(message => received.push(message))

    await host.connect({ role: 'host', remotePeerId: 'peer' })
    await host.send({ type: 'queued-event', payload: { sequenceId: 7 } })
    await peer.connect({ role: 'peer', remotePeerId: 'host' })
    await peer.handleSignal(hostSignals.find(signal => signal.kind === 'offer')!)
    await host.handleSignal(peerSignals.find(signal => signal.kind === 'answer')!)

    expect(received).toEqual([{ type: 'queued-event', payload: { sequenceId: 7 } }])

    await host.close()
    await peer.close()
  })
})
