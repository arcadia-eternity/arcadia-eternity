import { onMounted, onUnmounted, provide, shallowRef, watch, type InjectionKey, type ShallowRef } from 'vue'
import {
  checkpointFor,
  initialFamilies,
  journey,
  launch,
  refreshMarket,
  roadWindow,
  standardCampaign,
  starterOptions,
  type Checkpoint,
  type Run,
  type SaveStore,
} from '@arcadia-eternity/expedition'
import { jumpToRoad } from '@arcadia-eternity/expedition/debug'
import type { useExpedition } from './useExpedition'

export function createDevSaveStore(): SaveStore {
  let checkpoint: Checkpoint | null = null
  return {
    owner: { platform: 'lamp', account: 'expedition-dev' },
    async read() {
      return structuredClone(checkpoint)
    },
    async compareAndSet(expected, next) {
      if ((checkpoint?.sequence ?? null) !== expected) return false
      checkpoint = structuredClone(next)
      return true
    },
  }
}

export const expeditionDeveloperMode: InjectionKey<boolean> = Symbol('expedition developer mode')

export const forcedExpeditionEvent: InjectionKey<Readonly<ShallowRef<string | undefined>>> =
  Symbol('forced expedition event')

interface Cheats {
  coins?: number
  sandArenaInvited?: true
  capsules?: Partial<Run['capsules']>
  relics?: Run['modifiers']['relics']
  level?: number
  heal?: boolean
  hp?: number
}

export function useExpeditionConsole(expedition: ReturnType<typeof useExpedition>) {
  const forced = shallowRef<string>()
  provide(forcedExpeditionEvent, forced)
  watch(
    expedition.saved,
    (next, previous) => {
      // A branch and its return action still belong to the forced event.
      const run = next?.campaign.run
      const page = previous?.campaign.run?.eventPage
      if (
        forced.value &&
        run?.phase.kind === 'road' &&
        (run.eventPage?.id === forced.value ||
          (page?.id === forced.value && run.wins === page.wins && run.visit?.wins !== run.wins))
      )
        return
      forced.value = undefined
    },
    { flush: 'sync' },
  )

  function context() {
    const content = expedition.environment.value?.content
    const campaign = expedition.campaign.value
    if (expedition.error.value) throw Error(expedition.error.value)
    if (!content || !campaign || expedition.busy.value) throw Error('Expedition is not ready')
    return { content, campaign }
  }

  function road() {
    const { content, campaign } = context()
    return roadWindow(content, journey(campaign), forced.value)
  }

  async function save(next: Parameters<typeof expedition.change>[0]) {
    const { content } = context()
    const previous = expedition.saved.value!
    checkpointFor(content, previous.owner, previous.sequence + 1, next)
    await expedition.change(next)
    if (!expedition.saved.value || expedition.saved.value === previous)
      throw Error(expedition.error.value || 'Expedition checkpoint did not change')
    expedition.resume()
    return structuredClone(expedition.saved.value)
  }

  function editable() {
    const { content, campaign } = context()
    const current = journey(campaign)
    if (!['road', 'reward'].includes(current.run.phase.kind))
      throw Error('Use these commands on the road or at the reward screen')
    return { content, current }
  }

  const api = Object.freeze({
    status: () => ({
      ready: !!expedition.saved.value && !expedition.busy.value && !expedition.error.value,
      error: expedition.error.value,
      view: expedition.view.value,
      phase: expedition.campaign.value?.run?.phase.kind,
    }),
    snapshot: () => structuredClone(expedition.saved.value),
    async start(seed: string, families: readonly string[] = initialFamilies) {
      const { content, campaign } = context()
      if (campaign.run) throw Error('Reset the debug expedition before starting another run')
      const initial = standardCampaign(content, seed)
      const team = families.map(family => starterOptions(content, initial.profile, family).choice)
      return save(launch(content, initial, seed, team))
    },
    async jump(wins: number, path?: readonly string[]) {
      const { content, current } = editable()
      return save(jumpToRoad(content, current, wins, path))
    },
    async cheat(options: Cheats) {
      const { content, current } = editable()
      const { run } = current
      const next = {
        ...current,
        profile: options.sandArenaInvited
          ? { ...current.profile, sandArenaInvited: options.sandArenaInvited }
          : current.profile,
        run: {
          ...run,
          coins: options.coins ?? run.coins,
          capsules: { ...run.capsules, ...options.capsules },
          modifiers: { ...run.modifiers, relics: { ...run.modifiers.relics, ...options.relics } },
          team: run.team.map(m => ({
            ...m,
            level: options.level ?? m.level,
            hp: options.heal ? 1 : (options.hp ?? m.hp),
          })),
        },
      }
      return save(run.phase.kind === 'reward' && !run.recall ? refreshMarket(content, next) : next)
    },
    events() {
      const { content, campaign } = context()
      return content.events.map(({ id }) => ({
        id,
        available:
          campaign.run?.phase.kind === 'road' &&
          !campaign.run.recall &&
          roadWindow(content, journey(campaign), id).event?.id === id,
      }))
    },
    forceEvent(id: string) {
      const { content, campaign } = context()
      if (!content.events.some(event => event.id === id)) throw Error('Unknown event: ' + id)
      const event = roadWindow(content, journey(campaign), id).event
      if (event?.id !== id) throw Error('Event is unavailable at this position: ' + id)
      forced.value = id
      return structuredClone(event)
    },
    clearEvent() {
      forced.value = undefined
    },
    road() {
      const current = road()
      return structuredClone({ offers: current.offers, event: current.event, forecast: current.forecast })
    },
    async proceed(key: string) {
      const current = road()
      const action = current.proceed(key)
      if (!current.actions.canExecute(action)) throw Error('Unavailable road offer')
      current.actions.execute(action)
      return save(current.actions.checkpoint.state)
    },
    async choose(key: string) {
      const current = road()
      const action = current.choose(key)
      if (!current.actions.canExecute(action)) throw Error('Unavailable event option')
      current.actions.execute(action)
      return save(current.actions.checkpoint.state)
    },
    reset: expedition.resetConsole,
  })
  onMounted(() => {
    window.expeditionDev = api
  })
  onUnmounted(() => {
    if (window.expeditionDev === api) delete window.expeditionDev
  })
}

declare global {
  interface Window {
    expeditionDev?: {
      status(): { ready: boolean; error: string; view: string; phase?: string }
      snapshot(): Checkpoint | undefined
      start(seed: string, families?: readonly string[]): Promise<Checkpoint>
      jump(wins: number, path?: readonly string[]): Promise<Checkpoint>
      cheat(options: Cheats): Promise<Checkpoint>
      events(): { id: string; available: boolean }[]
      forceEvent(id: string): NonNullable<ReturnType<typeof roadWindow>['event']>
      clearEvent(): void
      road(): Pick<ReturnType<typeof roadWindow>, 'offers' | 'event' | 'forecast'>
      proceed(key: string): Promise<Checkpoint>
      choose(key: string): Promise<Checkpoint>
      reset(): Promise<void>
    }
  }
}
