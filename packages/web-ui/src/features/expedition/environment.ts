import type { HostBattleInput } from '@arcadia-eternity/battle/host'
import { reactive, toRef } from 'vue'
import { environmentDigest } from '@arcadia-eternity/battle/sandbox/effects'
import { digest } from 'virtual:expedition/manifest'
import CustomWorker from './customWorker?worker'
import ExpeditionWorker from './worker?worker'
import { resolveEnvironmentBattleOptions, resolveEnvironmentMechanics } from '@arcadia-eternity/const'
import { expeditionDisplay, prepareExpedition, type ExpeditionSource } from '@arcadia-eternity/expedition'
import { acquireLocalContent } from '@/services/localContent'
import { installationCheckpoint } from '@/services/installationTasks'
import { linkMediaEnvironment } from '@/services/mediaRegistry'
import { linkEnvironmentSkins } from '@/services/skins'
import { createBrowserBattleWorkers } from '@/services/sandboxBattleWorkers'
import { useGameDataStore } from '@/stores/gameData'
import { useGameSettingStore } from '@/stores/gameSetting'

// The run owns the installed content lease and display. Each battle owns only its host.
// Only the app composition root can supply a build-bound worker pool.
export async function openExpeditionEnvironment(
  pack: ExpeditionSource | 'standard',
  signal: AbortSignal,
  environmentId?: string,
  advance?: () => void,
) {
  signal.throwIfAborted()
  const checkpoint = installationCheckpoint(signal)
  const data = useGameDataStore()
  const { expeditionSwitches } = useGameSettingStore()
  const local =
    pack === 'standard'
      ? await (await import('./standardEnvironment')).acquireStandardContent(signal, advance)
      : await acquireLocalContent(environmentId)
  if (!local) throw new Error('远征需要已安装的对战环境')
  const pool = createBrowserBattleWorkers(() => (pack === 'standard' ? new ExpeditionWorker() : new CustomWorker()))
  let detach: (() => void) | undefined
  let unlinkMedia: (() => void) | undefined
  let unlinkSkins: (() => void) | undefined
  let closed = false
  let previous: Awaited<ReturnType<typeof pool.create>> | undefined
  let creating = false
  async function close() {
    if (closed) return
    closed = true
    try {
      await pool.dispose()
    } finally {
      try {
        detach?.()
      } finally {
        unlinkSkins?.()
        unlinkMedia?.()
        await local?.release()
      }
    }
  }
  try {
    signal.throwIfAborted()
    const { rules: originalRules, effectIds, effectMarkRelations, environmentVersion, gameplayRevision } = local
    const rules =
      pack === 'standard'
        ? {
            schemaVersion: 2 as const,
            ...originalRules,
            mechanics: { ...originalRules?.mechanics, dualElements: true },
          }
        : originalRules
    if (rules?.mechanics?.format === 'doubles') throw Error('远征需要单打环境，请切换环境')
    const switchSettings = reactive({
      allowFaintSwitch: toRef(
        expeditionSwitches,
        'allowFaintSwitch',
        resolveEnvironmentMechanics(rules).allowFaintSwitch,
      ),
      simultaneousSwitchSkills: toRef(
        expeditionSwitches,
        'simultaneousSwitchSkills',
        rules?.mechanics?.simultaneousSwitchSkills ?? false,
      ),
    })
    advance?.()
    const environment = await local.readRuntime(signal)
    signal.throwIfAborted()
    advance?.()
    await checkpoint()
    if (pack === 'standard' && environmentDigest(environment) !== digest)
      throw Error('标准远征内容与客户端发行版本不匹配')
    const source =
      pack === 'standard'
        ? (await import('./standardEnvironment')).standardSource(local.content, environment.data)
        : pack
    await checkpoint()
    const content = prepareExpedition(
      source,
      environment.data,
      gameplayRevision ?? environment.revision,
      effectIds,
      effectMarkRelations ?? local.content.effectMarkRelations,
      rules?.mechanics?.dualElements,
    )
    await checkpoint()
    const additions = expeditionDisplay(content, local.content)
    const display = {
      ...local.content,
      species: [...local.content.species, ...additions.species],
      skills: [...local.content.skills, ...additions.skills],
      marks: [...local.content.marks, ...additions.marks],
    }
    unlinkMedia = linkMediaEnvironment(local.content, display)
    unlinkSkins = linkEnvironmentSkins(local.content, display)
    detach = await data.useLocalBattleContentInBatches(
      display,
      {
        environmentId: local.environmentId,
        environmentVersion,
        pinned: true,
        rules,
        effectMarkRelations,
      },
      checkpoint,
    )
    signal.throwIfAborted()
    return {
      content,
      standard: pack === 'standard',
      switchSettings,
      close,
      status: () => pool.status(),
      async create(input: HostBattleInput, battleSignal: AbortSignal, spectator = false) {
        if (closed) throw Error('远征环境已释放')
        if (creating || previous?.status().state === 'active') throw Error('上一场对战尚未结束')
        creating = true
        try {
          // Wait for endSession before asking for another Worker from the same pool.
          await previous?.cleanup()
          if (closed) throw Error('远征环境已释放')
          const abort = AbortSignal.any([signal, battleSignal])
          abort.throwIfAborted()
          // Resolve team selection and switching for this encounter's format only.
          const format = input.options?.format
          const battleRules = {
            mechanics: {
              ...rules?.mechanics,
              ...(format && { format }),
              ...(!spectator && format !== 'doubles' && switchSettings),
            },
          }
          const mechanics = resolveEnvironmentMechanics(battleRules)
          const host = await pool.create(
            {
              ...input,
              environment,
              options: {
                ...input.options,
                ...resolveEnvironmentBattleOptions(battleRules),
                skillParameters: rules?.skillParameters,
                matchups: rules?.matchups,
                individualValueMax: mechanics.individualValues.max,
                enhancementActive: mechanics.enhancement.mode === 'active',
                allowFaintSwitch: mechanics.allowFaintSwitch,
              },
            },
            abort,
          )
          if (closed || abort.aborted) {
            await host.cleanup()
            throw new DOMException('远征已结束', 'AbortError')
          }
          previous = host
          return host
        } finally {
          creating = false
        }
      },
    }
  } catch (error) {
    await close()
    throw error
  }
}
export type ExpeditionEnvironment = Awaited<ReturnType<typeof openExpeditionEnvironment>>
