import { createHash } from 'node:crypto'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import type { Request, Response } from 'express'
import type { ServerEnvironmentRegistry } from './environments'

const compress = promisify(gzip)
type Document = { body: Buffer; tag: string; compressed?: Promise<Buffer> }

export function environmentResponses(registry: ServerEnvironmentRegistry) {
  const documents = new Map<string, Document>()
  let revision = registry.catalogRevision
  let size = 0
  return async (req: Request, res: Response, key: string, serialize: () => string, revalidate = false) => {
    if (revision !== registry.catalogRevision) {
      revision = registry.catalogRevision
      documents.clear()
      size = 0
    }
    let document = documents.get(key)
    if (!document) {
      const body = Buffer.from(serialize())
      document = { body, tag: `W/"${createHash('sha256').update(body).digest('hex')}"` }
      while (documents.size && (size + body.length > 32 * 1024 * 1024 || documents.size >= 64)) {
        const [oldest, entry] = documents.entries().next().value!
        documents.delete(oldest)
        size -= entry.body.length
      }
      if (body.length <= 32 * 1024 * 1024) {
        documents.set(key, document)
        size += body.length
      }
    }
    res.vary('Accept-Encoding').type('application/json')
    if (revalidate) {
      res.set('Cache-Control', 'private, no-cache, must-revalidate').set('ETag', document.tag)
      if (
        req
          .get('If-None-Match')
          ?.split(/\s*,\s*/)
          .includes(document.tag)
      )
        return res.status(304).end()
    } else res.set('Cache-Control', 'no-store')
    if (document.body.length < 1024 || req.acceptsEncodings('gzip', 'identity') !== 'gzip')
      return res.send(document.body)
    const current = document
    current.compressed ??= compress(current.body, { level: 4 }).catch(error => {
      current.compressed = undefined
      throw error
    })
    const body = await current.compressed
    return res.set('Content-Encoding', 'gzip').send(body)
  }
}
