import { traceSwfPlaybackError, trackSwfLoad } from '../diagnostics'
import { createSwfPlayer } from '../swf/adapter'
import { flashBattleTransform, framePlayerTransform, layoutSwfBattleLayer } from './seerLayout'
import { loadMedia, readAnimationBytes, type MediaSource } from '../mediaLoader'
import { readSwfContainer } from '../swf/assets'
import { SWF_STATES, type SwfBounds } from '../swf/protocol'
import type { BattleRenderer, SpeciesPresentation } from '@arcadia-eternity/schema'

export interface AnimationPlayer {
  load(): Promise<string[]>
  setState(state: string, effect?: ArrayBuffer, clip?: string): Promise<void>
  supportsClip(clip: string): boolean
  getState(): string
  configure(bounds: SwfBounds): void
  dispose(): void
}
export type PlaybackEvent =
  { type: 'complete' | 'hit'; state: string; instance: string; duration?: number } | { type: 'error' }
export type AnimationModel = {
  renderer: BattleRenderer
  source: MediaSource
  materials?: MediaSource
}
export type AnimationSource = {
  swfPlayer?: typeof createSwfPlayer
  model: AnimationModel
  preview?: 'team' | 'asset'
  actions?: SpeciesPresentation['actions']
  signal: AbortSignal
  layer: HTMLElement
  emit: (event: PlaybackEvent) => void
}
export async function createAnimationPlayer(input: AnimationSource): Promise<AnimationPlayer> {
  const {
    model: { renderer, source },
    actions,
    signal,
    layer,
    emit,
  } = input
  if (renderer === 'unity-mesh') {
    const { createUnityPlayer } = await import('./unity')
    signal.throwIfAborted()
    return createUnityPlayer(input)
  }
  const timeline = renderer === 'flash-timeline'
  const battleTimeline = timeline && !input.preview
  if (battleTimeline) layoutSwfBattleLayer(layer)
  let logical = '',
    actual = ''
  let ready = false
  const player = (input.swfPlayer ?? createSwfPlayer)(layer, event => {
    if (event.type === 'ready') return
    if (event.type === 'error') {
      // During startup the adapter also rejects load() with the same error.
      if (ready && !signal.aborted) traceSwfPlaybackError(event.message)
      return emit({ type: 'error' })
    }
    emit({ ...event, state: event.state === actual ? logical : event.state })
  })
  let supported: string[] = []
  return {
    async load() {
      const progress = trackSwfLoad(signal)
      try {
        const bytes = timeline
          ? await Promise.all([readAnimationBytes(source, 'swf', signal), readSwfContainer(signal, true)]).then(
              ([movie, container]) => ({ movie, container, timeline: input.preview ?? flashBattleTransform }),
            )
          : await loadMedia('swf', source, signal, 'deferred')
        signal.throwIfAborted()
        progress.starting()
        const battleMovie = renderer === 'seer2-swf' && !input.preview
        supported = await player.load(battleMovie ? { ...bytes, moviePlacement: framePlayerTransform } : bytes)
        if (!supported.length) throw Error('动画缺少可用动作')
        if (timeline && actions?.待机) await player.setState('待机', undefined, actions.待机)
        const extra = SWF_STATES.filter(state => {
          const clip = actions?.[state]
          return clip && (timeline || supported.includes(clip))
        })
        ready = true
        progress.ready()
        return [...new Set([...supported, ...extra])]
      } catch (error) {
        progress.fail(error)
        throw error
      }
    },
    async setState(state, effect, clip) {
      const target = clip ?? actions?.[state]
      logical = state
      actual = !timeline && target && supported.includes(target) ? target : state
      await player.setState(actual, effect, timeline ? target : undefined)
    },
    supportsClip: clip => timeline || supported.includes(clip),
    configure(bounds) {
      if (battleTimeline) layoutSwfBattleLayer(layer, bounds.reverse)
      player.configure(bounds)
    },
    getState: () => (player.getState() === actual ? logical : player.getState()),
    dispose: player.dispose,
  }
}
