import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { resolve } from 'node:path'
import type { PresentationResource, PresentationManifest } from '@arcadia-eternity/schema'
import type { InstalledNpmPackage } from './inspect'
import { validatePackagePresentations } from './validate-presentation'
import { packageFile } from './inspect'

export interface PreparedPresentation {
  projectId: string
  namespace: string
  manifest: PresentationManifest
  resources: (Extract<PresentationResource, { kind: 'file' }> & { file: string; capturedSha256?: string })[]
}

/** Validate package files in place. HTTP references stay URLs; no remote request or resource cache is created. */
export async function preparePresentation(
  root: string,
  packages: readonly InstalledNpmPackage[],
): Promise<PreparedPresentation[]> {
  const output: PreparedPresentation[] = []
  validatePackagePresentations(packages)
  for (const pkg of packages) {
    if (!pkg.presentation || !pkg.manifest) continue
    const resources: PreparedPresentation['resources'] = []
    for (const resource of pkg.presentation.resources) {
      if (resource.kind === 'http') continue
      const file = packageFile(resolve(root, pkg.location), resource.source)
      const digest = createHash('sha256')
      let bytes = 0
      for await (const chunk of createReadStream(file)) {
        digest.update(chunk)
        bytes += chunk.length
        if (bytes > resource.bytes) throw new Error(`RESOURCE_INTEGRITY: ${resource.id} exceeds declared size`)
      }
      if (bytes !== resource.bytes) throw new Error(`RESOURCE_INTEGRITY: ${resource.id}`)
      resources.push({ ...resource, file, capturedSha256: digest.digest('hex') })
    }
    output.push({
      projectId: pkg.manifest.projectId,
      namespace: pkg.manifest.namespace,
      manifest: pkg.presentation,
      resources,
    })
  }
  return output
}
