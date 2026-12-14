import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import i18next from 'i18next'
import { resolveEnvironmentBattleOptions, type PetMessage } from '@arcadia-eternity/const'
import { createSandboxWebBattleSession, type WebBattleHost } from '@/services/nativeBattleFactory'
import { getBattleWorkers } from '@/services/sandboxBattleWorkers'
import { readLocalData, writeLocalData } from '@/services/localStorage'
import { usePlayerStore } from '@/stores/player'
import { useBattleStore } from '@/stores/battle'
import { useGameDataStore } from '@/stores/gameData'
import { useMatchmakingStore } from '@/stores/matchmaking'
import { acquireExpedition } from './environment'
import { battleParty, roster, type Roster } from './roster'
import { newJournal, readJournal, settle, type Journal } from './run'
import { battleFacts, closeLesson } from './growth'
import { encounter, finale, regions, trials, starters } from './world'

export function useExpedition() {
  const data = useGameDataStore()
  const player = usePlayerStore()
  const battle = useBattleStore()
  const matchmaking = useMatchmakingStore()
  const journal = ref<Journal>(newJournal())
  const run = computed(() => journal.value.run)
  const catalog = shallowRef<Roster>()
  const active = ref(false)
  const resting = ref(false)
  const stage = shallowRef<ReturnType<typeof encounter> & { step: number; phases?: string[][]; lead: string }>()
  const busy = ref(true)
  const error = ref('')
  const saveError = ref(false)
  const controller = new AbortController()
  let content: Awaited<ReturnType<typeof acquireExpedition>> | undefined
  let releaseDisplay: (() => void) | undefined
  let system: WebBattleHost | undefined
  let startingTeam: readonly PetMessage[] = []
  let standby: ReturnType<typeof prepare> | undefined
  async function prepare() {
    const { signal } = controller
    if (!content || signal.aborted) return
    try {
      const environment = await content.readRuntime(signal)
      const worker = await getBattleWorkers().prepareEnvironment(environment, content.rules?.skillParameters, signal)
      if (!signal.aborted) return worker
      await worker.cleanup()
    } catch {
      return undefined
    }
  }
  function warmUp() {
    if (
      !standby &&
      !controller.signal.aborted &&
      (!system || resting.value) &&
      (!run.value || ['ready', 'route', 'reward'].includes(run.value.phase))
    )
      standby = prepare()
  }
  let key = ''
  let previous: string | null = null
  const describe = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause))
  function name(num: number) {
    const id = catalog.value?.get(num).id
    return id ? i18next.t(`${id}.name`, { ns: 'species', nsSeparator: false, defaultValue: id }) : String(num)
  }
  function save() {
    if (!key || !catalog.value) return
    const value = JSON.stringify(journal.value)
    if (value === previous) return
    if (readLocalData(key) !== previous || !writeLocalData(key, value)) {
      saveError.value = true
      return
    }
    previous = value
    saveError.value = false
  }
  watch(journal, save, { deep: true })
  const revision = ref('')
  onMounted(async () => {
    try {
      await player.initializePlayer()
      await data.whenReady().catch(() => {})
      controller.signal.throwIfAborted()
      const acquired = await acquireExpedition()
      if (controller.signal.aborted) return acquired.release()
      content = acquired
      releaseDisplay = data.useLocalBattleContent(content.content, {
        environmentId: content.environmentId,
        environmentVersion: content.environmentVersion,
        pinned: true,
        rules: content.rules,
        effectMarkRelations: content.effectMarkRelations,
      })
      const current = roster(data.teamSpeciesList, data.getSkill)
      const required = [
        ...starters,
        ...trials.flatMap(trial => [trial.soul, ...trial.allies]),
        ...finale,
        215,
        219,
        221,
        225,
        148,
        150,
        349,
        252,
        ...Object.values(regions).flatMap(row => [row.beast, ...[...row.wild, ...row.spt].map(pair => pair[1])]),
      ]
      for (const num of new Set(required)) {
        if (!current.loadout(num, true).length) throw Error(`远征精灵 ${num} 无可用技能`)
      }
      revision.value = content.gameplayRevision
      key = `expedition.v2.${player.id}`
      previous = readLocalData(key)
      const raw = previous ?? readLocalData(`expedition.v1.${player.id}`)
      if (raw) {
        try {
          journal.value = readJournal(raw)
        } catch {
          throw Error('远征存档无法读取，已保留原存档')
        }
      }
      catalog.value = current
      warmUp()
    } catch (cause) {
      error.value = describe(cause)
    } finally {
      busy.value = false
    }
  })
  async function pause() {
    const departing = system
    system = undefined
    active.value = false
    resting.value = false
    stage.value = undefined
    busy.value = true
    await nextTick()
    try {
      if (departing && battle.battleInterface === departing) await battle.resetBattleWithoutSurrender()
      else await departing?.cleanup()
    } finally {
      busy.value = false
      warmUp()
    }
  }
  async function launch() {
    const current = run.value
    if (
      !current ||
      current.phase !== 'ready' ||
      !content ||
      !catalog.value ||
      busy.value ||
      (active.value && !resting.value)
    )
      return
    if ((battle.battleInterface && battle.battleInterface !== system) || matchmaking.blocksOtherBattles) {
      error.value = '请先结束其他对战或取消匹配'
      return
    }
    error.value = ''
    busy.value = true
    save()
    const signal = controller.signal
    try {
      const fight = encounter(current)
      const party = battleParty(current, catalog.value, name)
      const environment = await content.readRuntime(signal)
      const worker = await standby
      signal.throwIfAborted()
      standby = undefined
      const prepared = await createSandboxWebBattleSession(
        { name: player.name, team: party.player },
        { name: fight.title, team: party.opponent },
        data,
        {
          ...resolveEnvironmentBattleOptions(content.rules),
          rngSeed: JSON.stringify([current.seed, current.path, current.step, current.soul, current.raid]),
          opening: party.opening,
          ai: { enabled: true },
          environment,
        },
        signal,
        () => {
          if (system === prepared.system) {
            error.value = '本场战斗中断，可以从开局重试'
            void pause()
          }
        },
        worker?.status().state === 'preparing' ? worker : undefined,
      )
      if (signal.aborted) return prepared.system.cleanup()
      system = prepared.system
      const isCurrent = () => !signal.aborted && system === prepared.system
      const state = await system.getState(undefined, true)
      if (!isCurrent()) return
      await battle.initBattle(system, state.players[0].id, 'local', isCurrent, resting.value)
      if (isCurrent()) {
        startingTeam = state.players[0].team ?? []
        closeLesson(current)
        stage.value = { ...fight, step: current.step, phases: party.opening.phases, lead: state.players[1].team![0].id }
        resting.value = false
        active.value = true
      }
    } catch (cause) {
      error.value = describe(cause)
      await pause()
    } finally {
      busy.value = false
    }
  }
  watch(
    () => battle.isBattleEnd,
    async ended => {
      const host = system
      if (!ended || !active.value || !host || battle.battleInterface !== host || !catalog.value) return
      busy.value = true
      try {
        const state = await host.getState(undefined, true)
        if (system !== host) return
        const first = state.players[0]
        settle(
          journal.value,
          catalog.value,
          battle.victor === first.id,
          state.currentTurn,
          (first.team ?? []).map(pet => pet.currentHp / pet.maxHp),
          battleFacts(first.team ?? [], battle.log, startingTeam),
        )
        save()
        await new Promise(resolve => setTimeout(resolve, 370))
        if (system !== host) return
        if (run.value?.phase === 'reward') {
          await host.cleanup()
          if (system !== host) return
          resting.value = true
          busy.value = false
          warmUp()
          return
        }
      } catch (cause) {
        error.value = describe(cause)
      }
      if (system === host) await pause()
    },
  )
  onBeforeUnmount(() => {
    save()
    controller.abort()
    void standby?.then(worker => worker?.cleanup())
    if (system) void pause()
    releaseDisplay?.()
    void content?.release()
  })
  return { journal, run, catalog, name, launch, pause, active, resting, stage, busy, error, saveError, revision }
}
