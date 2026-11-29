import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { promisify } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import { contentError } from './workspace-materials.ts'

const exec = promisify(execFile)

export async function runGitProcessTree(
  args: string[],
  options: {
    cwd: string
    env: NodeJS.ProcessEnv
    signal: AbortSignal
    maxBuffer: number
    check?: () => Promise<void>
    taskkillTimeoutMs?: number
    terminationGraceMs?: number
  },
  host = { platform: process.platform, spawn, exec, kill: process.kill },
) {
  const { cwd, env, signal, maxBuffer, check } = options
  signal.throwIfAborted()
  const windows = host.platform === 'win32'
  const child: ChildProcess = host.spawn('git', args, {
    cwd,
    env,
    windowsHide: true,
    detached: !windows,
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  let termination: Promise<unknown> | undefined
  const deadline = Promise.withResolvers<null>()
  const waitForClose = async (ms: number) => {
    const timer = new AbortController()
    try {
      await Promise.race([closed, delay(ms, undefined, { signal: timer.signal })])
    } finally {
      timer.abort()
    }
    return finished.signal.aborted
  }
  const terminate = () => {
    termination ??= (async () => {
      if (!windows) {
        try {
          if (child.pid) host.kill(-child.pid, 'SIGKILL')
          else child.kill('SIGKILL')
        } catch {
          child.kill('SIGKILL')
        }
        return
      }
      const grace = options.terminationGraceMs ?? 250
      try {
        if (!child.pid) throw contentError('WORKSHOP_GIT_FAILED')
        const timeout = options.taskkillTimeoutMs ?? 5000
        await host.exec('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {
          windowsHide: true,
          timeout,
          signal: AbortSignal.timeout(timeout),
          killSignal: 'SIGKILL',
        })
        if (await waitForClose(grace)) return
      } catch {
        // Fall back if taskkill fails or times out.
      }
      try {
        child.kill('SIGKILL')
        if (await waitForClose(grace)) return
      } finally {
        child.stdout?.destroy()
        child.stderr?.destroy()
        if (!(await waitForClose(grace))) {
          child.unref()
          finished.abort()
          deadline.resolve(null)
        }
      }
    })()
    void termination.catch(() => {})
  }
  const finished = new AbortController()
  const chunks: Buffer[] = []
  let size = 0
  let failure: unknown
  child.stdout?.on('data', (chunk: Buffer) => {
    size += chunk.length
    if (size > maxBuffer) {
      failure = contentError('SOURCE_LIMIT')
      terminate()
    } else chunks.push(chunk)
  })
  const closed = new Promise<number | null>(resolve => {
    child.once('error', error => {
      failure ??= error
    })
    child.once('close', code => {
      finished.abort()
      resolve(code)
    })
  })
  signal.addEventListener('abort', terminate, { once: true })
  if (signal.aborted) terminate()
  const monitor = async () => {
    if (!check) return
    try {
      while (!finished.signal.aborted) {
        await check()
        await delay(100, undefined, { signal: finished.signal }).catch(() => {})
      }
      await check()
    } catch (error) {
      failure ??= error
      if (!finished.signal.aborted) terminate()
    }
  }
  try {
    const [code] = await Promise.all([Promise.race([closed, deadline.promise]), monitor()])
    await termination
    signal.throwIfAborted()
    if (failure) throw failure
    if (code !== 0) throw contentError('WORKSHOP_GIT_FAILED')
    return { stdout: Buffer.concat(chunks, size) }
  } finally {
    signal.removeEventListener('abort', terminate)
  }
}
