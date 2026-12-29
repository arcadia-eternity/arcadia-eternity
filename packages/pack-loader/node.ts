import type { ContentCatalog } from '@arcadia-eternity/battle/engine'
import * as resolver from '@arcadia-eternity/battle/pack'
import { NativePackLoader } from './src/native-loader'
export { readNpmAdmission } from './src/npm/admission'
export { matchesShippedPacks, matchesShippedRecipe } from './src/npm/shipped-packs'
export { readEmbeddedArchives, readShippedArchives, readShippedPacks } from './src/npm/embedded-packs'
export { npmProcessEnvironment, resolveNpmInvocation } from './src/npm/runner'
export { parseNpmPackOutput, type NpmPackEntry, type NpmPackFile } from './src/npm/pack-output'
export { inspectNpmProject, type NpmProjectInspection, type NpmContentManifest } from './src/npm/inspect'
export {
  prepareNpmProject,
  prepareShippedEnvironment,
  emptyNpmContentHost,
  type NpmContentHost,
  type PreparedNpmEnvironment,
} from './src/npm/prepare'
export {
  catalogMaterialDigest,
  stageCatalogProject,
  withShippedCatalogArchive,
  withShippedEnvironmentProject,
  withBundledEnvironmentProject,
} from './src/npm/official-host'
export { compileEffectModule } from './src/npm/effect-artifact'
export { sandboxEnvironmentFor } from './src/effect-environment'
export { fileWorkshopCacheStore } from './src/workshop/file-store'
export { gitVersionLister, parseTagVersions } from './src/workshop/git-versions'
export { readWorkshopLockGraph } from './src/workshop/node-lock'
export { hasExactWorkshopCoverFile, validateWorkshopCoverPixels } from './src/workshop/node-cover'
export { createWorkshopCoverThumbnail, validateWorkshopCoverThumbnail } from './src/workshop/node-cover-thumbnail'

/** Static Node resolver boundary; HTTP/browser consumers keep the native-only entry. */
export class NativeNodePackLoader<Content extends object = ContentCatalog> extends NativePackLoader<Content> {
  protected override async importNodePackResolver() {
    return resolver
  }
}

export type { PreparedPresentation } from './src/npm/resources'

export { effectDiscoveryPlugin } from './src/npm/effect-discovery'
