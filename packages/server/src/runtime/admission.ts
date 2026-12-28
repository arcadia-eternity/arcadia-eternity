import type { IncomingMessage } from 'node:http'
import { isIP } from 'node:net'

function address(value?: string) {
  if (!value || value.includes('%')) return
  const ip = value.replace(/^::ffff:(?=\d+\.)/i, '')
  if (isIP(ip) === 4) return ip
  if (isIP(ip) === 6) return new URL(`http://[${ip}]`).hostname
}

/** Opt in only for proxies that overwrite X-Forwarded-For with one client IP. */
export function admissionSource(trustedProxies: readonly string[] = []) {
  const proxies = new Set(
    trustedProxies.map(value => {
      const ip = address(value)
      if (!ip) throw new Error('ADMISSION_PROXY_IP_INVALID')
      return ip
    }),
  )
  return (request: IncomingMessage) => {
    const peer = address(request.socket.remoteAddress) ?? 'unknown'
    const forwarded = request.headers['x-forwarded-for']
    if (!proxies.has(peer) || typeof forwarded !== 'string') return peer
    return address(forwarded) ?? peer
  }
}

/** Fixed one-minute windows. A burst of new keys must not reset existing budgets. */
export class AdmissionWindow {
  private readonly entries = new Map<string, { count: number; until: number }>()

  constructor(private readonly capacity: number) {}

  take(key: string, limit: number, now = Date.now()): boolean {
    for (const [id, entry] of this.entries) {
      if (entry.until > now) break
      this.entries.delete(id)
    }
    let entry = this.entries.get(key)
    if (!entry) {
      if (this.entries.size >= this.capacity) return false
      entry = { count: 0, until: now + 60_000 }
      this.entries.set(key, entry)
    }
    if (entry.count >= limit) return false
    entry.count++
    return true
  }
}
