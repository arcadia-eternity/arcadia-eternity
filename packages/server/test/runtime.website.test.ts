import { PROTOCOL_VERSION } from '@arcadia-eternity/protocol'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer, type Server } from 'node:http'
import express from 'express'
import { mountPairedWebsite } from '../src/runtime/website'

let directory: string
let server: Server | undefined
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'arcadia-web-'))
  await writeFile(
    join(directory, 'arcadia-web-manifest.json'),
    JSON.stringify({ schemaVersion: 1, protocolVersion: PROTOCOL_VERSION, version: '3.4.2' }),
  )
  await writeFile(join(directory, 'index.html'), '<html>paired site</html>')
})
afterEach(async () => {
  if (server?.listening) await new Promise<void>(resolve => server!.close(() => resolve()))
  await rm(directory, { recursive: true, force: true })
})
it('serves config and deep links while missing service/resource paths remain errors', async () => {
  const app = express()
  mountPairedWebsite(app, directory)
  app.use((_req, res) => {
    res.status(404).json({ code: 'NOT_FOUND' })
  })
  server = createServer(app)
  await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve))
  const address = server.address() as { port: number }
  const base = `http://127.0.0.1:${address.port}`
  const script = 'export default ' + JSON.stringify('text'.repeat(500))
  await mkdir(join(directory, 'expedition'))
  await mkdir(join(directory, 'assets'))
  await writeFile(join(directory, 'assets', 'room-A1b2C3d4.js'), script)
  const asset = `${base}/assets/room-A1b2C3d4.js`
  const compressed = await fetch(asset, { headers: { 'Accept-Encoding': 'gzip' } })
  expect(compressed.headers.get('vary')).toContain('Accept-Encoding')
  expect(compressed.headers.get('content-encoding')).toBe('gzip')
  expect(compressed.headers.get('content-type')).toContain('javascript')
  expect(compressed.headers.get('cache-control')).toContain('immutable')
  expect(await compressed.text()).toBe(script)
  const plain = await fetch(asset, { headers: { 'Accept-Encoding': 'identity' } })
  expect(plain.headers.get('content-encoding')).toBeNull()
  expect(await plain.text()).toBe(script)
  const range = await fetch(asset, { headers: { Range: 'bytes=0-5' } })
  expect(range.status).toBe(206)
  expect(await range.text()).toBe('export')
  expect(await (await fetch(`${base}/arcadia-client.json`)).json()).toEqual({
    schemaVersion: 1,
    backendOrigin: '/',
    autoConnect: true,
  })
  for (const path of [
    '/',
    '/lobby',
    '/account',
    '/profile',
    '/profile/?returnTo=expedition',
    '/expedition',
    '/management',
    '/management/',
    '/matchmaking',
    '/room/invite',
    '/battle',
    '/team-builder',
    '/storage',
    '/local-battle',
    '/local-battle-reports',
    '/servers',
    '/download',
    '/creation',
    '/workshop',
    '/environments',
    '/environments/source/demo',
    '/environments/source/demo/?panel=files',
    '/packages',
    '/settings/local-service',
    '/creation/preview',
    '/creation/development',
    '/creation/edit',
    '/creation/edit/project-id',
    '/dex',
    '/dex/type-chart',
    '/dex/mark/mark-id',
    '/dex/skill/skill-id',
    '/dex/species/pet',
    '/local-battle-reports/id/play',
  ]) {
    const response = await fetch(`${base}${path}`, { headers: { Accept: 'text/html' } })
    expect(response.redirected, path).toBe(false)
    expect(response.status, path).toBe(200)
    expect(response.headers.get('cross-origin-opener-policy')).toBeNull()
    expect(response.headers.get('cross-origin-embedder-policy')).toBeNull()
    expect(response.headers.get('content-security-policy')).toBe("frame-src 'none'")
    expect(await response.text()).toContain('paired site')
    const head = await fetch(`${base}${path}`, { method: 'HEAD', headers: { Accept: 'text/html' } })
    expect(head.status, path).toBe(200)
    expect(head.headers.get('content-type'), path).toContain('text/html')
    expect(await head.text(), path).toBe('')
  }
  for (const path of [
    '/api/v1/missing',
    '/api/management/v1/missing',
    '/profile/missing.js',
    '/environments/source',
    '/environments/source/demo/extra',
    '/assets/missing.js',
    '/management/unknown',
    '/api/v1/environments/id/assets/hash',
    '/socket.io/missing',
    '/assets/missing.swf',
    '/resource/missing.png',
    '/unknown',
    '/battle-reports',
    '/battle-reports/id/preview',
    '/players/id/battles',
  ]) {
    const response = await fetch(`${base}${path}`, { headers: { Accept: 'text/html' } })
    expect(response.status, path).toBe(404)
    expect(await response.text()).not.toContain('paired site')
  }
})
it('fails explicitly for missing or incompatible distribution files', async () => {
  await writeFile(
    join(directory, 'arcadia-web-manifest.json'),
    JSON.stringify({ schemaVersion: 1, protocolVersion: PROTOCOL_VERSION - 1, version: '3.4.2' }),
  )
  expect(() => mountPairedWebsite(express(), directory)).toThrow('incompatible')
  await rm(join(directory, 'arcadia-web-manifest.json'))
  expect(() => mountPairedWebsite(express(), directory)).toThrow()
})

it('publishes a disabled deployment default without caching it', async () => {
  const app = express()
  mountPairedWebsite(app, directory, false)
  server = createServer(app)
  await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as { port: number }
  const response = await fetch(`http://127.0.0.1:${port}/arcadia-client.json`)
  expect(response.headers.get('cache-control')).toBe('no-store')
  expect(await response.json()).toEqual({ schemaVersion: 1, backendOrigin: '/', autoConnect: false })
})
