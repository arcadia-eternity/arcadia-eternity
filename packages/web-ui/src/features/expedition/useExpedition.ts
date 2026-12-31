import { traceError } from '@/services/diagnostics'
import { usePlayClock, finished } from './playClock'
import { computed, onUnmounted, provide, ref, shallowRef, watch } from 'vue'
import { usesWebInstallation } from '@/services/webInstallation'
import { startupSteps } from './startup'
import { nanoid } from 'nanoid'
import {
  commitCheckpoint,
  readCheckpoint,
  launch,
  expeditionSlots,
  expeditionSaveLimit,
  selectExpedition,
  standardCampaign,
  type Campaign,
  type Starter,
  type Checkpoint,
  type SaveStore,
} from '@arcadia-eternity/expedition'
import { lampLocalStore, toyLocalStore } from '@arcadia-eternity/expedition/browser'
import { battleLogPlayerName } from '@/composition/useBattleLogFormatter'
import { restoreLocal } from './cloudSync'
import { useToyOwner } from './cloudOwner'
import { usePlayerStore } from '@/stores/player'
import { hasProfileOwner, withProfileOwner, profileStatus } from '@/services/profile'
import { openExpeditionEnvironment, type ExpeditionEnvironment } from './environment'

function profileStore(account: string): SaveStore {
  const storage = lampLocalStore(account)
  return {
    ...storage,
    compareAndSet: (...args) => withProfileOwner(account, () => storage.compareAndSet(...args)),
    compareAndSetSync: (...args) => withProfileOwner(account, () => storage.compareAndSetSync(...args)),
  }
}

