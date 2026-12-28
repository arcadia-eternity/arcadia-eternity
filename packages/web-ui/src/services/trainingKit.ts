import type { ServerEnvironmentContent } from '@arcadia-eternity/protocol'
import { nativeBuildIdentity } from '@arcadia-eternity/battle/build'
import { individualValueSpread, Nature } from '@arcadia-eternity/const'
import { PresentationManifestSchema } from '@arcadia-eternity/schema'
import { assembleInstallation, installationDigest, readManifest } from '@arcadia-eternity/pack-loader/browser-install'
import {
  buildDisplayCatalog,
  buildDisplayLocales,
  createDraft,
  digestJson,
  environmentVersion,
  mapPresentationResources,
  parseDraft,
} from '@arcadia-eternity/pack-loader/native'
import { nanoid } from 'nanoid'
import pkg from '../../../../packs/training-kit/package.json'
import data from '../../../../packs/training-kit/content.json'
import presentation from '../../../../packs/training-kit/presentation.json'
import image from '../../../../packs/training-kit/dummy.png?no-inline'
import type { LocalBattleContent } from './localContent'
import { registerMediaEnvironment } from './mediaRegistry'
import { linkEnvironmentSkins } from './skins'
import type { NativeWebPlayer } from './nativeBattleFactory'

const manifest = readManifest(pkg.arcadia)
const { namespace, projectId } = manifest
const { name, version } = pkg
export const trainingKitId = 'bundled:' + name
const dummyId = namespace + ':dummy'

export function trainingOpponent(): NativeWebPlayer {
  return {
    name: '训练沙包',
    team: [
      {
        id: nanoid(),
        name: '训练沙包',
        species: dummyId,
        level: 100,
        nature: Nature.Hardy,
        evs: individualValueSpread(0),
        ivs: individualValueSpread(0),
        skills: [],
        maxHp: 100000,
      },
    ],
  }
}

/** This data-only package ships with the client, independently of the environment library. */
export async function attachTrainingKit(base: LocalBattleContent, signal: AbortSignal): Promise<LocalBattleContent> {
  if (base.rules?.team?.randomPool !== undefined || base.rules?.mechanics?.format === 'doubles')
    throw Error('训练沙包仅支持非随机单打')
  if (base.packages?.some(row => row.name === name || row.namespace === namespace || row.projectId === projectId))
    throw Error('当前环境已使用训练工具包的名称或命名空间')
  const runtime = await base.readRuntime(signal)
  signal.throwIfAborted()
  const entry = {
    name,
    version,
    manifest,
    location: 'node_modules/' + name,
    dependencies: {},
    draft: parseDraft({ ...createDraft(projectId, name, namespace), ...data }),
    presentation: PresentationManifestSchema.parse(presentation),
  }
  const unexpected = async (): Promise<never> => {
    throw Error('训练工具包包含未声明的文件')
  }
  const assembled = await assembleInstallation(
    {
      build: nativeBuildIdentity,
      base: runtime.data,
      templates: [],
      effectIds: base.effectIds,
      effectModules: runtime.modules,
    },
    {
      packages: [entry],
      members: [{ name, dependencies: [] }],
      digest: await digestJson([runtime.revision, await installationDigest([entry])]),
    },
    {},
    unexpected,
    unexpected,
  )
  signal.throwIfAborted()
  const bindings = [{ namespace, manifest: entry.presentation }]
  const extra = buildDisplayCatalog(
    {
      species: assembled.data.species.slice(runtime.data.species.length),
      skills: [],
      marks: [],
    },
    [],
    bindings,
  )
  const resource = entry.presentation.resources[0]!
  const source = new URL(image, document.baseURI).href
  for (const row of extra.species) {
    if (row.presentation)
      row.presentation = mapPresentationResources(row.presentation, ref => {
        if (ref !== resource.id) throw Error('训练工具包素材缺失')
        return source
      })
  }
  const content: ServerEnvironmentContent = {
    ...base.content,
    species: [...base.content.species, ...extra.species],
    locales: {
      ...buildDisplayLocales(bindings, base.content.locales?.bundles ?? {}, assembled.data),
      defaultLocale: base.content.locales?.defaultLocale ?? entry.presentation.defaultLocale,
    },
  }
  const revision = await digestJson([base.gameplayRevision ?? runtime.revision, assembled.sandbox.revision])
  const versionId = environmentVersion(revision, await digestJson([base.environmentVersion ?? null, presentation]))
  const resources = [...base.resources, { ...resource, id: namespace + ':' + resource.id, source }]
  const unregister = registerMediaEnvironment(content, versionId, resources, true)
  const unlink = linkEnvironmentSkins(base.content, content)
  return {
    ...base,
    content,
    resources,
    gameplayRevision: revision,
    environmentVersion: versionId,
    packages: [...(base.packages ?? []), { name, version, namespace, projectId }],
    readRuntime: async () => assembled.sandbox,
    async release() {
      unlink?.()
      unregister()
      await base.release()
    },
  }
}
