import { SkinDependenciesSchema } from '@arcadia-eternity/schema'
import { readStandaloneSkin, validateSkinRelease } from './skin-project.ts'
import { lstat, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, posix } from 'node:path'
import { execFile } from 'node:child_process'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { promisify } from 'node:util'
import {
  WORKSHOP_SPEC,
  isDependencySpec,
  npmVersionLister,
  parseIndex,
  parseProject,
  parseRevocation,
  registryIdPattern,
  type WorkshopIndex,
  type WorkshopProject,
  type WorkshopVersionLister,
} from '@arcadia-eternity/pack-loader/workshop'
import { gitVersionLister, resolveNpmInvocation } from '@arcadia-eternity/pack-loader/node'
import { tarFileMap } from './managed-sources.ts'
import { errorMessage, isRecord } from './types.ts'
import { contentError } from './workspace-materials.ts'

const exec = promisify(execFile)
const installScripts = ['preinstall', 'install', 'postinstall']
// npm prepares Git dependencies: any of these makes it install devDependencies and build before packing.
const gitPrepareScripts = [...installScripts, 'prepare', 'prepack', 'build']
const projectGroups = { package: 'packages', environment: 'environments', skin: 'skins' } as const
const groupNames = new Set<string>(Object.values(projectGroups))

/** Repository path for a validated declaration submitted to the official registry. */
export function workshopDeclarationFile({ kind, id }: Pick<WorkshopProject, 'kind' | 'id'>): string {
  return `projects/${projectGroups[kind]}/${id}.json`
}

export interface RegistrySource {
  registry: string
  projects: WorkshopProject[]
  revocations: WorkshopIndex['revocations']
}

async function readJsonFile(file: string, maxBytes = 1024 * 1024): Promise<unknown> {
  const info = await lstat(file)
  if (!info.isFile() || info.size > maxBytes) throw contentError('WORKSPACE_FILE_INVALID', file)
  return JSON.parse(await readFile(file, 'utf8'))
}

async function registryProjectFiles(directory: string) {
  const root = join(directory, 'projects')
  const invalidEntry = (file: string) => contentError('WORKSHOP_DECLARATION_INVALID', `${file}: unexpected entry`)
  if (!(await lstat(root)).isDirectory()) throw invalidEntry('projects')
  const files: string[] = []
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const path = `projects/${entry.name}`
    const group = entry.name.toLowerCase()
    if (groupNames.has(group)) {
      if (entry.name !== group || !entry.isDirectory()) throw invalidEntry(path)
      for (const child of await readdir(join(directory, path), { withFileTypes: true })) {
        const file = `${path}/${child.name}`
        if (!child.isFile() || !child.name.endsWith('.json')) throw invalidEntry(file)
        files.push(file)
      }
    } else {
      if (!entry.isFile() || (/\.json$/i.test(entry.name) && !entry.name.endsWith('.json'))) throw invalidEntry(path)
      if (entry.name.endsWith('.json')) files.push(path)
    }
  }
  // Preserve the flat reader's lexicographic filename order across project kinds.
  return files.sort((left, right) => {
    const a = posix.basename(left)
    const b = posix.basename(right)
    return a < b ? -1 : a > b ? 1 : 0
  })
}

/** Read grouped official declarations and legacy flat declarations from a registry checkout. */
export async function loadRegistrySource(directory: string): Promise<RegistrySource> {
  const config = await readJsonFile(join(directory, 'registry.json'))
  if (!isRecord(config) || typeof config.registry !== 'string' || !registryIdPattern.test(config.registry))
    throw contentError('WORKSHOP_REGISTRY_INVALID', 'registry.json needs a registry ID')
  const projects: WorkshopProject[] = []
  const seen = { id: new Map<string, string>(), name: new Map<string, string>() }
  for (const file of await registryProjectFiles(directory)) {
    let project: WorkshopProject
    try {
      project = parseProject(
        { official: false, featured: false, ...((await readJsonFile(join(directory, file))) as object) },
        file,
      )
    } catch (error) {
      throw contentError('WORKSHOP_DECLARATION_INVALID', `${file}: ${errorMessage(error)}`)
    }
    if (posix.basename(file, '.json') !== project.id)
      throw contentError('WORKSHOP_DECLARATION_INVALID', `${file}: file name must equal id`)
    const canonical = workshopDeclarationFile(project)
    if (posix.dirname(file) !== 'projects' && file !== canonical)
      throw contentError('WORKSHOP_DECLARATION_INVALID', `${file}: kind ${project.kind} belongs at ${canonical}`)
    for (const key of ['id', 'name'] as const) {
      const previous = seen[key].get(project[key])
      if (previous)
        throw contentError('WORKSHOP_DECLARATION_DUPLICATE', `${key} ${project[key]}: ${previous} and ${file}`)
      seen[key].set(project[key], file)
    }
    projects.push(project)
  }
  const raw = await readJsonFile(join(directory, 'revocations.json')).catch(error => {
    if (error?.code === 'ENOENT') return []
    throw error
  })
  if (!Array.isArray(raw)) throw contentError('WORKSHOP_DECLARATION_INVALID', 'revocations.json')
  return {
    registry: config.registry,
    projects,
    revocations: raw.map((item, index) => parseRevocation(item, `revocations.${index}`)),
  }
}

