import { findChannelBaseUpdate } from '@arcadia-eternity/content-sdk/registry-releases'
import { Command, CommanderError } from 'commander'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdir, stat } from 'node:fs/promises'
import {
  findPackageUpdate,
  installServerBaseUpdate,
  officialPackage,
  selectServerBase,
  selectServerBaseInRange,
} from '@arcadia-eternity/content-sdk/managed-projects'
import { canonical } from '@arcadia-eternity/pack-loader/native'
import { catalogMaterialDigest, withShippedEnvironmentProject } from '@arcadia-eternity/pack-loader/node'
import {
  readInstalledOfficialEnvironments,
  readOfficialEnvironments,
} from '@arcadia-eternity/content-sdk/management-workspace'
import { validateWorkspaceProject } from '@arcadia-eternity/server'
import host from '@arcadia-eternity/pack-loader/package.json' with { type: 'json' }

export const shippedBaseRoot = () =>
  dirname(fileURLToPath(import.meta.resolve('@arcadia-eternity/data-pack-base/package.json')))
const store = (dataDirectory: string) => join(dataDirectory, 'official-base', 'releases')
export const serverBase = (dataDirectory: string, pin?: string) =>
  selectServerBase(store(dataDirectory), shippedBaseRoot(), host.arcadiaEngineVersion, pin, validateBase)

/** Environment downloads must never enter the server's automatic startup selection. */
export async function serverBaseInRange(
  dataDirectory: string,
  range: string,
  acquire?: { signal: AbortSignal; registry?: string },
) {
  const cache = join(dataDirectory, 'official-base', 'environment-releases')
  const installed =
    (await selectServerBaseInRange(
      store(dataDirectory),
      shippedBaseRoot(),
      host.arcadiaEngineVersion,
      range,
      validateBase,
    )) ??
    (await selectServerBaseInRange(
      cache,
      shippedBaseRoot(),
      host.arcadiaEngineVersion,
      range,
      validateDependency,
      true,
    ))
  if (installed || !acquire) return installed?.directory
  const candidate = await findPackageUpdate(
    officialPackage,
    '0.0.0-0',
    host.arcadiaEngineVersion,
    acquire.signal,
    acquire.registry?.replace(/\/?$/, '/'),
    range,
  )
  if (!candidate) return
  await installServerBaseUpdate(cache, candidate, host.arcadiaEngineVersion, validateDependency, {
    signal: acquire.signal,
    dependencyOnly: true,
  })
  return join(cache, candidate.version, 'package')
}

/** Remember host-selected materials so pinned environments survive a later server upgrade. */
export async function serverOfficialMaterials(dataDirectory: string, selected: string) {
  const records = join(dataDirectory, 'official-base', 'known-materials')
  // The digest includes the package version. Creating a directory records it atomically.
  await mkdir(join(records, await catalogMaterialDigest(selected)), { recursive: true, mode: 0o700 })
  return async (digest: string) => {
    if (!/^[a-f0-9]{64}$/.test(digest)) return false
    const record = await stat(join(records, digest)).catch(error => {
      if (error.code !== 'ENOENT') throw error
    })
    return record?.isDirectory() === true
  }
}

export async function serverOfficialEnvironments(directory: string) {
  if (directory !== shippedBaseRoot()) return readInstalledOfficialEnvironments(directory, dirname(directory))

  const releaseRoot = fileURLToPath(new URL('./official-content', import.meta.url))
  try {
    return await readInstalledOfficialEnvironments(directory, releaseRoot)
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error) || error.code !== 'OFFICIAL_ENVIRONMENT_PACKAGES_MISSING')
      throw error
  }
  return readOfficialEnvironments(directory, specifier =>
    join(dirname(directory), specifier.slice('@arcadia-eternity/'.length)),
  )
}

async function validateDependency(directory: string, signal?: AbortSignal) {
  await withShippedEnvironmentProject(directory, async project => {
    await validateWorkspaceProject({ directory: project, signal }, { effectPreparation: 'prebuilt-only' })
  })
}

async function validateBase(directory: string, signal?: AbortSignal) {
  const catalog = await serverOfficialEnvironments(directory)
  const groups = Map.groupBy(catalog.environments, draft => canonical(draft.packages))
  for (const [draft, ...additionalRules] of groups.values()) {
    await withShippedEnvironmentProject(
      directory,
      project =>
        validateWorkspaceProject(
          { directory: project, draft, signal },
          { effectPreparation: 'prebuilt-only', additionalRules },
        ),
      draft.packages,
    )
  }
}

export async function updateRunningServerBase(
  dataDirectory: string,
  current: { directory: string; version: string },
  activate: (directory: string, signal?: AbortSignal) => Promise<void>,
  signal: AbortSignal,
) {
  const candidate = await findChannelBaseUpdate(current.version, process.env.ARCADIA_RELEASE_CHANNEL, signal)
  if (!candidate) return current
  let activating = false
  try {
    await installServerBaseUpdate(store(dataDirectory), candidate, host.arcadiaEngineVersion, validateBase, {
      signal,
      beforeCommit: async directory => {
        await serverOfficialMaterials(dataDirectory, directory)
        activating = true
        await activate(directory, signal)
      },
    })
  } catch (error) {
    if (activating) await activate(current.directory)
    throw error
  }
  console.info('Activated official base and environments:', candidate.version)
  return { version: candidate.version, directory: join(store(dataDirectory), candidate.version, 'package') }
}

export async function runServerBasePackCli(args: string[]) {
  const program = new Command('arcadia server base-pack')
    .exitOverride()
    .argument('<action>', 'check or update')
    .option(
      '--data-dir <directory>',
      'Persistent server data directory',
      process.env.ARCADIA_DATA_DIR ?? '.arcadia-server',
    )
  try {
    program.parse(args, { from: 'user' })
    const [action] = program.args
    if (action !== 'check' && action !== 'update') throw new Error('Expected base-pack check or update')
    if (process.env.ARCADIA_OFFLINE_CONTENT === '1') throw new Error('Offline content mode is enabled')
    const dataDirectory = resolve(program.opts<{ dataDir: string }>().dataDir)
    const current = await serverBase(dataDirectory)
    const candidate = await findChannelBaseUpdate(current.version, process.env.ARCADIA_RELEASE_CHANNEL)
    if (action === 'update' && candidate)
      await installServerBaseUpdate(store(dataDirectory), candidate, host.arcadiaEngineVersion, validateBase)
    const installedVersion = action === 'update' && candidate ? candidate.version : current.version
    console.log(
      JSON.stringify({
        installedVersion,
        availableVersion: installedVersion === candidate?.version ? null : (candidate?.version ?? null),
        hostVersion: host.arcadiaEngineVersion,
      }),
    )
    return 0
  } catch (error) {
    if (error instanceof CommanderError && error.exitCode === 0) return 0
    console.error(error instanceof Error ? error.message : error)
    return 1
  }
}
