import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { promisify } from 'node:util'
import { parseArgs } from 'node:util'
import { WORKSHOP_COVER_FILE, WORKSHOP_COVER_THUMB_FILE } from '@arcadia-eternity/pack-loader/workshop'
import {
  hasExactWorkshopCoverFile,
  validateWorkshopCoverPixels,
  validateWorkshopCoverThumbnail,
} from '@arcadia-eternity/pack-loader/node'
import { valid } from 'semver'
import { tarFiles } from './managed-sources.ts'
import { isRecord } from './types.ts'
import { contentError } from './workspace-materials.ts'

const exec = promisify(execFile)

export const releaseUsage = 'arcadia-content release git <archive.tgz> [--branch release] [--remote origin] [--push]'

/** Source-level files never enter a release commit; npm would try to build a Git dependency that declared them. */
const forbiddenFields = ['scripts', 'devDependencies', 'workspaces']

async function git(cwd: string, args: string[], env: Record<string, string> = {}) {
  try {
    return (
      await exec('git', ['-c', 'core.hooksPath=' + (process.platform === 'win32' ? 'NUL' : '/dev/null'), ...args], {
        cwd,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...env },
        maxBuffer: 16 * 1024 * 1024,
        windowsHide: true,
      })
    ).stdout.trim()
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT')
      throw contentError('GIT_REQUIRED', '请先安装 Git，再发布 Git 版本')
    throw error
  }
}
const refExists = (cwd: string, ref: string) =>
  git(cwd, ['rev-parse', '--verify', '--quiet', ref]).then(
    () => true,
    () => false,
  )

export interface GitRelease {
  version: string
  tag: string
  branch: string
  commit: string
  source: string
  pushed: boolean
}

/**
 * Commit the files of a verified release archive to the release branch and tag `v<version>`. The source branch
 * and working tree are untouched; the release commit records its source commit. An existing tag is never moved.
 */
