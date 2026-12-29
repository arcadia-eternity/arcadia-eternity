import { ref } from 'vue'
import type { BattleFullscreen } from '@/composition/battle/useBattleViewport'

interface ContainerState {
  orientation: 'portrait' | 'landscape'
  immersive: boolean
  safeArea: Record<'top' | 'right' | 'bottom' | 'left', number>
}

export interface ToyContainer {
  isSupport(ability: string): Promise<boolean>
  onContainerChange(listener: (state: ContainerState) => void): () => void
  getContainerState(): Promise<ContainerState>
  setContainerMode(mode: { orientation: 'landscape' | 'auto'; immersive: boolean }): Promise<void>
}

class ContainerTimeout extends Error {}

async function withDeadline<T>(operation: Promise<T>) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ContainerTimeout('Toy 容器响应超时')), 3000)
  })
  try {
    return await Promise.race([operation, expired])
  } finally {
    clearTimeout(timer)
  }
}

export function createToyFullscreen(onSafeArea?: (area: ContainerState['safeArea']) => void) {
  const supported = ref(false)
  const active = ref(false)
  let sdk: ToyContainer | undefined
  let previousImmersive: boolean | undefined
  let pending: { enter: boolean; done: Promise<void> } | undefined
  let observed: ContainerState | undefined
  let confirmMode: ((state: ContainerState) => void) | undefined
  let revision = 0

  function syncActive() {
    active.value = !!observed?.immersive && (previousImmersive !== undefined || observed.orientation === 'landscape')
  }

  function update(state: ContainerState) {
    revision++
    observed = state
    confirmMode?.(state)
    onSafeArea?.(state.safeArea)
    syncActive()
  }

  async function refresh(toy: ToyContainer) {
    const before = revision
    const state = await withDeadline(toy.getContainerState())
    if (revision === before) update(state)
    return observed ?? state
  }

  async function connect(toy: ToyContainer) {
    if (!(await withDeadline(toy.isSupport('getContainerState')))) return
    // Enter will retry the read before writing, even if the initial insets never arrive.
    await refresh(toy).catch(error => console.warn('Toy 容器读取失败', error))
    if (!(await withDeadline(toy.isSupport('setContainerMode')))) return
    sdk = toy
    supported.value = true
  }

  async function change(toy: ToyContainer, enter: boolean) {
    let previous = previousImmersive
    if (enter) {
      const state = await refresh(toy)
      if (active.value) return
      previous ??= state.immersive
    }
    // A matching event can be the only acknowledgement. Late SDK promises have
    // no state-changing continuations outside this request's race.
    const immersive = enter || (previous ?? false)
    let confirmed = false
    const event = new Promise<void>(resolve => {
      confirmMode = state => {
        if (state.immersive !== immersive) return
        confirmed = true
        resolve()
      }
    })
    try {
      // The SDK reports physical orientation, not the previous orientation lock.
      const write = toy.setContainerMode({ orientation: 'auto', immersive })
      await withDeadline(Promise.race([event, write]))
    } catch (error) {
      // Read back an uncertain write once. Never replay the command automatically.
      if (!confirmed && error instanceof ContainerTimeout) await Promise.race([event, refresh(toy)])
      if (!confirmed) throw error
    } finally {
      confirmMode = undefined
    }
    previousImmersive = enter ? previous : undefined
    syncActive()
    if (!confirmed) await refresh(toy)
  }

  function request(enter: boolean) {
    if (!sdk || pending) return pending?.done
    const done = change(sdk, enter)
      .catch(error => console.warn('Toy 容器切换失败', error))
      .finally(() => {
        pending = undefined
      })
    pending = { enter, done }
    return done
  }

  const fullscreen: BattleFullscreen = {
    supported,
    active,
    enter: () => request(true),
    exit: () => request(false),
    async restore() {
      if (pending && !pending.enter) return pending.done
      if (pending) await pending.done
      if (previousImmersive !== undefined) await request(false)
    },
  }
  return { fullscreen, connect, update }
}
