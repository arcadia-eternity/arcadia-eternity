import { computed, onUnmounted, provide, ref, shallowRef, watch } from 'vue'
import { usesWebInstallation } from '@/services/webInstallation'
import { startupSteps } from './startup'
import { nanoid } from 'nanoid'
import {
  commitCheckpoint,
  discardIncompatibleCheckpoint,
  incompatibleCheckpointSequence,
  launch,
  expeditionSlots,
  expeditionSaveLimit,
  selectExpedition,
  restore,
  standardCampaign,
  type Campaign,
  type Starter,
  type Checkpoint,
  type SaveStore,
} from '@arcadia-eternity/expedition'
import { lampLocalStore, toyLocalStore } from '@arcadia-eternity/expedition/browser'
import { battleLogPlayerName } from '@/composition/useBattleLogFormatter'
import { useToyOwner } from './cloudOwner'
import { usePlayerStore } from '@/stores/player'
import { profileReady, profileStatus } from '@/services/profile'
import { openExpeditionEnvironment, type ExpeditionEnvironment } from './environment'

export function useExpedition(devStore?: () => SaveStore) {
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
        : player?.isInitialized && profileReady()
          ? player.id
          : undefined,
  )
  const blocked = computed(() => !devStore && !toy && profileStatus.value === 'blocked')
  const environment = shallowRef<ExpeditionEnvironment>()
  const saves = shallowRef<SaveStore>()
  const saved = shallowRef<Checkpoint>()
  // Keep the original mount key through turn snapshots, capture and post-battle actions.
  const encounter = shallowRef<Checkpoint>()
  const view = ref<'home' | 'party' | 'hatchery' | 'journey'>('home')
  const steps = startupSteps(usesWebInstallation)
  const completed = ref(0)
  const loading = computed(() => ({
    label: steps[completed.value],
    percent: Math.round((completed.value / steps.length) * 100),
  }))
  const busy = ref(false)
  const error = ref('')
  const incompatible = shallowRef<{ sequence: number }>()
  const campaign = computed(() => saved.value?.campaign)
  const slots = computed(() => (saved.value ? expeditionSlots(saved.value) : []))
  let lease: AbortController | undefined
  function fail(reason: unknown) {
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
      const storage = devStore ? devStore() : toy ? toyLocalStore(account) : lampLocalStore(account)
      const record = await storage.read()
      signal.throwIfAborted()
      const fresh = () => standardCampaign(env.content, nanoid())
      const sequence = incompatibleCheckpointSequence(env.content, storage.owner, record)
      if (sequence !== undefined) {
        saves.value = storage
        incompatible.value = { sequence }
        return
      }
      const cp =
        record === null
          ? await commitCheckpoint(storage, env.content, null, fresh())
          : restore(env.content, storage.owner, record)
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
  async function discard(expected: { sequence: number }) {
    const store = saves.value
    const env = environment.value
    if (!store || !env || busy.value || incompatible.value !== expected) return
    busy.value = true
    try {
      const cp = await discardIncompatibleCheckpoint(
        store,
        env.content,
        expected.sequence,
        standardCampaign(env.content, nanoid()),
      )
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
  async function persist(next: Campaign, battle?: Checkpoint['battle'], parked?: Checkpoint['parked']) {
    const current = saved.value
    const env = environment.value
    if (!current || !env || !saves.value || busy.value || error.value) return
    busy.value = true
    try {
      const cp = await commitCheckpoint(saves.value, env.content, current, next, battle, parked)
      if (current !== saved.value) return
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
    const { campaign, battle, parked } = selectExpedition(current, serial)
    const cp = await persist(campaign, battle, parked)
    if (cp && saved.value === cp) enterJourney(cp)
  }
  async function abandon(serial: number, expected: Checkpoint) {
    if (saved.value !== expected || !slots.value.some(slot => slot.run.serial === serial)) return
    const active = expected.campaign.run?.serial === serial
    await persist(
      active ? { ...expected.campaign, run: null } : expected.campaign,
      active ? undefined : expected.battle,
      (expected.parked ?? []).filter(slot => slot.run.serial !== serial),
    )
  }
  async function change(next: Campaign) {
    const current = saved.value
    const cp = await persist(next, current?.campaign.run === next.run ? current?.battle : undefined)
    if (!cp || saved.value !== cp || current?.campaign.run === next.run) return
    if (!next.run) {
      encounter.value = undefined
      if (current?.campaign.run && view.value === 'journey') view.value = 'home'
    } else if (next.run.phase.kind === 'battle') enterJourney(cp)
    else if (next.run.phase.kind === 'road' && view.value === 'party') view.value = 'journey'
  }
  async function depart(team: Starter[]) {
    if (!saved.value || !environment.value || slots.value.length >= expeditionSaveLimit) return
    try {
      const { campaign, parked } = selectExpedition(saved.value, null)
      const next = launch(environment.value.content, campaign, nanoid(), team)
      const cp = await persist(next, undefined, parked)
      if (cp && saved.value === cp) enterJourney(cp)
    } catch (e) {
      fail(e)
    }
  }
  function pause() {
    if (busy.value) return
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
    incompatible,
    discard,
    change,
    depart,
  }
}