/** Write the static site: `index.json` with every declaration and revocation. */
export async function buildRegistrySite(source: RegistrySource, output: string, now = Date.now()) {
  const index = parseIndex({
    type: 'index',
    spec: WORKSHOP_SPEC,
    registry: source.registry,
    generatedAt: new Date(now).toISOString(),
    projects: source.projects,
    revocations: source.revocations,
  })
  await rm(output, { recursive: true, force: true })
  await mkdir(output, { recursive: true })
  await writeFile(join(output, 'index.json'), JSON.stringify(index))
  await writeFile(join(output, '.nojekyll'), '')
  return index
}

export interface ReleaseDiagnostic {
  version: string
  code: string
  message: string
}
export interface CheckResult {
  project: string
  verified: string[]
  diagnostics: ReleaseDiagnostic[]
}

/** Read an installed-form release with npm, without lifecycle scripts, and return its manifest. */
export type ReleaseManifestReader = (project: WorkshopProject, version: string, signal: AbortSignal) => Promise<unknown>

/** `npm pack` of the declared source fetches exactly what hosts install; Git sources need Git on the host. */
export function npmReleaseReader(registry = 'https://registry.npmjs.org/'): ReleaseManifestReader {
  return async (project, version, signal) => {
    const directory = await mkdtemp(join(tmpdir(), 'arcadia-registry-'))
    try {
      const spec =
        project.source.type === 'git' ? `git+${project.source.url}.git#semver:${version}` : `${project.name}@${version}`
      const npm = await resolveNpmInvocation([
        'pack',
        '--ignore-scripts',
        '--json',
        '--pack-destination',
        directory,
        '--registry',
        registry,
        '--',
        spec,
      ])
      await exec(npm.file, npm.args, {
        cwd: directory,
        signal,
        env: {
          ...process.env,
          ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
          npm_config_allow_git: 'all',
          npm_config_allow_remote: 'all',
          npm_config_ignore_scripts: 'true',
        },
        maxBuffer: 8 * 1024 * 1024,
        timeout: 120_000,
        windowsHide: true,
      })
      const archive = (await readdir(directory)).find(file => file.endsWith('.tgz'))
      if (!archive) throw contentError('WORKSHOP_RELEASE_MISSING')
      const files = await tarFileMap(join(directory, archive), {
        signal,
        maxBytes: 256 * 1024 * 1024,
        maxFiles: 50_000,
        timeoutMs: 120_000,
      })
      const manifest = files.get('package/package.json')
      if (!manifest) throw contentError('WORKSHOP_RELEASE_INVALID', 'package.json is missing')
      const metadata = JSON.parse(manifest.toString('utf8'))
      if (metadata.arcadiaSkins !== undefined) {
        await validateSkinRelease(files, metadata, { name: project.name, version })
      }
      if (metadata.arcadiaSkinDependencies !== undefined) {
        for (const [name, spec] of Object.entries(SkinDependenciesSchema.parse(metadata.arcadiaSkinDependencies))) {
          if (!spec.startsWith('file:')) continue
          const candidate = files.get('package/' + spec.slice(5))
          if (!candidate) throw contentError('WORKSHOP_RELEASE_INVALID', 'Missing skin dependency: ' + name)
          await readStandaloneSkin(candidate, name, signal)
        }
      }
      return metadata
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  }
}

/** Rules every listed release follows; hosts apply the same declaration rules again when they install. */
export function checkReleaseManifest(
  project: Pick<WorkshopProject, 'kind' | 'name' | 'source'>,
  version: string,
  manifest: unknown,
) {
  if (!isRecord(manifest) || manifest.name !== project.name || manifest.version !== version)
    throw contentError('SOURCE_PACKAGE_IDENTITY_MISMATCH', 'package.json name or version differs from the release')
  const scripts = isRecord(manifest.scripts) ? manifest.scripts : {}
  if ((project.source.type === 'git' ? gitPrepareScripts : installScripts).some(name => name in scripts))
    throw contentError(
      'WORKSHOP_LIFECYCLE_SCRIPT',
      project.source.type === 'git'
        ? 'Release commits cannot declare install or build scripts'
        : 'Releases cannot declare install scripts',
    )
  if (manifest.arcadiaSkins !== undefined && manifest.arcadiaSkins !== 'skins.json')
    throw contentError('WORKSHOP_KIND_MISMATCH')
  if (
    manifest.arcadiaSkinDependencies !== undefined &&
    (project.kind !== 'environment' || !SkinDependenciesSchema.safeParse(manifest.arcadiaSkinDependencies).success)
  )
    throw contentError('WORKSHOP_DEPENDENCY_INVALID', 'Invalid arcadiaSkinDependencies')
  if (project.kind === 'skin') {
    if (
      manifest.arcadiaSkins !== 'skins.json' ||
      manifest.arcadia !== undefined ||
      manifest.arcadiaEnvironment !== undefined
    )
      throw contentError('WORKSHOP_KIND_MISMATCH', 'Skin packages require arcadiaSkins: skins.json')
  } else if (project.kind === 'package') {
    if (!isRecord(manifest.arcadia) || manifest.arcadiaEnvironment !== undefined)
      throw contentError('WORKSHOP_KIND_MISMATCH', 'Content packages need an arcadia declaration')
    if (manifest.arcadia.effects && !manifest.arcadia.effectArtifact)
      throw contentError('WORKSHOP_EFFECT_ARTIFACT_REQUIRED', 'Publish prebuilt effects with the release command')
  } else if (!isRecord(manifest.arcadiaEnvironment) || manifest.arcadia !== undefined)
    throw contentError('WORKSHOP_KIND_MISMATCH', 'Environment packages need an arcadiaEnvironment declaration')
  for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
    const specs = isRecord(manifest[field]) ? manifest[field] : {}
    for (const [name, spec] of Object.entries(specs))
      if (!isDependencySpec(spec))
        throw contentError(
          'WORKSHOP_DEPENDENCY_INVALID',
          `${name}: use an npm range, a Git URL with #semver: or an HTTPS archive`,
        )
  }
}

