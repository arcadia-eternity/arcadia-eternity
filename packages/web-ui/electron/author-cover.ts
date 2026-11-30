import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { lstat, open } from 'node:fs/promises'
import { WORKSHOP_COVER_FILE, WORKSHOP_COVER_MAX_BYTES } from '@arcadia-eternity/pack-loader/workshop'
import { validateWorkshopCoverPixels } from '@arcadia-eternity/pack-loader/node'

export const canMutateAuthorCover = ['darwin', 'linux', 'win32'].includes(process.platform)
export const coverMutationUnavailable = '当前平台无法安全修改工坊封面'
export const coverRootChanged = '项目目录已改变，请重新打开项目'

export class CoverCaseConflictError extends Error {
  readonly code = 'WORKSHOP_COVER_CASE_CONFLICT'
  constructor() {
    super(`请先处理与 ${WORKSHOP_COVER_FILE} 大小写不同的同名文件`)
  }
}

// POSIX resolves relative names from the child's cwd, even when its original pathname changes.
// Windows SetCurrentDirectory holds the verified cwd open against rename and deletion.
const coverMutationProgram = String.raw`
  import { randomUUID } from 'node:crypto'
  import { lstatSync, openSync, closeSync, writeFileSync, readdirSync, realpathSync, renameSync, statSync, unlinkSync } from 'node:fs'
  import { Buffer } from 'node:buffer'
  const [operation, device, inode, directory, cover, limit] = process.argv.slice(1)
  if (!['darwin', 'linux', 'win32'].includes(process.platform) || !['select', 'remove'].includes(operation) ||
      cover !== 'workshop-cover.png' || limit !== '1048576') process.exit(1)
  const verifyRoot = () => {
    const root = statSync('.', { bigint: true })
    if (!root.isDirectory() || !root.ino || String(root.dev) !== device || String(root.ino) !== inode) process.exit(2)
    if (process.platform === 'win32' && realpathSync.native('.') !== directory) process.exit(2)
  }
  if (process.platform === 'win32') process.chdir('.')
  verifyRoot()
  const exists = () => {
    const names = readdirSync('.')
    if (names.some(name => name !== cover && name.toLowerCase() === cover)) process.exitCode = 3
    if (process.exitCode) throw new Error('cover spelling')
    const info = lstatSync(cover, { throwIfNoEntry: false })
    if (info && (!names.includes(cover) || !info.isFile())) {
      process.exitCode = 4
      throw new Error('cover type')
    }
    return !!info
  }
  try {
    // Wait for the parent to authorize the mutation after cwd is anchored.
    process.stdout.write('ready\n')
    const chunks = []
    let length = 0
    for await (const chunk of process.stdin) {
      length += chunk.length
      if (length > Number(limit) + 1) process.exit(1)
      chunks.push(chunk)
    }
    const request = Buffer.concat(chunks, length)
    if (!length) process.exit(0)
    if (request[0] !== 1) process.exit(1)
    if (process.platform === 'win32') verifyRoot()
    if (operation === 'remove') {
      if (length !== 1) process.exit(1)
      if (exists()) unlinkSync(cover)
    } else {
      if (length < 2) process.exit(1)
      exists()
      const temporary = '.workshop-cover-' + randomUUID() + '.tmp'
      const fd = openSync(temporary, 'wx', 0o600)
      let moved = false
      try {
        try { writeFileSync(fd, request.subarray(1)) } finally { closeSync(fd) }
        exists()
        renameSync(temporary, cover)
        moved = true
      } finally {
        if (!moved) unlinkSync(temporary)
      }
    }
  } catch {
    process.exitCode ||= 1
  }
`

export function mutateAuthorCover(
  cwd: string,
  root: { dev: bigint; ino: bigint },
  operation: 'select' | 'remove',
  authorize: (commit: (bytes?: Buffer) => Promise<void>) => Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  if (!canMutateAuthorCover) return Promise.reject(new Error(coverMutationUnavailable))
  if (signal?.aborted) return Promise.reject(signal.reason)
  const finished = Promise.withResolvers<void>()
  const done = new Promise<void>((resolve, reject) => {
    const args = [
      '--input-type=module',
      '--eval',
      coverMutationProgram,
      '--',
      operation,
      String(root.dev),
      String(root.ino),
      cwd,
      WORKSHOP_COVER_FILE,
      String(WORKSHOP_COVER_MAX_BYTES),
    ]
    const child = spawn(process.execPath, args, {
      cwd,
      env: { ELECTRON_RUN_AS_NODE: '1', ...(process.platform === 'win32' && { SystemRoot: process.env.SystemRoot }) },
      shell: false,
      stdio: ['pipe', 'pipe', 'ignore'],
      windowsHide: true,
    })
    const message = operation === 'select' ? '无法保存项目封面' : '无法移除项目封面'
    let authorizationError: unknown
    let ready = false
    let committed = false
    const abort = () => {
      if (committed) return
      authorizationError = signal?.reason
      child.stdin.end()
    }
    signal?.addEventListener('abort', abort, { once: true })
    const timeout = setTimeout(() => child.kill(), 15_000)
    child.once('error', () => finished.reject(new Error(message)))
    child.once('close', code => {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', abort)
      if (authorizationError) finished.reject(authorizationError)
      else if (code === 0 && ready) finished.resolve()
      else if (code === 2) finished.reject(new Error(coverRootChanged))
      else if (code === 3) finished.reject(new CoverCaseConflictError())
      else if (code === 4) finished.reject(new Error('项目封面必须是普通文件'))
      else finished.reject(new Error(message))
    })
    child.stdin.on('error', () => {})
    let reply = ''
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      reply += chunk
      if (reply !== 'ready\n') return
      ready = true
      clearTimeout(timeout)
      if (signal?.aborted) return
      void authorize(bytes => {
        signal?.throwIfAborted()
        committed = true
        child.stdin.end(bytes ? Buffer.concat([Buffer.from([1]), bytes]) : Buffer.from([1]))
        return finished.promise
      }).then(
        () => {
          if (!committed) child.stdin.end()
        },
        error => {
          if (!committed && !signal?.aborted) {
            authorizationError = error
            child.stdin.end()
          }
        },
      )
    })
    finished.promise.then(resolve, reject)
  })
  return done
}

export class InvalidCoverError extends Error {
  constructor() {
    super('请选择不超过 1 MiB、宽高不超过 4096 像素的有效 PNG 图片')
  }
}

/** Bound the file read and check the dimensions before the native decoder allocates an image. */
export async function readAuthorCover(file: string, canDecode: (bytes: Buffer) => boolean): Promise<Buffer> {
  const info = await lstat(file)
  if (!info.isFile()) throw new InvalidCoverError()
  if (info.size > WORKSHOP_COVER_MAX_BYTES) throw new InvalidCoverError()
  const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const opened = await handle.stat()
    if (
      !opened.isFile() ||
      opened.dev !== info.dev ||
      opened.ino !== info.ino ||
      opened.size > WORKSHOP_COVER_MAX_BYTES
    )
      throw new InvalidCoverError()
    const buffer = Buffer.alloc(opened.size + 1)
    let length = 0
    while (length < buffer.length) {
      const { bytesRead } = await handle.read(buffer, length, buffer.length - length, length)
      if (!bytesRead) break
      length += bytesRead
    }
    if (length !== opened.size) throw new InvalidCoverError()
    const bytes = buffer.subarray(0, length)
    try {
      await validateWorkshopCoverPixels(bytes)
      if (canDecode(bytes)) return bytes
    } catch {
      throw new InvalidCoverError()
    }
    throw new InvalidCoverError()
  } finally {
    await handle.close()
  }
}
