// Chained awaits on local archives only drain microtasks. Return to the browser
// between expensive batches, while letting short batches share a task.
export function installationCheckpoint(signal?: AbortSignal) {
  let start = performance.now()
  return async () => {
    signal?.throwIfAborted()
    if (performance.now() - start < 10) return
    if (typeof globalThis.scheduler?.yield === 'function') await globalThis.scheduler.yield()
    else await new Promise<void>(resolve => setTimeout(resolve, 0))
    signal?.throwIfAborted()
    start = performance.now()
  }
}
