export class WorkshopError extends Error {
  constructor(
    readonly code: string,
    readonly detail?: string,
  ) {
    super(detail ? `${code}: ${detail}` : code)
    this.name = 'WorkshopError'
  }
}
export function fail(code: string, message?: string): never {
  throw new WorkshopError(code, message)
}

const decoder = new TextDecoder('utf-8', { fatal: true })

export function parseJsonBytes(bytes: Uint8Array, maxBytes: number): unknown {
  if (bytes.byteLength > maxBytes) fail('WORKSHOP_LIMIT')
  try {
    return JSON.parse(decoder.decode(bytes))
  } catch {
    fail('WORKSHOP_METADATA_INVALID', 'Metadata is not JSON')
  }
}
