import { execFile } from 'node:child_process'

export function docker(args, { timeout = 60_000, redact = String } = {}) {
  return new Promise((resolve, reject) => {
    execFile('docker', args, { timeout, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (!error) return resolve(stdout.trim())
      const { code, signal } = error
      reject(
        new Error(`docker ${args[0]} failed (${code ?? signal ?? 'unknown'}): ${redact(stderr)}`, {
          cause: { code, signal },
        }),
      )
    })
  })
}
