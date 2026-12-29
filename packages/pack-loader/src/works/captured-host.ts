import { cloneJson, freeze, type WorkHost } from './model'

// Only snapshots created here can be shared between the candidates of one
// installation. The caller's host (even if shallow-frozen) is never a cache key.
const captured = new WeakSet<object>()

export function captureHost<Content>(host: WorkHost<Content>): WorkHost<Content> {
  if (captured.has(host)) return host
  const snapshot = Object.freeze({
    ...host,
    base: freeze(cloneJson(host.base)),
    build: freeze(cloneJson(host.build)),
    templates: freeze(cloneJson(host.templates)),
    ...(host.allowedExports ? { allowedExports: Object.freeze([...host.allowedExports]) } : {}),
  })
  captured.add(snapshot)
  return snapshot
}