export function useExpedition(devStore?: () => SaveStore) {
  // A recovery reload must reopen the same in-memory checkpoint. Only the console reset starts over.
  let developmentSave = devStore?.()
  const toy = import.meta.env.MODE === 'expedition-toy'
  const player = toy ? undefined : usePlayerStore()
  const toyOwner = toy ? useToyOwner() : undefined
  provide(
    battleLogPlayerName,
    computed(() => (toyOwner ? toyOwner.name.value : player?.name)),
  )
  const accountKey = computed(() =>
    devStore
      ? 'expedition-dev'
      : toyOwner
        ? toyOwner.account.value
        : player?.isInitialized && hasProfileOwner(player.id)
          ? player.id
          : undefined,
  )
  const blocked = computed(() => !devStore && !toy && !accountKey.value && profileStatus.value === 'blocked')
  const environment = shallowRef<ExpeditionEnvironment>()
  const saves = shallowRef<SaveStore>()
  const saved = shallowRef<Checkpoint>()
  // Keep the original mount key through capture and post-battle actions.
  const encounter = shallowRef<Checkpoint>()
  const view = ref<'home' | 'party' | 'hatchery' | 'journey' | 'exhibition'>('home')
  const steps = startupSteps(usesWebInstallation)
  const completed = ref(0)
  const loading = computed(() => ({
    label: steps[completed.value],
    percent: Math.round((completed.value / steps.length) * 100),
  }))
  const busy = ref(false)
  const error = ref('')
  // Seeded console runs are isolated in memory. Keep wall time and its local cache out of them.
  const stamp = devStore ? (next: Campaign) => next : usePlayClock(saved, view, error)
  const incompatible = shallowRef<ReturnType<typeof readCheckpoint>>()
  const campaign = computed(() => saved.value?.campaign)
  const slots = computed(() => (saved.value ? expeditionSlots(saved.value) : []))
  let lease: AbortController | undefined
  function fail(reason: unknown) {
    traceError('expedition', reason)
    const message = reason instanceof Error ? reason.message : ''
    if (message === 'Stale expedition save') error.value = '另一窗口已更新远征进度'
    else if (message === 'Content revision mismatch') error.value = '存档与当前远征版本不匹配'
    else error.value = message || '暂时无法读取远征进度'
  }
  async function reset() {
    const old = environment.value
    const previous = lease
    incompatible.value = undefined
    saved.value = undefined
    encounter.value = undefined
    environment.value = undefined
    saves.value = undefined
    lease = undefined
    try {
      await old?.close()
    } finally {
      previous?.abort()
    }
  }
  async function open() {
    const account = accountKey.value
    if (!account) return
    const controller = new AbortController()
    lease = controller
    const { signal } = controller
    try {
      const advance = () => {
        if (lease === controller && !signal.aborted && !error.value) completed.value++
      }
      advance()
      const env = await openExpeditionEnvironment('standard', signal, undefined, advance)
      if (signal.aborted) return await env.close()
      advance()
      environment.value = env
      const storage = developmentSave ?? (toy ? toyLocalStore(account) : profileStore(account))
      const record = await storage.read()
      signal.throwIfAborted()
      const fresh = () => standardCampaign(env.content, nanoid())
      const loaded = record === null ? null : readCheckpoint(env.content, storage.owner, record)
      if (loaded?.losses.length) {
        saves.value = storage
        incompatible.value = loaded
        return
      }
      const cp = loaded?.save ?? (await commitCheckpoint(storage, env.content, null, fresh()))
      signal.throwIfAborted()
      saves.value = storage
      saved.value = cp
    } catch (e) {
      if (!signal.aborted) fail(e)
    }
  }
  let generation = 0
  async function reload() {
    const ticket = ++generation
    view.value = 'home'
    busy.value = false
    error.value = ''
    completed.value = 0
    await reset()
    if (generation !== ticket) return
    if (blocked.value) return fail(Error('请先恢复本机档案'))
    await open()
  }
  watch([accountKey, blocked], () => void reload(), { immediate: true })
  onUnmounted(() => {
    generation++
    void reset()
  })
  async function migrate(expected: ReturnType<typeof readCheckpoint>) {
    const store = saves.value
    const env = environment.value
    if (!store || !env || busy.value || incompatible.value !== expected) return
    busy.value = true
    try {
      const { save } = expected
      // A player-approved lossy repair must not silently replace a recoverable cloud copy.
      const cp = await restoreLocal(store, env.content, save, save, 'rollback')
      if (incompatible.value !== expected) return
      saved.value = cp
      incompatible.value = undefined
    } catch (e) {
      if (incompatible.value !== expected) return
      fail(e)
    } finally {
      if (environment.value === env) busy.value = false
    }
  }
  function enterJourney(cp: Checkpoint) {
    const phase = cp.campaign.run?.phase.kind
    encounter.value = phase && ['battle', 'capture', 'recruit'].includes(phase) ? cp : undefined
    view.value = 'journey'
  }
  async function persist(next: Campaign, parked?: Checkpoint['parked']) {
    const current = saved.value
    const env = environment.value
    if (!current || !env || !saves.value || busy.value || error.value) return
    busy.value = true
    try {
      // After reloading mid-run, a different slot may be opened before the next action.
      const prior = current.campaign.run
      if (prior && prior.serial !== next.run?.serial && parked?.some(slot => slot.run.serial === prior.serial)) {
        const timed = stamp(current.campaign).run!
        parked = parked.map(slot => (slot.run.serial === timed.serial ? { ...slot, run: timed } : slot))
      }
      const cp = await commitCheckpoint(saves.value, env.content, current, stamp(next), parked)
      if (current !== saved.value) return
      // Leave the settled battle in the same render as the checkpoint that clears its run.
      if (prior && !cp.campaign.run) {
        encounter.value = undefined
        if (view.value === 'journey') view.value = 'home'
      }
      saved.value = cp
      return cp
    } catch (e) {
      if (env === environment.value) fail(e)
    } finally {
      if (env === environment.value) busy.value = false
    }
  }
  async function resume(serial = saved.value?.campaign.run?.serial) {
    const current = saved.value
    if (!current || serial === undefined || busy.value) return
    if (current.campaign.run?.serial === serial) return enterJourney(current)
    if (view.value !== 'home') return
    const { campaign, parked } = selectExpedition(current, serial)
    const cp = await persist(campaign, parked)
    if (cp && saved.value === cp) enterJourney(cp)
  }
  async function abandon(serial: number, expected: Checkpoint) {
    if (saved.value !== expected || !slots.value.some(slot => slot.run.serial === serial)) return
    const active = expected.campaign.run?.serial === serial
    const slot = slots.value.find(s => s.run.serial === serial)!
    const profile = { ...expected.campaign.profile }
    if (!finished(slot.run)) profile.abandoned = (profile.abandoned ?? 0) + 1
    await persist(
      { ...expected.campaign, profile, run: active ? null : expected.campaign.run },
      (expected.parked ?? []).filter(slot => slot.run.serial !== serial),
    )
  }
  async function change(next: Campaign) {
    const current = saved.value
    const cp = await persist(next)
    if (!cp || saved.value !== cp || !next.run || current?.campaign.run === next.run) return
    if (next.run.phase.kind === 'battle' || next.run.phase.kind === 'recruit') enterJourney(cp)
    else if (next.run.phase.kind === 'road' && view.value === 'party') view.value = 'journey'
  }
  async function depart(team: Starter[], seed: string, story?: string) {
    if (!saved.value || !environment.value || slots.value.length >= expeditionSaveLimit) return
    try {
      const { campaign, parked } = selectExpedition(saved.value, null)
      const next = launch(environment.value.content, campaign, seed, team, story)
      const now = Date.now()
      next.run.statistics = { started: now, updated: now, elapsed: 0 }
      const cp = await persist(next, parked)
      if (cp && saved.value === cp) enterJourney(cp)
    } catch (e) {
      fail(e)
    }
  }
  async function pause() {
    if (busy.value || !saved.value) return
    if (!(await persist(saved.value.campaign))) return
    encounter.value = undefined
    view.value = 'home'
  }
  return {
    view,
    loading,
    busy,
    error,
    slots,
    environment,
    saves,
    saved,
    encounter,
    campaign,
    fail,
    resume,
    abandon,
    pause,
    reload,
    resetConsole() {
      developmentSave = devStore?.()
      return reload()
    },
    incompatible,
    migrate,
    change,
    depart,
  }
}
