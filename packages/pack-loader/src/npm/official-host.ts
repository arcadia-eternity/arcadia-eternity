import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { copyFile, lstat, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, resolve } from 'node:path'
import { promisify } from 'node:util'
import {
  type BehaviorDefinition,
  type ContentPrototypeData,
  type EnvironmentBuildIdentity,
} from '@arcadia-eternity/battle/engine'
import type { NpmContentHost } from './prepare'
import { packageFile, type NpmProjectInspection } from './inspect'
import { validatePrebuiltEffectModule } from './prebuilt-artifact'
import { createDraft, digestJson, fail } from '../works/model'
import { parseWithErrors, PresentationManifestSchema } from '@arcadia-eternity/schema'
import type { InstalledNpmPackage } from './inspect'
import { npmInvocation, npmProcessEnvironment } from './runner'
import { parseNpmPackOutput } from './pack-output'
import { matchesShippedPacks } from './shipped-packs'
import { readShippedPacks, readBundledPacks } from './embedded-packs'

async function readPackageJson(root: string, path: string) {
  const file = packageFile(root, path)
  const info = await lstat(file)
  if (!info.isFile() || info.size > 32 * 1024 * 1024) fail('NPM_FILE', path, 'Expected a bounded regular JSON file')
  return JSON.parse(await readFile(file, 'utf8'))
}

async function readCatalogPackage(root: string) {
  const pkg = await readPackageJson(root, 'package.json')
  const manifest = pkg.arcadia
  const metadata = await readPackageJson(root, manifest?.catalog)
  const data: ContentPrototypeData = (await readPackageJson(root, manifest.content)).data
  if (
    !metadata ||
    metadata.formatVersion !== 1 ||
    metadata.build?.formatVersion !== 1 ||
    !/^[a-f0-9]{64}$/.test(metadata.build.coreBuildId) ||
    !/^[a-f0-9]{64}$/.test(metadata.build.registryBuildId) ||
    !Array.isArray(data?.species) ||
    !Array.isArray(data?.skills) ||
    !Array.isArray(data?.marks) ||
    !Array.isArray(metadata.templates) ||
    !Array.isArray(metadata.effectIds) ||
    metadata.effectIds.some((id: unknown) => typeof id !== 'string')
  )
    fail('NPM_BASE_HOST_INVALID', root, 'Incompatible catalog package artifact')
  const artifact = validatePrebuiltEffectModule(await readPackageJson(root, manifest.effectArtifact), pkg.name)
  const presentation = manifest.presentation ? await readPackageJson(root, manifest.presentation) : undefined
  return {
    build: metadata.build as EnvironmentBuildIdentity,
    data,
    templates: metadata.templates as BehaviorDefinition[],
    effectIds: metadata.effectIds as string[],
    effectModules: [{ artifact, namespace: '', role: 'catalog' as const }],
    presentation: presentation ? parseWithErrors(PresentationManifestSchema, presentation) : undefined,
    effectMarkRelations: metadata.effectMarkRelations ?? {},
  }
}

