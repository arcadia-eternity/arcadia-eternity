import type { LocalBattleSystem, NativeBattleHostOptions } from '@arcadia-eternity/battle/host'
import { GameRng, type BattleOptions } from '@arcadia-eternity/battle/engine'
import type { PetSchemaType } from '@arcadia-eternity/schema'
import type { ContentPrototypeData } from '@arcadia-eternity/battle/engine'
import { nanoid } from 'nanoid'
import { toRaw } from 'vue'
import { readExplicitWebRuntime } from './preparedWebEnvironment'
import type { IBattleSystem } from '@arcadia-eternity/interface'
import type { SandboxBattleInput, SandboxEnvironment, WorkerBattleSystem } from '@arcadia-eternity/battle/sandbox'
import { getBattleWorkers } from './sandboxBattleWorkers'

export interface NativeGameDataStoreLike {
  marks: { allIds: string[]; byId: Record<string, unknown> }
  skills: { allIds: string[]; byId: Record<string, unknown> }
  species: { allIds: string[]; byId: Record<string, unknown> }
}
export interface NativeWebPlayer {
  id?: string
  name: string
  team: readonly PetSchemaType[]
}
export type NativeWebBattleConfig = Pick<
  NonNullable<BattleOptions>,
  | 'format'
  | 'rngSeed'
  | 'opening'
  | 'skillParameters'
  | 'matchups'
  | 'individualValueMax'
  | 'enhancementActive'
  | 'allowFaintSwitch'
  | 'multiplicativeDamageBonuses'
  | 'selfStatusUsesOpponentEvasion'
  | 'baseEvasion'
  | 'dualElements'
  | 'fusion'
  | 'combineMultihitPower'
  | 'simultaneousSwitchSkills'
  | 'showHidden'
  | 'timerConfig'
> &
  NativeBattleHostOptions & {
    ai?: { enabled?: boolean; players?: readonly ('playerA' | 'playerB')[] }
    environment?: SandboxEnvironment
  }

export type WebBattleHost = IBattleSystem &
  Pick<
    LocalBattleSystem,
    | 'BattleEvent'
    | 'runTrainingCommand'
    | 'createRuntimeSnapshot'
    | 'restoreRuntimeSnapshot'
    | 'waitForPendingDecision'
    | 'startReconnectGraceTimer'
    | 'cancelReconnectGraceTimer'
  >

/** Product local/P2P path. Worker creation failure is terminal; no native execution fallback. */
export async function createSandboxWebBattleSession(
  first: NativeWebPlayer,
  second: NativeWebPlayer,
  _dataStore: NativeGameDataStoreLike,
  config: NativeWebBattleConfig = {},
  signal?: AbortSignal,
  onFault?: () => void,
  preparedWorker?: WorkerBattleSystem,
): Promise<{ system: WebBattleHost; data: ContentPrototypeData }> {
  signal?.throwIfAborted()
  const copy = <T>(value: T): T => JSON.parse(JSON.stringify(toRaw(value))) as T
  const teams = [first, second].map(player => ({
    ...copy(player),
    id: player.id ?? nanoid(),
    team: player.team.map(pet => ({ ...copy(pet), id: nanoid() })),
  }))
  if (teams[0].id === teams[1].id) throw Error('Battle players must have distinct identities')
  const options = structuredClone(toRaw(config))
  if (options.opening) {
    const ids = new Map<string, string | undefined>()
    for (const [seat, player] of [first, second].entries()) {
      player.team.forEach((pet, index) => {
        ids.set(pet.id, ids.has(pet.id) ? undefined : teams[seat].team[index].id)
      })
    }
    const resolvePet = (id: string) => {
      const mapped = ids.get(id)
      if (!mapped) throw new Error(`Unknown or ambiguous opening pet: ${id}`)
      return mapped
    }
    for (const setup of Object.values(options.opening.players ?? {}))
      if (setup.activePet !== undefined) setup.activePet = resolvePet(setup.activePet)
    if (options.opening.pets)
      options.opening.pets = Object.fromEntries(
        Object.entries(options.opening.pets).map(([id, setup]) => [resolvePet(id), setup]),
      )
  }
  if (options.rngSeed !== undefined) new GameRng(options.rngSeed)
  const ai = new Set(options.ai?.enabled ? (options.ai.players ?? ['playerB']) : [])
  const environment = options.environment ?? (await readExplicitWebRuntime(signal))
  const data = environment.data
  const input: SandboxBattleInput = {
    environment,
    players: teams,
    aiPlayerIds: teams.filter((_, index) => ai.has(index === 0 ? 'playerA' : 'playerB')).map(player => player.id),
    options: {
      ...(options.format === 'doubles' && { format: options.format }),
      rngSeed: options.rngSeed,
      ...(options.opening !== undefined && { opening: options.opening }),
      skillParameters: options.skillParameters,
      matchups: options.matchups,
      individualValueMax: options.individualValueMax,
      enhancementActive: options.enhancementActive,
      multiplicativeDamageBonuses: options.multiplicativeDamageBonuses,
      selfStatusUsesOpponentEvasion: options.selfStatusUsesOpponentEvasion,
      baseEvasion: options.baseEvasion,
      dualElements: options.dualElements,
      fusion: options.fusion,
      combineMultihitPower: options.combineMultihitPower,
      simultaneousSwitchSkills: options.simultaneousSwitchSkills,
      allowFaintSwitch: options.allowFaintSwitch,
      showHidden: options.showHidden,
      timerConfig: options.timerConfig,
    },
    hostOptions: { teamSelection: options.teamSelection, training: options.training },
  }
  const system = preparedWorker
    ? await preparedWorker.startPrepared(input, signal)
    : await getBattleWorkers().create(input, signal)
  if (onFault)
    system.onClosed(() => {
      if (!signal?.aborted && system.status().state === 'faulted') onFault()
    })
  return { system, data }
}
