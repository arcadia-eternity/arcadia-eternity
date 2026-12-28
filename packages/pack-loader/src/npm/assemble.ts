import {
  codeEffectDefinition,
  createContentIndex,
  normalizeBehaviorDefinitions,
  type ContentIndex,
} from '@arcadia-eternity/battle/engine'
import type { EffectModuleArtifact, SandboxEnvironment } from '@arcadia-eternity/battle/sandbox/effects'
import { compileRelease, prepareWorkEnvironment } from '../works/compiler'
import { captureHost } from '../works/captured-host'
import { cloneJson, digestJson, fail, runtimeId, type Json, type WorkHost, type WorkRelease } from '../works/model'
import { bindEffectEnvironment } from '../effect-environment'
import type { InstalledNpmPackage, NpmProjectInspection } from './inspect'
import type { NpmContentHost } from './prepare'

export function installationDigest(packages: readonly InstalledNpmPackage[]) {
  return digestJson(
    packages.map(
      ({
        integrity: _integrity,
        resolved: _resolved,
        dependencyRanges: _ranges,
        displayName: _displayName,
        presentation,
        ...pkg
      }) => ({
        ...pkg,
        ...(!pkg.officialHost && presentation && { presentation }),
      }),
    ),
  )
}

export function installationPresentationDigest(packages: readonly InstalledNpmPackage[]) {
  return digestJson(
    packages.flatMap(pkg =>
      pkg.presentation
        ? [
            {
              projectId: pkg.manifest?.projectId ?? 'base',
              namespace: pkg.manifest?.namespace ?? '',
              manifest: pkg.presentation,
              files: pkg.presentation.resources.filter(row => row.kind === 'file').map(row => row.sha256),
            },
          ]
        : [],
    ),
  )
}

