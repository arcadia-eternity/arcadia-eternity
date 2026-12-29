import { Listeners, PeerTransportEvents } from './peerTransportEvents'
import type {
  PeerTransportConnectOptions,
  PeerTransportMessage,
  PeerTransportSignal,
  SignalingPeerTransport,
} from './peerTransport'

export interface WebRTCPeerTransportOptions {
  localPeerId: string
  config?: RTCConfiguration
  channelLabel?: string
}

// A peer may never send SDP. Bound the temporary queue for that connection.
const maxEarlyCandidates = 64

export class WebRTCPeerTransport extends PeerTransportEvents implements SignalingPeerTransport {
  readonly name = 'webrtc'

  private readonly signals = new Listeners<PeerTransportSignal>()
  private readonly options: WebRTCPeerTransportOptions

  private peerConnection?: RTCPeerConnection
  private dataChannel?: RTCDataChannel
  private pendingMessages: PeerTransportMessage[] = []
  private earlyRemoteCandidates: RTCIceCandidateInit[] = []

  constructor(options: WebRTCPeerTransportOptions) {
    super()
    this.options = options
  }

  async connect(options: PeerTransportConnectOptions): Promise<void> {
    this.destroyPeerConnection()
    this.setState('connecting')

    const peerConnection = this.createPeerConnection()
    this.peerConnection = peerConnection

    if (options.role === 'host') {
      const dataChannel = peerConnection.createDataChannel(this.options.channelLabel ?? 'arcadia-p2p', {
        ordered: true,
      })
      this.attachDataChannel(dataChannel)
      const offer = await peerConnection.createOffer()
      if (this.peerConnection !== peerConnection) return
      await this.publishDescription(peerConnection, 'offer', offer)
      return
    }

    peerConnection.ondatachannel = event => {
      if (this.peerConnection !== peerConnection) return
      this.attachDataChannel(event.channel)
    }
  }

  async handleSignal(signal: PeerTransportSignal): Promise<void> {
    if (!this.peerConnection && this.getState() === 'idle') this.peerConnection = this.createPeerConnection()
    const peerConnection = this.peerConnection
    if (!peerConnection) return

    if (signal.kind === 'offer' || signal.kind === 'answer') {
      await peerConnection.setRemoteDescription(this.asSessionDescription(signal.payload))
      if (this.peerConnection !== peerConnection) return
      for (const candidate of this.earlyRemoteCandidates.splice(0)) {
        await peerConnection.addIceCandidate(candidate)
        if (this.peerConnection !== peerConnection) return
      }
      if (signal.kind === 'answer') return
      const answer = await peerConnection.createAnswer()
      if (this.peerConnection !== peerConnection) return
      await this.publishDescription(peerConnection, 'answer', answer)
      return
    }

    if (signal.kind === 'ice-candidate' && signal.payload) {
      const candidate = this.asIceCandidate(signal.payload)
      if (!peerConnection.remoteDescription) {
        if (this.earlyRemoteCandidates.length < maxEarlyCandidates) this.earlyRemoteCandidates.push(candidate)
        return
      }
      await peerConnection.addIceCandidate(candidate)
    }
  }

  async send(message: PeerTransportMessage): Promise<void> {
    if (!this.dataChannel || this.dataChannel.readyState !== 'open') {
      if (this.getState() === 'idle' || this.getState() === 'connecting') {
        this.pendingMessages.push(message)
        return
      }
      throw new Error('WebRTC data channel is not open')
    }

    this.dataChannel.send(JSON.stringify(message))
  }

  async close(): Promise<void> {
    this.destroyPeerConnection()
    this.setState('closed')
  }

  onLocalSignal(handler: (signal: PeerTransportSignal) => void): () => void {
    return this.signals.subscribe(handler)
  }

  private createPeerConnection(): RTCPeerConnection {
    const peerConnection = new RTCPeerConnection(this.options.config)
    peerConnection.onconnectionstatechange = () => {
      if (this.peerConnection !== peerConnection) return
      const state = peerConnection.connectionState
      if (state === 'disconnected') {
        // ICE may recover without another open event on the data channel.
        if (this.getState() === 'connected') this.setState('connecting')
      } else if (state === 'connected') {
        this.markChannelOpen()
      } else if (state === 'failed' || state === 'closed') {
        this.destroyPeerConnection()
        this.setState(state)
      }
    }
    return peerConnection
  }