export async function commitGitRelease(
  directory: string,
  archive: string,
  options: { branch?: string; remote?: string; push?: boolean } = {},
): Promise<GitRelease> {
  const root = resolve(directory)
  const branch = options.branch ?? 'release'
  const remote = options.remote ?? 'origin'
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,100}$/.test(branch) || branch.includes('..'))
    throw contentError('RELEASE_BRANCH_INVALID')
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,100}$/.test(remote)) throw contentError('RELEASE_REMOTE_INVALID')
  const files = await tarFiles(Readable.from([await readFile(resolve(root, archive))]), {
    signal: AbortSignal.timeout(120_000),
    timeoutMs: 120_000,
    maxFiles: 50_000,
    maxBytes: 256 * 1024 * 1024,
  })
  if (!files.length || files.some(file => !file.name.startsWith('package/')))
    throw contentError('RELEASE_ARCHIVE_INVALID')
  hasExactWorkshopCoverFile(files.map(file => file.name.slice('package/'.length)))
  const cover = files.find(file => file.name === `package/${WORKSHOP_COVER_FILE}`)
  const thumbnailPath = `package/${WORKSHOP_COVER_THUMB_FILE}`
  const thumbnail = files.find(file => file.name.toLowerCase() === thumbnailPath)
  if (thumbnail) {
    if (thumbnail.name !== thumbnailPath)
      throw contentError('WORKSHOP_COVER_INVALID', `${WORKSHOP_COVER_THUMB_FILE} must use the exact lowercase filename`)
    if (!cover)
      throw contentError('WORKSHOP_COVER_INVALID', `${WORKSHOP_COVER_THUMB_FILE} requires ${WORKSHOP_COVER_FILE}`)
    await validateWorkshopCoverThumbnail(thumbnail.bytes, cover.bytes)
  } else if (cover) await validateWorkshopCoverPixels(cover.bytes)
  const manifestFile = files.find(file => file.name === 'package/package.json')
  const manifest: unknown = manifestFile && JSON.parse(manifestFile.bytes.toString('utf8'))
  if (!isRecord(manifest) || typeof manifest.version !== 'string' || !valid(manifest.version))
    throw contentError('RELEASE_ARCHIVE_INVALID')
  if (forbiddenFields.some(field => Object.hasOwn(manifest, field)))
    throw contentError('RELEASE_ARCHIVE_INVALID', '发行归档不能包含 scripts、devDependencies 或 workspaces')
  const version = manifest.version
  const tag = 'v' + version
  const source = await git(root, ['rev-parse', 'HEAD^{commit}'])
  if (await git(root, ['status', '--porcelain', '--untracked-files=no']))
    throw contentError('RELEASE_SOURCE_DIRTY', '请先提交源码修改')
  if (await refExists(root, 'refs/tags/' + tag)) throw contentError('RELEASE_TAG_EXISTS', `标签 ${tag} 已存在`)
  const branchRef = `refs/heads/${branch}`
  const tagRef = `refs/tags/${tag}`
  const previousLocal = (await refExists(root, branchRef)) ? await git(root, ['rev-parse', branchRef]) : undefined
  let previousRemote: string | undefined
  if (options.push) {
    const refs = await git(root, ['ls-remote', '--refs', remote, branchRef, tagRef])
    for (const line of refs.split('\n')) {
      const [oid, ref] = line.split('\t')
      if (ref === tagRef) throw contentError('RELEASE_TAG_EXISTS', `远端已有标签 ${tag}`)
      if (ref === branchRef) previousRemote = oid
    }
    if (previousRemote) {
      await git(root, ['fetch', '--no-tags', remote, branchRef])
      if (previousLocal && previousLocal !== previousRemote) {
        const ancestors = await git(root, ['merge-base', '--all', previousLocal, previousRemote]).catch(() => '')
        if (ancestors !== previousLocal) throw contentError('RELEASE_BRANCH_DIVERGED')
      }
    }
  }
  const trackingRef = `refs/remotes/${remote}/${branch}`
  const parent =
    previousRemote ??
    previousLocal ??
    (!options.push && (await refExists(root, trackingRef)) ? await git(root, ['rev-parse', trackingRef]) : undefined)
  // Build the release tree in a throwaway index so the author's checkout and index stay as they are.
  const work = await mkdtemp(join(tmpdir(), 'arcadia-release-'))
  try {
    const index = join(work, 'index')
    const tree = join(work, 'tree')
    for (const file of files) {
      const target = join(tree, file.name.slice('package/'.length))
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, file.bytes)
    }
    const env = { GIT_INDEX_FILE: index, GIT_WORK_TREE: tree }
    await git(root, ['add', '--all', '--force', '--', '.'], env)
    const treeId = await git(root, ['write-tree'], env)
    const message = `Release ${tag}\n\nSource-Commit: ${source}\n`
    const commit = await git(root, ['commit-tree', treeId, ...(parent ? ['-p', parent] : []), '-m', message])
    // Compare against the local ref observed above, including when it was absent.
    await git(root, ['update-ref', branchRef, commit, previousLocal ?? '0'.repeat(commit.length)])
    await git(root, ['tag', tag, commit])
    if (options.push)
      await git(root, [
        'push',
        '--atomic',
        `--force-with-lease=${branchRef}:${previousRemote ?? ''}`,
        remote,
        `${commit}:${branchRef}`,
        `${commit}:${tagRef}`,
      ])
    return { version, tag, branch, commit, source, pushed: !!options.push }
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

export async function releaseCli(args: string[]) {
  const [operation, ...rest] = args
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: { branch: { type: 'string' }, remote: { type: 'string' }, push: { type: 'boolean' } },
  })
  if (operation !== 'git' || positionals.length !== 1) throw new Error(releaseUsage)
  const result = await commitGitRelease(process.cwd(), positionals[0], values)
  console.log(`${result.pushed ? 'Pushed' : 'Created'} ${result.tag} on ${result.branch} at ${result.commit}`)
  console.log(`ARCADIA_RESULT=${JSON.stringify(result)}`)
}