export async function assembleInstallation(
  host: NpmContentHost,
  installation: Pick<NpmProjectInspection, 'packages' | 'digest'> & {
    members: readonly { name: string; dependencies: string[] }[]
  },
  policyInput: Readonly<Record<string, Json>>,
  readEffect: (pkg: InstalledNpmPackage) => Promise<EffectModuleArtifact>,
  readAsset: (pkg: InstalledNpmPackage, hash: string, path: string) => Promise<Uint8Array>,
  checkpoint?: () => Promise<void>,
) {
  // Admission controls preparation and execution. The same package selection
  // retains its material identity when a different host admits it.
  const { profile: _profile, ...policy } = cloneJson(policyInput)
  const contentPackages = installation.packages.filter(pkg => pkg.manifest)
  if (!contentPackages.length && !installation.packages.some(pkg => pkg.officialHost))
    fail('NPM_CONTENT_MISSING', 'dependencies', 'No installed Arcadia content packages')
  // A content attachment already identifies the effect and its source kind. Do not ask
  // authors to repeat those declarations in package.json; the actual code is checked
  // when the battle Worker initializes the module with its canonical mark prototypes.
  const byProject = new Map(contentPackages.map(pkg => [pkg.manifest!.projectId, pkg]))
  const codeUses = new Map(contentPackages.map(pkg => [pkg.location, new Map<string, 'skill' | 'petMark'>()]))
  for (const consumer of contentPackages)
    for (const [collection, sourceKind] of [
      ['skills', 'skill'],
      ['marks', 'petMark'],
    ] as const)
      for (const record of consumer.draft!.data[collection])
        for (const use of Array.isArray(record.behaviors) ? record.behaviors : []) {
          if (!use || typeof use !== 'object' || Array.isArray(use)) continue
          const reference = use.definitionId
          if (!reference || typeof reference !== 'object' || Array.isArray(reference)) continue
          const ref = reference.$ref
          if (!ref || typeof ref !== 'object' || Array.isArray(ref) || ref.kind !== 'behavior') continue
          const provider = typeof ref.projectId === 'string' ? byProject.get(ref.projectId) : undefined
          if ((!provider?.manifest!.effects && !provider?.manifest!.effectArtifact) || typeof ref.id !== 'string')
            continue
          if (provider.draft!.data.behaviors.some(definition => definition.id === ref.id)) continue
          runtimeId(provider.manifest!.namespace, ref.id)
          const uses = codeUses.get(provider.location)!
          if (uses.has(ref.id) && uses.get(ref.id) !== sourceKind)
            fail('NPM_EXPORT', ref.id, 'The same effect cannot serve both skill and petMark attachments')
          uses.set(ref.id, sourceKind)
        }
  const build = Object.freeze({
    ...host.build,
    registryBuildId: await digestJson({
      host: host.build.registryBuildId,
      installation: installation.digest,
    }),
  })
  const artifacts: SandboxEnvironment['modules'][number][] = [...(host.effectModules ?? [])]
  if (checkpoint) await checkpoint()
  for (const pkg of contentPackages) {
    const manifest = pkg.manifest!
    if (!manifest.effects && !manifest.effectArtifact) continue
    // Published artifacts are canonical for every consumer, including clients that
    // also have a compiler. A declared artifact never silently falls back to source.
    const artifact = await readEffect(pkg)
    artifacts.push({ artifact, namespace: manifest.namespace, role: 'behaviors' })
    if (checkpoint) await checkpoint()
  }
  const effectIds = host.effectIds?.slice()
  const combinedHost: WorkHost<ContentIndex> = captureHost({
    ...host,
    build,
    allowedExports: [
      ...(host.allowedExports ??
        normalizeBehaviorDefinitions([...host.templates, ...(host.base.behaviors ?? [])]).map(
          def => def.implementation.exportId,
        )),
      ...contentPackages.flatMap(pkg =>
        [...codeUses.get(pkg.location)!.keys(), ...pkg.draft!.data.behaviors.map(definition => definition.id)].map(id =>
          runtimeId(pkg.manifest!.namespace, id),
        ),
      ),
    ],
    createContent: (data, revision) =>
      createContentIndex(data, revision, { templates: combinedHost.templates, effectIds }),
  })
  if (checkpoint) await checkpoint()
  const byName = new Map(contentPackages.map(pkg => [pkg.name, pkg]))
  const dependenciesByName = new Map(installation.members.map(member => [member.name, member.dependencies]))
  const releases = new Map<string, WorkRelease>(),
    visiting = new Set<string>()
  async function compile(pkg: InstalledNpmPackage): Promise<WorkRelease> {
    const existing = releases.get(pkg.location)
    if (existing) return existing
    if (visiting.has(pkg.location)) fail('DEPENDENCY_CYCLE', pkg.location, 'Content packages form a registration cycle')
    visiting.add(pkg.location)
    const dependencies: WorkRelease[] = []
    for (const name of dependenciesByName.get(pkg.name)!) {
      const provider = byName.get(name)
      // The official base is already part of the host.
      if (provider) dependencies.push(await compile(provider))
    }
    const draft = cloneJson(pkg.draft!),
      manifest = pkg.manifest!
    for (const [id, sourceKind] of codeUses.get(pkg.location)!) {
      draft.data.behaviors.push({
        ...codeEffectDefinition({ id: runtimeId(manifest.namespace, id), sourceKind }),
        id,
      })
      draft.requirements.push({
        exportId: runtimeId(manifest.namespace, id),
        registryBuildId: build.registryBuildId,
      })
    }
    draft.dependencies = dependencies.map(dep => ({
      projectId: dep.project.id,
      version: dep.releaseVersion,
      digest: dep.digest,
    }))
    const blobs: Record<string, Uint8Array> = {}
    for (const [hash, file] of Object.entries(manifest.assets)) {
      blobs[hash] = await readAsset(pkg, hash, file)
    }
    const release = await compileRelease(draft, pkg.version, combinedHost, [...releases.values()], blobs)
    visiting.delete(pkg.location)
    releases.set(pkg.location, release)
    if (checkpoint) await checkpoint()
    return release
  }
  for (const pkg of contentPackages) await compile(pkg)
  const prepared = await prepareWorkEnvironment(
    combinedHost,
    [...releases.values()],
    [],
    { ...policy, npmInstallation: installation.digest },
    checkpoint,
  )
  if (checkpoint) await checkpoint()
  const sandbox = await bindEffectEnvironment(
    prepared.content,
    { ...prepared.data, behaviors: [...combinedHost.templates, ...(prepared.data.behaviors ?? [])] },
    prepared.revision,
    artifacts,
  )
  return { ...prepared, sandbox }
}
