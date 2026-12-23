import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readNatureCatalog } from '@arcadia-eternity/const'
import type { BattlePolicy } from '@arcadia-eternity/battle/engine'
import type { HostBattleInput } from '@arcadia-eternity/battle/host'
import { environmentDigest, prepareSandboxContent, type BundledEffects } from '@arcadia-eternity/battle/sandbox/effects'
import { prepareNpmProject, emptyNpmContentHost } from '@arcadia-eternity/pack-loader/node'
import { buildDisplayLocales } from '@arcadia-eternity/pack-loader/native'
import {
  campaignSchema,
  checkpointFor,
  expeditionExtension,
  journey,
  journeyBattleInput,
  prepareExpedition,
  restore,
  standardBattleBundle,
  standardPack,
  type ExpeditionContent,
  type Journey,
} from '../../packages/expedition/src'
import { readPurgatoryGroups, withExpeditionProject } from '../expedition-release'
import { nativeScenario, type Scenario } from './solver'

export interface Variant {
  extension?: typeof expeditionExtension
  player?: BattlePolicy
  input?(input: HostBattleInput, journey: Journey): HostBattleInput
  wrap?(scenario: Scenario): Scenario
}

export function readJourney(content: ExpeditionContent, raw: unknown) {
  const saved =
    raw && typeof raw === 'object' && 'owner' in raw
      ? restore(content, raw.owner as Parameters<typeof restore>[1], raw)
      : checkpointFor(content, { platform: 'toy', account: 'offline' }, 0, campaignSchema.parse(raw))
  if (saved.battle) throw Error('Expected a pre-battle checkpoint, not a running session')
  const c = journey(saved.campaign)
  if (c.run.phase.kind !== 'battle') throw Error('Select a battle before exporting the campaign')
  return c
}

// Use only the workspace base and the pinned archives. A scenario file contributes
// data only. Compile the closed authoring factories once for the entire batch.
export async function withExpeditionSolver<T>(
  variant: Variant,
  run: (lab: {
    content: ExpeditionContent
    presets: readonly unknown[]
    digest: string
    scenario(c: Journey, seed?: string): Scenario
  }) => Promise<T>,
) {
  return withExpeditionProject(async root => {
    const env = await prepareNpmProject(
      root,
      emptyNpmContentHost,
      { policy: { profile: 'self-hosted' } },
      { effectPreparation: 'prebuilt-only' },
    )
    try {
      const names = buildDisplayLocales(env.presentation, {}, env.data).bundles['zh-CN'].species
      const pack = standardPack({
        purgatoryGroups: await readPurgatoryGroups(root),
        eggPools: await readFile(new URL('../../packages/expedition/egg-pools.yaml', import.meta.url), 'utf8'),
        departureCosts: await readFile(
          new URL('../../packages/expedition/departure-costs.yaml', import.meta.url),
          'utf8',
        ),
        baseGroups: JSON.parse(
          await readFile(new URL('../../packs/base/dist/content-groups.json', import.meta.url), 'utf8'),
        ),
        speciesName: key => (names[key] as { name: string }).name,
        natures: readNatureCatalog(env.data.natures).map(n => n.id),
      })
      const content = prepareExpedition(
        pack,
        env.sandbox.data,
        env.revision,
        env.content.effectIds,
        env.authoring?.effectMarkRelations,
      )
      const digest = environmentDigest(env.sandbox)
      const factories = new Map<string, BundledEffects['factories'] extends ReadonlyMap<string, infer F> ? F : never>()
      const dir = await mkdtemp(resolve('node_modules/.solver-'))
      try {
        for (const [i, { artifact }] of env.sandbox.modules.entries()) {
          const file = resolve(dir, i + '.mjs')
          await writeFile(
            file,
            "import * as __arcadiaSdk from '@arcadia-eternity/battle/authoring'\nconst globalThis={sdk:__arcadiaSdk}\n" +
              artifact.source,
          )
          factories.set(artifact.packageId, await import(pathToFileURL(file).href))
        }
      } finally {
        await rm(dir, { recursive: true, force: true })
      }
      const host = await prepareSandboxContent(env.sandbox, {
        extension: variant.extension ?? expeditionExtension,
        bundle: standardBattleBundle({ environmentSha256: digest, factories }),
      })
      try {
        return await run({
          content,
          presets: env.data.presets ?? [],
          digest,
          scenario(c, seed) {
            const original = journeyBattleInput(content, c)
            const input = variant.input?.(original, c) ?? original
            const scenario = nativeScenario(
              host,
              seed === undefined ? input : { ...input, options: { ...input.options, rngSeed: seed } },
            )
            return variant.wrap?.(scenario) ?? scenario
          },
        })
      } finally {
        host.dispose()
      }
    } finally {
      await env.dispose()
    }
  })
}
