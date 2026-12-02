import { lstat } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { desktopHelp as usage } from './command-discovery.ts'
import {
  parseExactPackageSpec,
  parseNamedGitCommitSpec,
  type WorkshopProject,
} from '@arcadia-eternity/pack-loader/workshop'
import { connectDesktopInstance, listDesktopInstances, type DesktopConnectionOptions } from './desktop-client.ts'

async function installSource(value: string, kind: 'pack' | 'environment') {
  // A valid npm prerelease or build tag may itself end in .tgz or .zip.
  if (parseExactPackageSpec(value) || (kind === 'environment' && parseNamedGitCommitSpec(value)))
    return { kind: 'npm' as const, spec: value }
  if (!/\.(?:tgz|zip)$/i.test(value)) throw new Error('An exact npm package version or archive is required.')
  if (kind === 'environment' && /\.zip$/i.test(value)) throw new Error('Select a .tgz environment archive.')
  const file = resolve(value)
  if (!(await lstat(file)).isFile()) throw new Error('Select a regular archive file.')
  return { kind: 'archive' as const, file }
}

export async function desktopCommand(args: string[], options: DesktopConnectionOptions = {}) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      instance: { type: 'string' },
      id: { type: 'string' },
      'new-environment': { type: 'string' },
      'allow-download': { type: 'boolean' },
      registry: { type: 'string' },
      refresh: { type: 'boolean' },
    },
  })
  const [group, operation, source] = positionals
  const newId = values['new-environment']
  if (
    newId !== undefined &&
    (values.id !== undefined ||
      operation !== 'install' ||
      !['packages', 'workshop'].includes(group) ||
      !environmentId.test(newId) ||
      newId === 'default')
  )
    throw new Error(usage)
  if (group === 'packages' && operation === 'install' && !newId && !values.id)
    throw new Error('Choose --id <environment-id> or --new-environment <new-id>.')
  if (group === 'workshop') return workshopCommand(values, positionals.slice(1), options)
  if (values.registry !== undefined || values.refresh) throw new Error(usage)
  const discovery = group === 'instances' && positionals.length === 1 && Object.keys(values).length === 0
  const installing = operation === 'install'
  if (
    !discovery &&
    ((group !== 'packages' && group !== 'environments') ||
      (installing ? positionals.length !== 3 : operation !== 'list' || positionals.length !== 2) ||
      (values.id !== undefined &&
        (!installing || !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(values.id) || values.id === 'default')) ||
      (!installing && values['allow-download']))
  )
    throw new Error(usage)
  if (discovery) return { instances: await listDesktopInstances(options) }
  const instance = await connectDesktopInstance(values.instance, options)
  const kind = group === 'packages' ? 'pack' : 'environment'
  if (!installing) {
    const result = await instance.request({ operation: 'list', kind })
    if (!Array.isArray(result[group])) throw new Error('The desktop instance returned an invalid library listing.')
    return group === 'packages'
      ? { packages: result.packages }
      : { environments: result.environments, selectedEnvironmentId: result.selectedEnvironmentId }
  }
  return instance.request({
    operation: 'install',
    kind,
    source: await installSource(source, kind),
    offline: !values['allow-download'],
    ...(values.id && { environmentId: values.id }),
    ...(values['new-environment'] && { newEnvironmentId: values['new-environment'] }),
  })
}

interface WorkshopView {
  registry: string
  freshness: 'fresh' | 'stale'
  checkedAt?: string
  error?: { code: string; message: string }
  projects: WorkshopProject[]
  revokedInstalled: unknown[]
}
const environmentId = /^[a-z0-9][a-z0-9_-]{0,79}$/

async function workshopCommand(
  values: {
    'new-environment'?: string
    instance?: string
    id?: string
    registry?: string
    refresh?: boolean
    'allow-download'?: boolean
  },
  [operation, spec, ...extra]: string[],
  options: DesktopConnectionOptions,
) {
  const registry = values.registry
  if (
    extra.length ||
    values['allow-download'] ||
    (registry !== undefined && !/^[a-z0-9][a-z0-9.-]{1,62}[a-z0-9]$/.test(registry)) ||
    (operation === 'registries' && (spec !== undefined || registry !== undefined || values.refresh)) ||
    (operation === 'list' && spec !== undefined) ||
    (operation === 'versions' && (!spec || values.refresh)) ||
    (operation !== 'install' && values.id !== undefined) ||
    (operation === 'install' &&
      (!spec ||
        values.refresh ||
        (values.id !== undefined && (!environmentId.test(values.id) || values.id === 'default')))) ||
    !['registries', 'list', 'versions', 'install'].includes(operation)
  )
    throw new Error(usage)
  const instance = await connectDesktopInstance(values.instance, options)
  const scope = registry === undefined ? {} : { registry }
  if (operation === 'registries') return instance.request({ operation: 'workshop', action: 'registries' })
  if (operation === 'versions')
    return instance.request({ operation: 'workshop', action: 'versions', ...scope, name: spec })
  if (operation === 'list') {
    const view = (await instance.request({
      operation: 'workshop',
      action: values.refresh ? 'refresh' : 'view',
      ...scope,
    })) as Partial<WorkshopView>
    if (!Array.isArray(view.projects)) throw new Error('The desktop instance returned an invalid workshop index.')
    return {
      registry: view.registry,
      freshness: view.freshness,
      checkedAt: view.checkedAt,
      ...(view.error ? { error: view.error } : {}),
      projects: view.projects.map(project => ({
        id: project.id,
        kind: project.kind,
        name: project.name,
        source: project.source,
        title: project.title,
        summary: project.summary,
        official: project.official,
      })),
      revokedInstalled: view.revokedInstalled,
    }
  }
  const at = spec.lastIndexOf('@')
  if (at <= 0) throw new Error('Specify the exact version as <name>@<version>.')
  return instance.request({
    operation: 'workshop',
    action: 'install',
    ...scope,
    name: spec.slice(0, at),
    version: spec.slice(at + 1),
    ...(values.id && { environmentId: values.id }),
    ...(values['new-environment'] && { newEnvironmentId: values['new-environment'] }),
  })
}

export async function desktopCli(args: string[]) {
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) console.log(usage)
  else console.log(JSON.stringify(await desktopCommand(args)))
}
