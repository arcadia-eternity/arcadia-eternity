import { randomUUID } from 'node:crypto'
import { spawn, execFile, type ChildProcess } from 'node:child_process'
import { promisify } from 'node:util'
import { rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'
import type { ServerEnvironmentDescriptor, ServerSession } from '@arcadia-eternity/protocol'
import { afterEach, expect } from 'vitest'

const execute = promisify(execFile)
const cli = resolve('dist/cli.js')
export const directories: string[] = []
const children = new Set<ChildProcess>()
type Reply = { status: 'SUCCESS'; data: unknown } | { status: 'ERROR'; code: string }
interface TestSocket {
  once(event: 'connect', listener: () => void): void
  once(event: 'connect_error', listener: (error: Error) => void): void
  disconnect(): void
  timeout(ms: number): { emitWithAck(event: string, ...data: unknown[]): Promise<Reply> }
}
// The protocol fixture uses the socket client declared by the server package.
const { io } = createRequire(new URL('../../packages/server/package.json', import.meta.url))('socket.io-client') as {
  io(origin: string, options: { auth: { token: string }; transports: string[]; reconnection: boolean }): TestSocket
}
export const sockets = new Set<TestSocket>()
const adminOrigin = 'http://admin.test'
export type Server = { id: string; revision: number; workspaceId: string; defaultBindingId?: string }
export type Binding = {
  id: string
  revision: number
  environmentId: string
  enabled: boolean
  visibility: 'public' | 'private'
  matchmakingEnabled: boolean
  condition: string
}
const env: NodeJS.ProcessEnv = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  SystemRoot: process.env.SystemRoot,
  ACCOUNT_MODE: 'guest',
  ARCADIA_BASE_PACK_AUTO_UPDATE: '0',
  STORAGE_DRIVER: 'sqlite',
  DOTENV_CONFIG_PATH: '/dev/null',
}
export async function command(args: string[], preload?: string) {
  const options = preload ? ['--import', preload] : []
  const { stdout } = await execute(process.execPath, [...options, cli, 'server', ...args], { env, timeout: 60_000 })
  return JSON.parse(stdout.trim())
}
export async function start(directory: string, extra: string[] = []) {
  const child = spawn(
    process.execPath,
    [
      cli,
      'server',
      '--headless',
      '--host',
      '127.0.0.1',
      '--port',
      '0',
      '--data-dir',
      directory,
      '--cors-origin',
      adminOrigin,
      ...extra,
    ],
    {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )
  children.add(child)
  return new Promise<{ child: ChildProcess; origin: string }>((resolve, reject) => {
    let output = '',
      errors = ''
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error('Server startup timed out: ' + errors))
    }, 60_000)
    child.stderr!.on('data', chunk => {
      errors += chunk.toString()
    })
    child.stdout!.on('data', chunk => {
      output += chunk.toString()
      const port = output.match(/listening on port (\d+)/)?.[1]
      if (port) {
        clearTimeout(timer)
        resolve({ child, origin: 'http://127.0.0.1:' + port })
      }
    })
    child.once('error', error => {
      clearTimeout(timer)
      reject(error)
    })
    child.once('exit', code => {
      clearTimeout(timer)
      children.delete(child)
      reject(new Error('Server exited: ' + code + ' ' + errors))
    })
  })
}
export async function stop(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error('Server failed graceful shutdown'))
    }, 10_000)
    child.once('exit', () => {
      clearTimeout(timer)
      children.delete(child)
      resolve()
    })
    child.kill('SIGTERM')
  })
}
afterEach(async () => {
  for (const socket of sockets) socket.disconnect()
  sockets.clear()
  await Promise.all([...children].map(stop))
  await Promise.all(directories.splice(0).map(path => rm(path, { recursive: true, force: true })))
})

export async function administrator(origin: string, directory: string) {
  const login = await command(['admin', 'login-code', '--data-dir', directory])
  const response = await fetch(origin + '/api/management/v1/session/bootstrap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: adminOrigin },
    body: JSON.stringify({ code: login.code }),
  })
  expect(response.status).toBe(200)
  const cookie = response.headers.get('set-cookie')!.split(';')[0]
  const { csrfToken } = (await response.json()) as { csrfToken: string }
  return async <T>(
    path: string,
    method = 'GET',
    body?: unknown,
    revision?: number | string,
    status = 200,
  ): Promise<T> => {
    const result = await fetch(origin + '/api/management/v1' + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Origin: adminOrigin,
        Cookie: cookie,
        'X-CSRF-Token': csrfToken,
        'Idempotency-Key': randomUUID(),
        ...(revision === undefined ? {} : { 'If-Match': String(revision) }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    expect(result.status, `${method} ${path}`).toBe(status)
    return (await result.json()) as T
  }
}

export async function guest(origin: string) {
  const response = await fetch(origin + '/api/v1/sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profile: { id: 'local-cli-fixture', name: 'Guest' } }),
  })
  expect(response.status).toBe(201)
  const session = (await response.json()) as ServerSession
  const socket = io(origin, { auth: { token: session.token }, transports: ['websocket'], reconnection: false })
  sockets.add(socket)
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', resolve)
    socket.once('connect_error', reject)
  })
  return socket
}

export async function accepted<T = unknown>(socket: TestSocket, event: string, ...data: unknown[]): Promise<T> {
  const result = await socket.timeout(10_000).emitWithAck(event, ...data)
  expect(result.status, result.status === 'ERROR' ? result.code : event).toBe('SUCCESS')
  if (result.status !== 'SUCCESS') throw new Error(result.code)
  return result.data as T
}

export async function catalog(origin: string) {
  const response = await fetch(origin + '/api/v1/environments')
  expect(response.status).toBe(200)
  return ((await response.json()) as { environments: ServerEnvironmentDescriptor[] }).environments
}

export async function getBindings(request: Awaited<ReturnType<typeof administrator>>, server: Server) {
  return (await request<{ bindings: Binding[] }>(`/servers/${server.id}/bindings`)).bindings
}
