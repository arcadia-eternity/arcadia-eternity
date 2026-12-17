import { assembleInstallation } from './assemble'
import { readFileSync } from 'node:fs'
import { readFile, realpath } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { SandboxEnvironment } from '@arcadia-eternity/battle/sandbox/effects'
import { type ContentIndex } from '@arcadia-eternity/battle/engine'
import { nativeBuildIdentity } from '@arcadia-eternity/battle/build'
import { type prepareWorkEnvironment } from '../works/compiler'
import { digestJson, fail, freeze, type Json, type WorkHost } from '../works/model'
import { inspectNpmProject, packageFile, type NpmProjectInspection } from './inspect'
import { captureNpmProject } from './capture'
import { preparePresentation, type PreparedPresentation } from './resources'
import { compileEffectModule } from './effect-artifact'
import { readPrebuiltEffectModule } from './prebuilt-artifact'
import { installedOfficialHost, verifiedShippedBase, withShippedEnvironmentProject } from './official-host'

export interface NpmContentHost extends Omit<WorkHost<ContentIndex>, 'createContent'> {
  readonly effectModules?: SandboxEnvironment['modules']
  readonly effectIds?: readonly string[]
}
export const emptyNpmContentHost: NpmContentHost = freeze({
  build: nativeBuildIdentity,
  base: { marks: [], skills: [], species: [] },
  templates: [],
})
export interface NpmPreparationOptions {
  /** prebuilt-only never invokes the author compiler, module loader or a VM. */
  readonly effectPreparation?: 'compile' | 'prebuilt-only'
}
export type PreparedNpmEnvironment = Awaited<ReturnType<typeof prepareWorkEnvironment<ContentIndex>>> & {
  readonly installation: NpmProjectInspection
  readonly sandbox: SandboxEnvironment
  readonly verifiedShippedBase?: { digest: string; version: string }
  readonly authoring?: Awaited<ReturnType<typeof installedOfficialHost>>['authoring']
  presentationRevision: string
  presentation: PreparedPresentation[]
  assetFile(hash: string): string | undefined
  readAsset(hash: string): Uint8Array | undefined
  dispose(): Promise<void>
}

/** The default preset acquires one local package, then prepares an ordinary locked installation. */
export function prepareShippedEnvironment(root: string, dependencies?: Record<string, string>) {
  return withShippedEnvironmentProject(
    root,
    directory => prepareNpmProject(directory, emptyNpmContentHost, { policy: { profile: 'official' } }),
    dependencies,
  )
}

/** Host-only activation. The administrator admits the project; local file edits do not revoke that decision.
 * Each environment captures its package files. The caller disposes it after all its battles finish.
 * Preparation reads and validates metadata and bundles author text without evaluation.
 * The battle host chooses the executor for the immutable recipe after admission.
 */
export async function prepareNpmProject(
  directory: string,
  host: NpmContentHost,
  approval: { policy: Readonly<Record<string, Json>> },
  options: NpmPreparationOptions = {},
): Promise<Readonly<PreparedNpmEnvironment>> {
  if (options.effectPreparation !== undefined && !['compile', 'prebuilt-only'].includes(options.effectPreparation))
    fail('NPM_PREPARATION_MODE', 'effectPreparation', 'Unsupported effect preparation mode')
  if (approval.policy.profile === 'official' && options.effectPreparation === 'compile')
    fail('NPM_PREPARATION_POLICY', 'effectPreparation', 'Official hosts consume prebuilt author artifacts only')
  const preparation: NpmPreparationOptions = {
    effectPreparation:
      options.effectPreparation ?? (approval.policy.profile === 'official' ? 'prebuilt-only' : 'compile'),
  }
  const source = await realpath(directory)
  const original = await inspectNpmProject(source)
  const captured = await captureNpmProject(source, original)
  const dispose = () => captured.dispose()
  try {
    const inspected = await inspectNpmProject(captured.root)
    // Relocation only changes private npm source paths. Audit the administrator's original lockfile.
    const installation = Object.freeze({ ...inspected, lockfileDigest: original.lockfileDigest })
    const selected = await installedOfficialHost(captured.root, installation, host)
    const presentation = await preparePresentation(captured.root, selected.presentationPackages)
    return Object.freeze({
      ...(await compileInstallation(captured.root, selected.host, installation, approval.policy, preparation)),
      ...(approval.policy.profile === 'official' && {
        verifiedShippedBase: await verifiedShippedBase(captured.root, installation),
      }),
      authoring: selected.authoring,
      presentation,
      presentationRevision: await digestJson(
        presentation.map(({ projectId, namespace, manifest, resources }) => ({
          projectId,
          namespace,
          manifest,
          files: resources.map(resource => resource.capturedSha256),
        })),
      ),
      dispose,
    })
  } catch (error) {
    await dispose()
    throw error
  }
}

async function compileInstallation(
  root: string,
  host: NpmContentHost,
  installation: NpmProjectInspection,
  policyInput: Readonly<Record<string, Json>>,
  options: NpmPreparationOptions,
) {
  const assetFiles = new Map<string, string>()
  const prepared = await assembleInstallation(
    host,
    installation,
    policyInput,
    async pkg => {
      const manifest = pkg.manifest!
      if (options.effectPreparation === 'prebuilt-only' && !manifest.effectArtifact)
        fail('NPM_ARTIFACT_REQUIRED', pkg.location, 'This host requires an author-published effect artifact')
      return manifest.effectArtifact
        ? await readPrebuiltEffectModule(
            packageFile(resolve(root, pkg.location), manifest.effectArtifact),
            root,
            pkg.name,
          )
        : await compileEffectModule(packageFile(resolve(root, pkg.location), manifest.effects!), root, pkg.name)
    },
    async (pkg, hash, path) => {
      const file = packageFile(resolve(root, pkg.location), path)
      assetFiles.set(hash, file)
      return new Uint8Array(await readFile(file))
    },
  )
  return Object.freeze({
    ...prepared,
    installation,
    assetFile: (hash: string) => assetFiles.get(hash),
    readAsset: (hash: string) => {
      const file = assetFiles.get(hash)
      return file ? new Uint8Array(readFileSync(file)) : undefined
    },
  })
}
