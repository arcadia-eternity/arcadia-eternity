import { randomUUID } from 'node:crypto'
import { cp, glob, lstat, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

export const pnpmVersion = '11.28.10'

// Use the CLI root's frozen production graph, including client and P2P.
// Legacy deploy re-resolves peers and drops packages outside the server.
export async function installDesktopDependencies(repository, destination, run, { online = false } = {}) {
  await mkdir(destination)
  const files = [
    'package.json',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    '.pnpmfile.cjs',
    'packages/*/package.json',
    'packs/*/package.json',
    'packages/*/patches/*.patch',
  ]
  for await (const file of glob(files, { cwd: repository })) await cp(join(repository, file), join(destination, file))
  const { name } = JSON.parse(await readFile(join(destination, 'package.json'), 'utf8'))
  const flags = [
    '--filter-prod',
    name + '...',
    'install',
    '--prod',
    '--frozen-lockfile',
    '--ignore-scripts',
    '--config.hoist=false',
    '--registry=https://registry.npmjs.org/',
  ]
  if (!online) flags.push('--offline')
  await run(flags, destination)
}

async function inspect(path, directory = false) {
  const info = await lstat(path).catch(error => {
    if (error.code === 'ENOENT') return undefined
    throw error
  })
  if (info && (info.isSymbolicLink() || (directory ? !info.isDirectory() : !info.isFile())))
    throw new Error(`Unsafe pnpm workspace metadata: ${path}`)
  return info
}

/** Guard against pnpm writing production-only settings to the source workspace
 * when a staging directory is nested inside the checkout.
 * The caller must hold the source dependency snapshot stable for this whole
 * action: concurrent installs or dependency edits are not supported.
 */
export async function withPreservedPnpmWorkspaceState(repository, action) {
  const directory = join(resolve(repository), 'node_modules')
  const path = join(directory, '.pnpm-workspace-state-v1.json')
  await inspect(directory, true)
  const original = await inspect(path)
  const bytes = original ? await readFile(path) : undefined
  let result,
    actionError,
    actionFailed = false
  try {
    result = await action()
  } catch (error) {
    actionFailed = true
    actionError = error
  }

  try {
    await inspect(directory, true)
    const current = await inspect(path)
    if (!original) {
      if (current) await unlink(path)
    } else if (!current || !(await readFile(path)).equals(bytes)) {
      const temporary = join(directory, `.pnpm-workspace-state-restore-${randomUUID()}.tmp`)
      let restoreError
      try {
        await writeFile(temporary, bytes, { flag: 'wx', mode: original.mode & 0o777 })
        await inspect(path)
        await rename(temporary, path)
      } catch (error) {
        restoreError = error
      }
      try {
        await unlink(temporary).catch(error => {
          if (error.code !== 'ENOENT') throw error
        })
      } catch (error) {
        if (restoreError)
          throw new AggregateError([restoreError, error], 'Failed to restore pnpm workspace metadata', { cause: error })
        throw error
      }
      if (restoreError) throw restoreError
    }
  } catch (restoreError) {
    if (actionFailed)
      throw new AggregateError(
        [actionError, restoreError],
        'Deployment failed and pnpm workspace metadata could not be restored',
        { cause: restoreError },
      )
    throw restoreError
  }
  if (actionFailed) throw actionError
  return result
}
