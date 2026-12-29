import { PROTOCOL_VERSION } from '@arcadia-eternity/protocol'
import { readFileSync, statSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { extname, resolve } from 'node:path'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import express, { type Express } from 'express'

const compress = promisify(gzip)
const immutable = 'public, max-age=31536000, immutable'
const fingerprinted =
  /^\/(?:assets\/[\w-][\w.-]*-[\w-]{8}\.\w+|ruffle\/(?:core\.ruffle\.[a-f0-9]{20}\.js|[a-f0-9]{20}\.wasm)|official-content\/[a-f0-9]{64}\.tgz)$/

function compressedAssets(root: string): express.RequestHandler {
  const files = new Map<string, Promise<Buffer>>()
  let size = 0
  return async (req, res, next) => {
    const path = req.path
    if (!['GET', 'HEAD'].includes(req.method) || !fingerprinted.test(path) || !/\.(?:css|js|svg|wasm)$/.test(path))
      return next()
    res.vary('Accept-Encoding')
    if (req.headers.range || req.acceptsEncodings('gzip', 'identity') !== 'gzip') return next()
    let pending = files.get(path)
    if (!pending) {
      const file = resolve(root, path.slice(1))
      const info = await stat(file).catch(() => undefined)
      if (!info?.isFile() || info.size < 1024 || info.size > 32 * 1024 * 1024) return next()
      pending = files.get(path)
      if (!pending) {
        if (files.size >= 256 || size + info.size > 32 * 1024 * 1024) {
          files.clear()
          size = 0
        }
        size += info.size
        const task = readFile(file)
          .then(bytes => compress(bytes, { level: 4 }))
          .catch(error => {
            if (files.get(path) === task) {
              files.delete(path)
              size -= info.size
            }
            throw error
          })
        files.set(path, task)
        pending = task
      }
    }
    const bytes = await pending
    res.type(extname(path)).set('Cache-Control', immutable).set('Content-Encoding', 'gzip').send(bytes)
  }
}

/** The server only serves a website explicitly built for this distribution contract. */
export function mountPairedWebsite(app: Express, directory: string, autoConnect = true): void {
  const root = resolve(directory)
  const manifest = JSON.parse(readFileSync(resolve(root, 'arcadia-web-manifest.json'), 'utf8')) as {
    schemaVersion?: number
    protocolVersion?: number
    version?: string
  }
  if (
    manifest.schemaVersion !== 1 ||
    manifest.protocolVersion !== PROTOCOL_VERSION ||
    typeof manifest.version !== 'string' ||
    !manifest.version
  )
    throw new Error('Paired website is incompatible; rebuild the server distribution')
  if (!statSync(resolve(root, 'index.html')).isFile()) throw new Error('Paired website index.html is missing')
  app.use((_req, res, next) => {
    res.setHeader('Content-Security-Policy', "frame-src 'none'")
    next()
  })
  app.get('/arcadia-client.json', (_req, res) =>
    res.set('Cache-Control', 'no-store').json({ schemaVersion: 1, backendOrigin: '/', autoConnect }),
  )
  app.use((req, res, next) => {
    if (/^\/(?:api|socket\.io|health)(?:\/|$)/.test(req.path)) {
      res.status(404).json({ code: 'NOT_FOUND' })
      return
    }
    next()
  })
  app.use(compressedAssets(root))
  app.use(
    express.static(root, {
      etag: false,
      lastModified: false,
      cacheControl: false,
      index: false,
      redirect: false,
      setHeaders(response, file) {
        const path = file.slice(root.length).replaceAll('\\', '/')
        if (fingerprinted.test(path)) response.setHeader('Cache-Control', immutable)
      },
    }),
  )
  const routes = new Set([
    '/',
    '/lobby',
    '/expedition',
    '/matchmaking',
    '/account',
    '/profile',
    '/management',
    '/servers',
    '/team-builder',
    '/dex',
    '/download',
    '/local-battle',
    '/local-battle-reports',
    '/room',
    '/battle',
    '/creation',
    '/workshop',
    '/environments',
    '/packages',
    '/creation/preview',
    '/settings/local-service',
    '/creation/development',
    '/creation/edit',
    '/storage',
  ])
  app.use((req, res, next) => {
    // Only actual client routes receive HTML. Missing resources and service paths remain errors.
    const path = req.path.replace(/\/$/, '') || '/'
    if (
      !['GET', 'HEAD'].includes(req.method) ||
      !req.accepts('html') ||
      !(
        routes.has(path) ||
        /^\/(?:room\/[^/]+|dex\/(?:species|skill|mark)\/[^/]+|dex\/type-chart|local-battle-reports\/[^/]+\/play|(?:creation\/edit|environments\/source)\/[^/]+)$/.test(
          path,
        )
      )
    )
      return next()
    res.sendFile('index.html', { root, cacheControl: false, lastModified: false })
  })
}
