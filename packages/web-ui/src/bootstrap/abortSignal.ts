// WebView 100 supports abort reasons, but lacks some later DOM helpers.
// Vite's ECMAScript polyfills do not supply these browser APIs.
AbortSignal.any ??= signals => {
  const controller = new AbortController()
  for (const source of new Set(signals)) {
    if (source.aborted) {
      controller.abort(source.reason)
      break
    }
    // Aborting the result also removes listeners from the remaining sources.
    source.addEventListener('abort', () => controller.abort(source.reason), {
      once: true,
      signal: controller.signal,
    })
  }
  return controller.signal
}

AbortSignal.timeout ??= milliseconds => {
  const controller = new AbortController()
  setTimeout(() => controller.abort(new DOMException('The operation timed out.', 'TimeoutError')), milliseconds)
  return controller.signal
}

AbortSignal.prototype.throwIfAborted ??= function (this: AbortSignal) {
  if (this.aborted) throw this.reason
}

export {}
