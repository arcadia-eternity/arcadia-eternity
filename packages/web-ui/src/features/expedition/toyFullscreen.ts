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

export function createToyFullscreen(onSafeArea?: (area: ContainerState['safeArea']) => void) {
  const supported = ref(false)
  const active = ref(false)
  let sdk: ToyContainer | undefined
  let previousImmersive: boolean | undefined
  let pending: Promise<void> | undefined
  let revision = 0

  function update(state: ContainerState) {
    revision++
    onSafeArea?.(state.safeArea)
    active.value = state.immersive && (previousImmersive !== undefined || state.orientation === 'landscape')
  }

  async function refresh(toy: ToyContainer) {
    const before = revision
    const state = await toy.getContainerState()
    if (revision === before) update(state)
    return state
  }

  async function connect(toy: ToyContainer) {
    if (!(await toy.isSupport('getContainerState'))) return
    await refresh(toy)
    if (!(await toy.isSupport('setContainerMode'))) return
    sdk = toy
    supported.value = true
  }

  async function change(toy: ToyContainer, enter: boolean) {
    if (enter) {
      const state = await refresh(toy)
      if (active.value) return
      await toy.setContainerMode({ orientation: 'auto', immersive: true })
      previousImmersive ??= state.immersive
    } else {
      // The SDK reports physical orientation, not the previous orientation lock.
      await toy.setContainerMode({ orientation: 'auto', immersive: previousImmersive ?? false })
      previousImmersive = undefined
    }
    await refresh(toy)
  }

  function request(enter: boolean) {
    if (!sdk || pending) return pending
    pending = change(sdk, enter)
      .catch(error => console.warn('Toy 容器切换失败', error))
      .finally(() => {
        pending = undefined
      })
    return pending
  }

  const fullscreen: BattleFullscreen = {
    supported,
    active,
    enter: () => request(true),
    exit: () => request(false),
    async restore() {
      if (pending) await pending
      if (previousImmersive !== undefined) await request(false)
    },
  }
  return { fullscreen, connect, update }
}
