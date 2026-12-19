import { computed, onUnmounted, ref, shallowRef, watch } from 'vue'
import { nanoid } from 'nanoid'
import {
  commitCheckpoint,
  launch,
  restore,
  standardCampaign,
  type Campaign,
  type Starter,
  type Checkpoint,
  type SaveStore,
} from '@arcadia-eternity/expedition'
import { lampLocalStore, toyLocalStore } from '@arcadia-eternity/expedition/browser'
import { useToyOwner } from './cloudOwner'
import { usePlayerStore } from '@/stores/player'
import { profileReady, profileStatus } from '@/services/profile'
import { openExpeditionEnvironment, type ExpeditionEnvironment } from './environment'

export function useExpedition(devStore?: () => SaveStore) {
  const toy = import.meta.env.MODE === 'expedition-toy'
  const player = toy ? undefined : usePlayerStore()
  const toyOwner = toy ? useToyOwner() : undefined
  const accountKey = computed(() =>
    devStore
      ? 'expedition-dev'
      : toyOwner
        ? toyOwner.value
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
  const busy = ref(false)
  const error = ref('')
  const campaign = computed(() => saved.value?.campaign)
  const active = computed(() => !!campaign.value?.run && !['cleared', 'failed'].includes(campaign.value.run.phase.kind))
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
      const env = await openExpeditionEnvironment('standard', signal)
      if (signal.aborted) return await env.close()
      environment.value = env
      const storage = devStore ? devStore() : toy ? toyLocalStore(account) : lampLocalStore(account)
      const record = await storage.read()
      signal.throwIfAborted()
      const cp =
        record === null
          ? await commitCheckpoint(storage, env.content, null, standardCampaign(env.content, nanoid()))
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
  function resume() {
    const phase = campaign.value?.run?.phase.kind
    if (!phase) return
    encounter.value = ['battle', 'capture', 'recruit'].includes(phase) ? saved.value : undefined
    view.value = 'journey'
  }
  async function change(next: Campaign) {
    const current = saved.value
    const env = environment.value
    if (!current || !env || !saves.value || busy.value || error.value) return
    busy.value = true
    try {
      const cp = await commitCheckpoint(saves.value, env.content, current, next)
      if (current !== saved.value) return
      saved.value = cp
      if (!next.run) encounter.value = undefined
      else if (next.run.phase.kind === 'battle') {
        encounter.value = cp
        view.value = 'journey'
      } else if (next.run.phase.kind === 'road' && view.value === 'party') view.value = 'journey'
      if (!next.run && current.campaign.run) view.value = 'home'
    } catch (e) {
      if (env === environment.value) fail(e)
    } finally {
      if (env === environment.value) busy.value = false
    }
  }
  function depart(team: Starter[]) {
    if (!campaign.value || !environment.value) return
    try {
      const run = launch(environment.value.content, campaign.value, nanoid(), team)
      void change(run)
    } catch (e) {
      fail(e)
    }
  }
  return {
    view,
    busy,
    error,
    active,
    environment,
    saves,
    saved,
    encounter,
    campaign,
    fail,
    resume,
    reload,
    change,
    depart,
  }
}