export async function withShippedEnvironmentProject<T>(
  root: string,
  use: (directory: string) => Promise<T>,
  dependencies?: Record<string, string>,
) {
  const directory = await mkdtemp(resolve(tmpdir(), 'arcadia-default-environment-'))
  try {
    return await use(await stageCatalogProject(directory, root, dependencies))
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

/** Make the bundled content available to the same installer as any local npm archive. */
export function withShippedCatalogArchive<T>(
  root: string,
  npmCli: string | undefined,
  use: (file: string) => Promise<T>,
) {
  return withShippedEnvironmentProject(root, async project => {
    const { dependencies } = await readPackageJson(project, 'package.json')
    const name = Object.keys(dependencies)[0]!
    const npm = npmInvocation(
      [
        'pack',
        '--json',
        '--ignore-scripts',
        '--offline',
        '--cache',
        resolve(project, '.npm-cache'),
        '--pack-destination',
        project,
      ],
      { cli: npmCli },
    )
    const { stdout } = await promisify(execFile)(npm.file, npm.args, {
      cwd: resolve(project, 'node_modules', name),
      env: npmProcessEnvironment(
        process.versions.electron ? { ...process.env, ELECTRON_RUN_AS_NODE: '1' } : process.env,
        true,
      ),
      timeout: 60_000,
    })
    const [{ filename }] = parseNpmPackOutput(stdout)
    if (typeof filename !== 'string' || filename !== basename(filename) || !filename.endsWith('.tgz'))
      fail('NPM_FILE', name, 'Invalid npm archive filename')
    return use(packageFile(project, filename))
  })
}

async function catalogMaterials(root: string) {
  const { name, version, arcadia, arcadiaEternityPack, arcadiaDisplayName, engines } = await readPackageJson(
    root,
    'package.json',
  )
  if (!/^(?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*$/.test(name) || !arcadia?.catalog)
    fail('NPM_METADATA', root, 'Expected a compiled catalog package with a valid npm name')
  const presentation = parseWithErrors(PresentationManifestSchema, await readPackageJson(root, arcadia.presentation))
  const paths = new Set<string>([
    arcadiaEternityPack,
    arcadia.content,
    arcadia.presentation,
    arcadia.effectArtifact,
    arcadia.catalog,
    ...presentation.resources.filter(resource => resource.kind === 'file').map(resource => resource.source),
  ])
  const manifest = {
    name,
    version,
    arcadia,
    arcadiaEternityPack,
    ...(arcadiaDisplayName !== undefined && { arcadiaDisplayName }),
    ...(engines ? { engines } : {}),
  }
  return { manifest, paths: [...paths].sort() }
}

/** Identity of the files staged for play, independent of npm packaging and development metadata. */
export async function catalogMaterialDigest(root: string) {
  const { manifest, paths } = await catalogMaterials(root)
  const files = []
  for (const path of paths) {
    const file = packageFile(root, path)
    if (!(await lstat(file)).isFile()) fail('NPM_FILE', path, 'Expected an ordinary catalog material')
    files.push([
      path,
      createHash('sha256')
        .update(await readFile(file))
        .digest('hex'),
    ])
  }
  return digestJson({ manifest, files })
}

export async function verifiedShippedBase(root: string, installation: NpmProjectInspection) {
  const base = installation.packages.find(pkg => pkg.officialHost)
  if (!base || installation.packages.length === 1) return
  const dependencies = Object.fromEntries(installation.packages.map(pkg => [pkg.name, pkg.version]))
  if (Object.keys(dependencies).length !== installation.packages.length || !matchesShippedPacks(dependencies)) return
  for (const pin of await readShippedPacks(dependencies)) {
    const pkg = installation.packages.find(entry => entry.name === pin.name)
    if (
      !pkg?.manifest ||
      pkg.location !== `node_modules/${pin.name}` ||
      pkg.integrity !== pin.integrity ||
      pkg.resolved !== pin.resolved
    )
      return
    for (const [path, bytes] of pin.files) {
      const expected =
        path === 'package.json' ? Buffer.from(JSON.stringify(JSON.parse(Buffer.from(bytes).toString()))) : bytes
      if (!(await readFile(packageFile(resolve(root, pkg.location), path))).equals(expected)) return
    }
  }
  return { digest: await catalogMaterialDigest(resolve(root, base.location)), version: base.version }
}

/** Stage the already acquired package as an explicit, relocatable npm project. */
export async function stageCatalogProject(directory: string, root: string, dependencies?: Record<string, string>) {
  const packs = dependencies && Object.keys(dependencies).length > 1 ? await readShippedPacks(dependencies) : []
  return stagePacks(directory, root, packs, dependencies)
}

/** Build-only entry for a declared subset of the host's integrity-checked archives. */
export async function withBundledEnvironmentProject<T>(
  root: string,
  pins: Parameters<typeof readBundledPacks>[0],
  use: (directory: string) => Promise<T>,
) {
  const packs = await readBundledPacks(pins)
  const directory = await mkdtemp(resolve(tmpdir(), 'arcadia-bundled-environment-'))
  try {
    return await use(await stagePacks(directory, root, packs))
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

async function stagePacks(
  directory: string,
  root: string,
  packs: Awaited<ReturnType<typeof readBundledPacks>>,
  dependencies?: Record<string, string>,
) {
  const { manifest, paths } = await catalogMaterials(root)
  const { name, version } = manifest
  const location = `node_modules/${name}`
  const target = packageFile(directory, 'catalog-project')
  const installed = resolve(target, location)
  for (const path of paths) {
    const input = packageFile(root, path)
    if (!(await lstat(input)).isFile()) fail('NPM_FILE', path, 'Expected an ordinary catalog material')
    const output = packageFile(installed, path)
    await mkdir(dirname(output), { recursive: true })
    await copyFile(input, output)
  }
  const project = {
    name: 'arcadia-default-environment',
    version: '1.0.0',
    private: true,
    dependencies: { [name]: version } as Record<string, string>,
  }
  const packages: Record<string, unknown> = { '': project, [location]: { name, version } }
  if (packs.length) {
    if (dependencies && dependencies[name] !== version) throw Error('SHIPPED_BASE_MISMATCH')
    for (const pack of packs) {
      if (Object.hasOwn(project.dependencies, pack.name)) throw Error('SHIPPED_DEPENDENCY_MISMATCH')
      const { name, version, resolved, integrity } = pack
      project.dependencies[name] = version
      const location = `node_modules/${name}`
      packages[location] = { name, version, resolved, integrity, dependencies: pack.dependencies }
      for (const [path, bytes] of pack.files) {
        const output = packageFile(resolve(target, location), path)
        await mkdir(dirname(output), { recursive: true })
        await writeFile(output, bytes)
      }
    }
  }
  await Promise.all([
    writeFile(resolve(installed, 'package.json'), JSON.stringify(manifest)),
    writeFile(resolve(target, 'package.json'), JSON.stringify(project)),
    writeFile(
      resolve(target, 'package-lock.json'),
      JSON.stringify({
        name: project.name,
        version: project.version,
        lockfileVersion: 3,
        packages,
      }),
    ),
  ])
  return target
}

/** Bridge the existing global official IDs into the ordinary npm preparation path.
 * The selected installation owns the version. Never resolve a workspace/global base
 * or import executable package modules while preparing content.
 */
export async function installedOfficialHost(root: string, installation: NpmProjectInspection, host: NpmContentHost) {
  const packages = installation.packages.filter(pkg => pkg.officialHost)
  if (!packages.length) return { host, presentationPackages: installation.packages, authoring: undefined }
  if (packages.length !== 1) fail('CONTENT_VERSION_CONFLICT', 'base', 'Official base must have one installed version')
  const pkg = packages[0]!
  const metadata = await readCatalogPackage(resolve(root, pkg.location))
  const { build, templates, effectIds, effectMarkRelations } = metadata
  const authoring = { build, templates, effectIds, effectMarkRelations }
  let presentationPackages = installation.packages
  if (metadata.presentation) {
    const draft = createDraft('official-catalog', 'Official catalog')
    draft.data = {
      species: [...metadata.data.species] as typeof draft.data.species,
      skills: [...metadata.data.skills] as typeof draft.data.skills,
      marks: [...metadata.data.marks] as typeof draft.data.marks,
      elements: metadata.data.elements as typeof draft.data.elements,
      natures: metadata.data.natures as typeof draft.data.natures,
      enhancements: metadata.data.enhancements as typeof draft.data.enhancements,
      behaviors: [],
    }
    const presentationPackage: InstalledNpmPackage = {
      ...pkg,
      manifest: { formatVersion: 1, projectId: 'base', namespace: '', content: pkg.officialHost!, assets: {} },
      draft,
      presentation: metadata.presentation,
    }
    presentationPackages = installation.packages.map(entry => (entry === pkg ? presentationPackage : entry))
  }
  const populated = host.base.species.length || host.base.skills.length || host.base.marks.length
  if (populated) {
    if (host.build.registryBuildId !== metadata.build.registryBuildId)
      fail('NPM_BASE_HOST_CONFLICT', pkg.location, 'Installed official base differs from the host catalog')
    return { host, presentationPackages, authoring }
  }
  return {
    presentationPackages,
    authoring,
    host: {
      ...host,
      build: metadata.build,
      base: metadata.data,
      templates: [...host.templates, ...metadata.templates],
      effectIds: [...(host.effectIds ?? []), ...metadata.effectIds],
      effectModules: [...(host.effectModules ?? []), ...metadata.effectModules],
    } satisfies NpmContentHost,
  }
}
