import { lstat, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { Readable } from 'node:stream'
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
import { tarFiles } from './managed-sources.ts'
import { errorMessage, isRecord } from './types.ts'
import { contentError } from './workspace-materials.ts'

const exec = promisify(execFile)
const installScripts = ['preinstall', 'install', 'postinstall']
// npm prepares Git dependencies: any of these makes it install devDependencies and build before packing.
const gitPrepareScripts = [...installScripts, 'prepare', 'prepack', 'build']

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

/** Reviewed declarations: `registry.json` names the registry, `projects/<id>.json` declares each project. */
export async function loadRegistrySource(directory: string): Promise<RegistrySource> {
  const config = await readJsonFile(join(directory, 'registry.json'))
  if (!isRecord(config) || typeof config.registry !== 'string' || !registryIdPattern.test(config.registry))
    throw contentError('WORKSHOP_REGISTRY_INVALID', 'registry.json needs a registry ID')
  const projects: WorkshopProject[] = []
  for (const name of (await readdir(join(directory, 'projects'))).sort()) {
    if (!name.endsWith('.json')) continue
    let project: WorkshopProject
    try {
      project = parseProject(
        { official: false, featured: false, ...((await readJsonFile(join(directory, 'projects', name))) as object) },
        `projects/${name}`,
      )
    } catch (error) {
      throw contentError('WORKSHOP_DECLARATION_INVALID', errorMessage(error))
    }
    if (basename(name, '.json') !== project.id)
      throw contentError('WORKSHOP_DECLARATION_INVALID', `projects/${name}: file name must equal id`)
    projects.push(project)
  }
  for (const key of ['id', 'name'] as const)
    if (new Set(projects.map(project => project[key])).size !== projects.length)
      throw contentError('WORKSHOP_DECLARATION_DUPLICATE', key)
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
      const files = await tarFiles(Readable.from([await readFile(join(directory, archive))]), {
        signal,
        maxBytes: 256 * 1024 * 1024,
        maxFiles: 50_000,
        timeoutMs: 120_000,
      })
      const manifest = files.find(file => file.name === 'package/package.json')
      if (!manifest) throw contentError('WORKSHOP_RELEASE_INVALID', 'package.json is missing')
      return JSON.parse(manifest.bytes.toString('utf8'))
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
  if (project.kind === 'package') {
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