/** Pull-request check: the latest versions of a declaration must be installable releases of the declared kind. */
export async function checkRegistryProject(
  project: WorkshopProject,
  options: { versions: WorkshopVersionLister; read: ReleaseManifestReader; signal?: AbortSignal; maxVersions?: number },
): Promise<CheckResult> {
  const signal = options.signal ?? AbortSignal.timeout(10 * 60_000)
  const diagnostics: ReleaseDiagnostic[] = []
  const verified: string[] = []
  let versions: string[] = []
  try {
    versions = (await options.versions(project, signal)).slice(0, options.maxVersions ?? 3).map(item => item.version)
  } catch (error) {
    diagnostics.push({
      version: '*',
      code: (error as { code?: string }).code ?? 'WORKSHOP_SOURCE_FAILED',
      message: errorMessage(error),
    })
  }
  if (!versions.length && !diagnostics.length)
    diagnostics.push({ version: '*', code: 'WORKSHOP_RELEASE_MISSING', message: 'No released version found' })
  for (const version of versions)
    try {
      checkReleaseManifest(project, version, await options.read(project, version, signal))
      verified.push(version)
    } catch (error) {
      signal.throwIfAborted()
      diagnostics.push({
        version,
        code: (error as { code?: string }).code ?? 'WORKSHOP_RELEASE_INVALID',
        message: errorMessage(error),
      })
    }
  return { project: project.id, verified, diagnostics }
}

export const defaultVersionLister = (registry?: string): WorkshopVersionLister => {
  const npm = npmVersionLister(registry)
  const git = gitVersionLister()
  return (project, signal) => (project.source.type === 'git' ? git : npm)(project, signal)
}

export async function checkRegistrySource(
  source: RegistrySource,
  options: { versions: WorkshopVersionLister; read: ReleaseManifestReader; projects?: string[]; signal?: AbortSignal },
) {
  for (const id of options.projects ?? [])
    if (!source.projects.some(project => project.id === id)) throw contentError('WORKSHOP_PROJECT_UNKNOWN', id)
  const results: CheckResult[] = []
  for (const project of source.projects)
    if (!options.projects || options.projects.includes(project.id))
      results.push(await checkRegistryProject(project, options))
  return results
}