  private attachDataChannel(channel: RTCDataChannel): void {
    const previous = this.dataChannel
    this.dataChannel = channel
    if (previous && previous !== channel) {
      previous.close()
      this.setState('connecting')
    }

    channel.onopen = () => {
      if (this.dataChannel === channel) this.markChannelOpen()
    }
    channel.onclose = () => {
      if (this.dataChannel !== channel) return
      this.dataChannel = undefined
      this.setState('closed')
    }
    channel.onerror = () => {
      if (this.dataChannel !== channel) return
      this.destroyPeerConnection()
      this.setState('failed')
    }
    channel.onmessage = event => {
      if (this.dataChannel === channel) this.handleIncomingData(event.data)
    }
    this.markChannelOpen()
  }

  private markChannelOpen(): void {
    if (this.getState() === 'connected' || this.dataChannel?.readyState !== 'open') return
    if (this.peerConnection?.connectionState === 'disconnected') return
    this.setState('connected')
    this.flushPendingMessages()
  }

  private handleIncomingData(payload: unknown): void {
    if (this.isPeerTransportMessage(payload)) {
      this.messages.emit(payload)
      return
    }

    if (typeof payload === 'string') {
      try {
        const parsed = JSON.parse(payload) as PeerTransportMessage
        this.messages.emit(parsed)
        return
      } catch {
        this.messages.forEach(handler =>
          handler({
            type: 'raw',
            payload,
          }),
        )
        return
      }
    }

    this.messages.forEach(handler =>
      handler({
        type: 'raw',
        payload,
      }),
    )
  }

  private async publishDescription(
    connection: RTCPeerConnection,
    kind: 'offer' | 'answer',
    local: RTCSessionDescriptionInit,
  ): Promise<void> {
    // Some implementations gather ICE while setLocalDescription is pending.
    // Older peers apply each candidate immediately and need SDP first.
    let early: PeerTransportSignal[] | undefined = []
    connection.onicecandidate = ({ candidate }) => {
      if (!candidate || this.peerConnection !== connection) return
      const signal: PeerTransportSignal = {
        kind: 'ice-candidate',
        payload: candidate.toJSON ? candidate.toJSON() : candidate,
      }
      if (early) early.push(signal)
      else this.signals.emit(signal)
    }
    await connection.setLocalDescription(local)
    const description = connection.localDescription
    if (this.peerConnection !== connection || !description) return
    this.signals.emit({ kind, payload: description.toJSON ? description.toJSON() : description })
    for (const signal of early) {
      if (this.peerConnection !== connection) return
      this.signals.emit(signal)
    }
    early = undefined
  }

  private flushPendingMessages(): void {
    if (!this.dataChannel || this.dataChannel.readyState !== 'open') {
      return
    }

    for (const message of this.pendingMessages.splice(0)) {
      this.dataChannel.send(JSON.stringify(message))
    }
  }

  private asSessionDescription(payload: unknown): RTCSessionDescriptionInit {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid WebRTC session description payload')
    }
    const candidate = payload as RTCSessionDescriptionInit
    if (typeof candidate.type !== 'string' || typeof candidate.sdp !== 'string') {
      throw new Error('Invalid WebRTC session description payload')
    }
    return candidate
  }

  private asIceCandidate(payload: unknown): RTCIceCandidateInit {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid WebRTC ICE candidate payload')
    }
    return payload as RTCIceCandidateInit
  }

  private isPeerTransportMessage(payload: unknown): payload is PeerTransportMessage {
    return (
      typeof payload === 'object' &&
      payload !== null &&
      'type' in payload &&
      typeof (payload as { type: unknown }).type === 'string' &&
      'payload' in payload
    )
  }

  private destroyPeerConnection(): void {
    this.pendingMessages = []
    this.earlyRemoteCandidates = []
    const channel = this.dataChannel
    this.dataChannel = undefined
    channel?.close()
    if (this.peerConnection) {
      this.peerConnection.onicecandidate = null
      this.peerConnection.onconnectionstatechange = null
      this.peerConnection.ondatachannel = null
      this.peerConnection.close()
      this.peerConnection = undefined
    }
  }
}
