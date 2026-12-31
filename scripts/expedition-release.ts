import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { environmentDigest } from '@arcadia-eternity/battle/sandbox/effects'
import {
  withBundledEnvironmentProject,
  prepareNpmProject,
  emptyNpmContentHost,
} from '@arcadia-eternity/pack-loader/node'
import recipe from '../packages/expedition/standard-packages.ts'

export const withExpeditionProject = <T>(run: (directory: string) => Promise<T>) =>
  withBundledEnvironmentProject(fileURLToPath(new URL('../packs/base', import.meta.url)), recipe.extensions, run)

// Only the host's checked-out base and integrity-verified shipped archives enter
// this build. Never accept source text from an installed environment or a save.
export async function readCommunityGroups(root: string): Promise<unknown> {
  const groups: Record<string, unknown> = {}
  for (const namespace of ['seven-purgatories-community', 'phantom-knights-community', 'star-shadow-community']) {
    const file = resolve(root, 'node_modules/@arcadia-eternity', namespace, 'dist/content-groups.json')
    groups[namespace] = JSON.parse(await readFile(file, 'utf8'))
  }
  return groups
}

export async function expeditionRelease() {
  return withExpeditionProject(async root => {
    const env = await prepareNpmProject(
      root,
      emptyNpmContentHost,
      { policy: { profile: 'self-hosted' } },
      { effectPreparation: 'prebuilt-only' },
    )
    try {
      const pins = [recipe.base, ...recipe.extensions]
      if (
        env.installation.packages.length !== pins.length ||
        !pins.every(pin => env.installation.packages.some(p => p.name === pin.name && p.version === pin.version))
      )
        throw Error('Expedition package mismatch')
      const hashes = new Set<string>()
      const media: Readonly<Record<string, string | null>> = recipe.media
      for (const pkg of env.presentation) {
        for (const asset of pkg.manifest.resources ?? []) {
          if (!/\.swf(?:$|\?)/i.test(asset.source)) continue
          const hash = asset.sha256 ?? media[pkg.namespace + ':' + asset.id]
          if (!hash) throw Error('Missing movie digest: ' + asset.id)
          hashes.add(hash)
        }
      }
      const modules = env.sandbox.modules.map(({ artifact }) => {
        // The closed ESM artifacts use a global SDK in QuickJS. Statically bind
        // that one namespace in module scope, leaving the host global untouched.
        const source =
          "import * as __arcadiaSdk from '@arcadia-eternity/battle/authoring'\nconst globalThis={sdk:__arcadiaSdk}\n" +
          artifact.source
        return { id: artifact.packageId, source }
      })
      if (modules.length !== pins.length || !pins.every(pin => modules.some(m => m.id === pin.name)))
        throw Error('Missing expedition factories')
      return {
        digest: environmentDigest(env.sandbox),
        modules,
        swfs: [...hashes].sort(),
        communityGroups: await readCommunityGroups(root),
      }
    } finally {
      await env.dispose()
    }
  })
}
