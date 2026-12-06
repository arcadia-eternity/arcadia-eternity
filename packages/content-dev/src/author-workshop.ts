import { join } from 'node:path'
import { fileWorkshopCacheStore } from '@arcadia-eternity/pack-loader/node'
import {
  OFFICIAL_REGISTRY,
  OFFICIAL_WORKSHOP_SITES,
  WorkshopClient,
  availableVersions,
  resolveWorkshopTarget,
  verifyWorkshopDependencies,
  workshopDependencySpec,
  type WorkshopVersionLister,
  type WorkshopView,
} from '@arcadia-eternity/pack-loader/workshop'
import { installAuthorEnvironment } from './author-environment-install.ts'
import { isRecord } from './types.ts'
import type { AuthorWorkspace } from './workspace.ts'
import { contentError } from './workspace-materials.ts'
import { defaultVersionLister } from './workshop-registry.ts'

type ClientFactory = (workspace: AuthorWorkspace) => Pick<WorkshopClient, 'refresh' | 'cached'>

const defaultClient: ClientFactory = workspace =>
  new WorkshopClient({
    sites: OFFICIAL_WORKSHOP_SITES,
    registry: OFFICIAL_REGISTRY,
    store: fileWorkshopCacheStore(join(workspace.root, '.arcadia', 'workshop')),
  })

export function authorWorkshop(
  workspace: AuthorWorkspace,
  client: ClientFactory = defaultClient,
  versions: WorkshopVersionLister = defaultVersionLister(),
) {
  let instance: ReturnType<ClientFactory> | undefined
  const open = () => (instance ??= client(workspace))
  async function view(refresh: boolean, signal?: AbortSignal): Promise<WorkshopView> {
    const workshop = open()
    if (refresh) return workshop.refresh(signal)
    return (await workshop.cached()) ?? workshop.refresh(signal)
  }
  return {
    /** Projects of the official index. With `name`, also the released versions and the dependency to declare. */
    async list(input: unknown, signal?: AbortSignal) {
      if (
        !isRecord(input) ||
        (input.refresh !== undefined && typeof input.refresh !== 'boolean') ||
        (input.name !== undefined && typeof input.name !== 'string')
      )
        throw contentError('INPUT_INVALID')
      const search = typeof input.search === 'string' ? input.search.trim().toLowerCase() : ''
      const kind =
        input.kind === 'skin' || input.kind === 'package' || input.kind === 'environment' ? input.kind : undefined
      const current = await view(input.refresh === true, signal)
      const projects = current.index.projects
        .filter(project => !kind || project.kind === kind)
        .filter(project => !input.name || project.name === input.name)
        .filter(
          project =>
            !search ||
            [project.id, project.name, project.title, project.summary, ...project.tags].some(text =>
              text.toLowerCase().includes(search),
            ),
        )
      const listed = []
      for (const project of projects) {
        const entry = {
          id: project.id,
          kind: project.kind,
          name: project.name,
          source: project.source,
          title: project.title,
          summary: project.summary,
          official: project.official,
        }
        if (!input.name) {
          listed.push(entry)
          continue
        }
        const found = availableVersions(
          current.index,
          project,
          await versions(project, signal ?? AbortSignal.timeout(60_000)),
        )
        listed.push({
          ...entry,
          versions: found.map(item => ({
            version: item.version,
            ...(item.commit && { commit: item.commit }),
            dependency: workshopDependencySpec(project, item.version),
          })),
        })
      }
      return {
        registry: current.registry,
        freshness: current.freshness,
        ...(current.checkedAt && { checkedAt: current.checkedAt }),
        ...(current.error && { error: current.error }),
        projects: listed,
      }
    },
    /** Install an exact environment version from its declared source when the index lists it and it is not revoked. */
    async installEnvironment(input: unknown, signal?: AbortSignal) {
      if (!isRecord(input) || typeof input.name !== 'string' || typeof input.version !== 'string')
        throw contentError('INPUT_INVALID')
      const current = await view(true, signal)
      const target = resolveWorkshopTarget(current, input.name, input.version)
      if (target.project.kind !== 'environment')
        throw contentError('WORKSHOP_KIND_MISMATCH', '工坊项目不是环境，请在 package.json 声明为依赖')
      const result = await installAuthorEnvironment(
        workspace,
        {
          source: {
            kind: 'npm',
            name: input.name,
            version: input.version,
            spec: workshopDependencySpec(target.project, input.version),
          },
        },
        signal,
        // Listed projects among the dependencies must come from their declared sources and not be revoked.
        { graph: packages => verifyWorkshopDependencies(current, packages) },
      )
      return { ...result, registry: target.registry }
    },
  }
}
