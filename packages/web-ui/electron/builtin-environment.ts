import { join } from 'node:path'
import type {
  synchronizeShippedEnvironments as synchronize,
  StaticPreparer,
} from '@arcadia-eternity/content-sdk/management-workspace'
import type { ContentLibrary } from './content-library.ts'

const base = '@arcadia-eternity/data-pack-base'
type Synchronize = () => Promise<unknown>
type BuiltinEnvironmentInput = {
  workspace: Parameters<typeof synchronize>[0]
  library: Pick<ContentLibrary, 'acquireDefaultProject'>
  withShippedEnvironmentProject: typeof import('@arcadia-eternity/pack-loader/node').withShippedEnvironmentProject
  catalog: Parameters<typeof synchronize>[1]
  previousEnvironmentId?: string
  validate: StaticPreparer
  synchronizeShippedEnvironments: typeof synchronize
}

// Source folders omit the npm scope. Staged manifests keep the full package name.
export function shippedEnvironmentResolver(packs: string, officialContent?: string) {
  return (specifier: string) =>
    officialContent
      ? join(officialContent, 'environment-packages', specifier)
      : join(packs, specifier.slice('@arcadia-eternity/'.length))
}

// Keep manual and scheduled requests in order through activation and rollback.
export function createContentUpdater(
  library: Pick<ContentLibrary, 'pendingOfficialUpdateId' | 'updatePackage'>,
  synchronize: Synchronize,
) {
  let previous: Promise<unknown> = Promise.resolve()
  return (...args: Parameters<ContentLibrary['updatePackage']>) => {
    const current = previous.then(async () => {
      const id = await library.updatePackage(...args)
      if (id && id === library.pendingOfficialUpdateId) await synchronize()
      return id
    })
    previous = current.catch(() => {})
    return current
  }
}

// A restart can resume a pending activation. Repair any official presets already switched
// before reporting a manual update failure or serving an offline startup.
export async function activateOfficialEnvironments(
  library: Pick<ContentLibrary, 'pendingOfficialUpdateId' | 'finishOfficialUpdate' | 'rollbackOfficialUpdate'>,
  synchronize: Synchronize,
  reportFailure = false,
) {
  const pending = library.pendingOfficialUpdateId
  try {
    await synchronize()
    await library.finishOfficialUpdate(pending)
  } catch (error) {
    if (!(await library.rollbackOfficialUpdate(pending))) throw error
    await synchronize()
    if (reportFailure) throw error
    console.warn('Restored previous official base after activation failed', error)
  }
}

// The managed workspace owns the installation even when the server is stopped.
export async function openBuiltinEnvironment({
  workspace,
  library,
  catalog,
  previousEnvironmentId,
  validate,
  synchronizeShippedEnvironments,
  withShippedEnvironmentProject,
}: BuiltinEnvironmentInput) {
  const lease = await library.acquireDefaultProject()
  try {
    await synchronizeShippedEnvironments(
      workspace,
      catalog,
      previousEnvironmentId ? { [catalog.defaultEnvironment]: previousEnvironmentId } : {},
      async (document, expectedRevision, environmentPackage) => {
        const input = { environmentId: document.id, document, expectedRevision, environmentPackage }
        if (
          Object.keys(document.packages).length === 1 &&
          Object.hasOwn(document.packages, base) &&
          !document.sources.length
        )
          return workspace.prepareEnvironment({ ...input, projectDirectory: lease.directory! }, validate)
        return withShippedEnvironmentProject(
          join(lease.directory!, 'node_modules', base),
          projectDirectory => workspace.prepareEnvironment({ ...input, projectDirectory }, validate),
          document.packages,
        )
      },
      join(lease.directory!, 'node_modules', base),
    )
    return { workspace, id: catalog.defaultEnvironment }
  } finally {
    await lease.release()
  }
}
