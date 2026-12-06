import { shallowReactive } from 'vue'
import type { TimestampedBattleMessage } from '@/symbol/battlelog'
import type { BattleMessage } from '@arcadia-eternity/const'

/** Retain live events across the snapshot read and until the battle page can consume them. */
export class BattleViewDelivery {
  private readonly pending = shallowReactive(new Map<number, TimestampedBattleMessage>())
  private cursor: number | undefined
  private newest = -1
  private consumer?: (message: BattleMessage) => void
  private draining = false
  private invalidThrough: number | undefined
  private recovering = false
  private retry?: ReturnType<typeof setTimeout>
  private closed = false

  constructor(private readonly refresh: () => Promise<void>) {}

  receive(message: BattleMessage) {
    const sequence = message.sequenceId
    if (this.closed) return
    if (sequence === undefined) {
      // Native live events always carry a sequence. Only a snapshot can cover an unnumbered delta.
      this.repair(this.cursor ?? -1)
      return
    }
    if (this.cursor !== undefined && sequence <= this.cursor) return
    if (!this.pending.has(sequence)) this.pending.set(sequence, { ...message, receivedAt: Date.now() })
    this.newest = Math.max(sequence, this.newest)
    this.drain()
  }

  snapshot(sequence: number, logCovered: (message: TimestampedBattleMessage) => void) {
    this.cursor = sequence
    // P2P startup can install its first-turn snapshot before the page attaches.
    // Keep events it covers in the log without playing their animations twice.
    for (const id of [...this.pending.keys()].sort((a, b) => a - b)) {
      if (id > sequence) break
      if (this.invalidThrough === undefined) logCovered(this.pending.get(id)!)
      this.pending.delete(id)
    }
    if (this.invalidThrough !== undefined && sequence >= this.invalidThrough) this.invalidThrough = undefined
    this.drain()
  }

  applied(sequence: number) {
    // Delivered messages stay available until animation has applied them or a snapshot covers them.
    this.pending.delete(sequence)
  }

  get hasPendingMessages() {
    return this.pending.size > 0
  }

  repair(sequence: number) {
    this.invalidThrough = Math.max(sequence, this.invalidThrough ?? -1)
    this.recover()
  }

  get awaitingRepair() {
    return this.invalidThrough !== undefined
  }

  attach(applied: number, consumer: (message: BattleMessage) => void) {
    this.consumer = consumer
    if (this.cursor !== undefined) this.cursor = applied
    this.drain()
    return () => {
      if (this.consumer === consumer) this.consumer = undefined
    }
  }

  private drain() {
    if (this.awaitingRepair || this.closed || this.draining || this.cursor === undefined) return
    this.draining = true
    try {
      while (!this.awaitingRepair && this.consumer && this.cursor < this.newest) {
        const next = this.pending.get(this.cursor + 1)
        if (!next) {
          this.recover()
          break
        }
        this.cursor++
        this.consumer(next)
      }
    } finally {
      this.draining = false
    }
  }

  private recover() {
    if (this.recovering || this.retry || this.closed) return
    this.recovering = true
    void this.refresh()
      .catch(error => console.warn('Battle snapshot refresh failed:', error))
      .finally(() => {
        this.recovering = false
        if (this.closed || (!this.awaitingRepair && (this.cursor === undefined || this.cursor >= this.newest))) return
        this.retry = setTimeout(() => {
          this.retry = undefined
          if (this.awaitingRepair) this.recover()
          else this.drain()
        }, 1000)
      })
  }

  close() {
    this.closed = true
    clearTimeout(this.retry)
    this.pending.clear()
    this.consumer = undefined
  }
}
