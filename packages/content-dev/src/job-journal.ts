import { mkdir, readdir, readFile, rm, lstat } from 'node:fs/promises'
import { join } from 'node:path'
import writeFileAtomic from 'write-file-atomic'
import { errorCode, isRecord } from './types.ts'
import type { Job } from './jobs.ts'

const idPattern = /^[a-f0-9-]{36}$/
const receiptLimit = 2 * 1024 * 1024

export type JournalJob = Job

export interface JobReceipt {
  pid: number
  live: boolean
  job: JournalJob
}

export function splitsSurrogatePair(text: string, offset: number) {
  return (text.codePointAt(offset - 1) ?? 0) > 0xffff
}

// Grow the suffix backwards. Charge only the newly considered part each time,
// including JSON escapes but excluding the two quotes already in the receipt.
function outputTail(text: string, budget: number) {
  let low = 0
  let start = text.length
  while (low < start) {
    const mid = Math.floor((low + start) / 2)
    const from = splitsSurrogatePair(text, mid) ? mid - 1 : mid
    const bytes = Buffer.byteLength(JSON.stringify(text.slice(from, start))) - 2
    if (bytes > budget) low = mid + 1
    else {
      start = from
      budget -= bytes
    }
  }
  return text.slice(start)
}

function compactReceipt(job: Job, live: boolean) {
  // Keep the owner's full result and absolute UTF-16 cursor intact.
  const saved = { ...job, output: '' }
  const serialize = () => JSON.stringify({ pid: process.pid, live, job: saved })
  const remaining = () => receiptLimit - Buffer.byteLength(serialize())
  if (remaining() < 0) {
    saved.diagnostics = [{ code: 'TASK_RECEIPT_TRUNCATED', message: '任务回执过大，部分诊断或结果已省略。' }]
    saved.omittedDiagnostics = job.diagnostics.length
    if (remaining() < 0 && job.result) {
      // Keep the candidate and control endpoint ahead of bulky file lists or demo data.
      const result: Record<string, unknown> = {}
      saved.result = result
      const fields = ['candidate', 'preview', 'environmentLock', 'sourceRevisions', 'filename', 'integrity', 'shasum']
      for (const key of fields) {
        const value = job.result[key]
        if (value === undefined) continue
        result[key] = value
        if (remaining() >= 0) continue
        if (key === 'candidate' && isRecord(value)) {
          const { kind, packageName, version, integrity, shasum, environmentId, environmentRevision } = value
          result[key] = { kind, packageName, version, integrity, shasum, environmentId, environmentRevision }
          if (remaining() >= 0) continue
        }
        delete result[key]
        if (key === 'sourceRevisions') saved.stale = true
      }
    }
    let budget = remaining()
    for (const item of job.diagnostics.slice(0, 99)) {
      budget -= Buffer.byteLength(JSON.stringify(item)) + 1
      if (budget < 0) break
      saved.diagnostics.push(item)
      saved.omittedDiagnostics--
    }
  }
  saved.output = outputTail(job.output, remaining())
  return serialize()
}

/** Local task receipts and cancellation requests are never part of a content package. */
export class JobJournal {
  directory: string
  #last = new Map<string, string>()
  constructor(root: string) {
    this.directory = join(root, '.arcadia', 'author-jobs')
  }
  file(id: string, suffix = 'json') {
    if (!idPattern.test(id)) throw new Error('TASK_INVALID')
    return join(this.directory, `${id}.${suffix}`)
  }
  async save(job: JournalJob, live: boolean) {
    const full = JSON.stringify({ pid: process.pid, live, job })
    if (this.#last.get(job.jobId) === full) return
    const text = Buffer.byteLength(full) <= receiptLimit ? full : compactReceipt(job, live)
    await mkdir(this.directory, { recursive: true })
    await writeFileAtomic(this.file(job.jobId), text, { mode: 0o600 })
    this.#last.set(job.jobId, full)
  }
  async read(): Promise<JobReceipt[]> {
    let names: string[]
    try {
      names = await readdir(this.directory)
    } catch (error) {
      if (errorCode(error) === 'ENOENT') return []
      throw error
    }
    const records: JobReceipt[] = []
    for (const name of names.filter(name => idPattern.test(name.slice(0, -5)) && name.endsWith('.json'))) {
      const file = join(this.directory, name)
      let info
      try {
        info = await lstat(file)
      } catch (error) {
        if (errorCode(error) === 'ENOENT') continue
        throw error
      }
      if (!info.isFile() || info.isSymbolicLink() || info.size > receiptLimit) continue
      let receipt: unknown
      try {
        receipt = JSON.parse(await readFile(file, 'utf8'))
      } catch (error) {
        if (error instanceof SyntaxError || errorCode(error) === 'ENOENT') continue
        throw error
      }
      if (!isRecord(receipt) || !isRecord(receipt.job)) continue
      const job = receipt.job
      if (
        typeof job.jobId !== 'string' ||
        `${job.jobId}.json` !== name ||
        typeof receipt.pid !== 'number' ||
        !Number.isInteger(receipt.pid) ||
        receipt.pid <= 0 ||
        typeof job.state !== 'string' ||
        typeof job.phase !== 'string' ||
        !Number.isSafeInteger(job.createdAt) ||
        typeof job.output !== 'string' ||
        typeof job.outputCursor !== 'number' ||
        !Number.isSafeInteger(job.outputCursor) ||
        job.outputCursor < job.output.length ||
        !Array.isArray(job.diagnostics) ||
        (job.omittedDiagnostics !== undefined &&
          (typeof job.omittedDiagnostics !== 'number' ||
            !Number.isSafeInteger(job.omittedDiagnostics) ||
            job.omittedDiagnostics < 0))
      )
        continue
      const live = receipt.live === true
      if (live || ['queued', 'running'].includes(job.state)) {
        try {
          process.kill(receipt.pid, 0)
        } catch (error) {
          if (errorCode(error) === 'ESRCH') {
            job.state = 'interrupted'
            job.diagnostics.push({
              code: 'TASK_INTERRUPTED',
              message: '任务宿主已退出；请重新运行。源项目和已安装版本保留。',
            })
          }
        }
      }
      records.push({ pid: receipt.pid, live, job: job as unknown as JournalJob })
    }
    const ordered = records.sort((a, b) => a.job.createdAt - b.job.createdAt)
    const active = (receipt: JobReceipt) => receipt.live || ['queued', 'running'].includes(receipt.job.state)
    const history = new Set(ordered.filter(receipt => !active(receipt)).slice(-30))
    return ordered.filter(receipt => active(receipt) || history.has(receipt))
  }
  async requestCancel(id: string) {
    await writeFileAtomic(this.file(id, 'cancel'), '', { mode: 0o600 })
  }
  async cancelled(id: string) {
    try {
      await lstat(this.file(id, 'cancel'))
      return true
    } catch (error) {
      if (errorCode(error) === 'ENOENT') return false
      throw error
    }
  }
  async remove(id: string) {
    await Promise.all(['json', 'cancel'].map(suffix => rm(this.file(id, suffix), { force: true })))
    this.#last.delete(id)
  }
}
