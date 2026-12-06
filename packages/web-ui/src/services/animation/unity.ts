import { layoutSwfBattleLayer, seerBattlePlacement } from './seerLayout'
import { closeSpineClipData } from '@seer-pet-anim/spine-bundle'
import type { SpinePlayer } from '@seer-pet-anim/spine-renderer'
import type { SwfPlayer } from '@seer-pet-anim/swf-renderer'
import type { UnityAnimation } from './unity.worker'
import { readAnimationBytes } from '../mediaLoader'
import type { AnimationPlayer, AnimationSource } from './player'

const defaults: Record<string, string> = {
  待机: 'standby',
  物理攻击: 'attack',
  特殊攻击: 'sa',
  属性攻击: 'cp',
  被打: 'hited',
  被暴击: 'hited',
  必杀: 'hidemove',
  个性出场: 'appear',
  变身效果: 'transform',
}

async function parseUnity({ signal, model, actions }: AnimationSource) {
  const [movie, materials] = await Promise.all([
    readAnimationBytes(model.source, 'unity', signal),
    model.materials && readAnimationBytes(model.materials, 'unity', signal),
  ])
  signal.throwIfAborted()
  const worker = new Worker(new URL('./unity.worker.ts', import.meta.url), { type: 'module' })
  const lifetime = AbortSignal.any([signal, AbortSignal.timeout(20000)])
  try {
    return await new Promise<UnityAnimation>((resolve, reject) => {
      lifetime.onabort = () => reject(lifetime.reason)
      worker.onerror = event => reject(Error(event.message))
      worker.onmessage = event => (event.data.error ? reject(Error(event.data.error)) : resolve(event.data.animation))
      worker.postMessage({ movie, materials, idle: actions?.待机 }, materials ? [movie, materials] : [movie])
    })
  } finally {
    lifetime.onabort = null
    worker.terminate()
  }
}

function placeOnStage(player: SwfPlayer | SpinePlayer, animation: UnityAnimation, preview: AnimationSource['preview']) {
  if (preview === 'asset') return
  if (!preview) {
    const camera = seerBattlePlacement(animation.kind)
    player.setFixedTransform(camera.position, { x: camera.pixelsPerUnitX, y: -camera.pixelsPerUnitY })
    return
  }
  const { x, y, width, height } = animation.pose
  const scale = Math.min(560 / width, 430 / height)
  player.setFixedTransform(
    { x: 415 - (x + width / 2) * scale, y: 420 + (y + height / 2) * scale },
    { x: scale, y: -scale },
  )
}

export function createUnityPlayer(input: AnimationSource): AnimationPlayer {
  const { layer, signal, emit } = input
  let player: SwfPlayer | SpinePlayer | undefined
  const instance = crypto.randomUUID()
  let animation: UnityAnimation | undefined
  let state = '待机',
    idle = '',
    playback = -1,
    hit = false
  const names = new Set<string>()
  const actions = { ...defaults }
  function dispose() {
    player?.destroy()
    player = undefined
    if (animation?.kind === 'spine') closeSpineClipData(animation.clip)
    else animation?.clip.atlas.close()
    animation = undefined
  }
  function rest() {
    if (!player) return
    state = '待机'
    playback = -1
    player.playSequence(idle, { loop: idle === 'standby' || idle === 'await' || idle === input.actions?.待机 })
    if (idle === 'attack' && actions.待机 !== idle) {
      player.gotoFrame(0)
      player.pause()
    }
  }
  async function mount() {
    const parsed = await parseUnity(input)
    animation = parsed
    signal.throwIfAborted()
    const options = { signal, mode: input.preview === 'asset' ? 'fit' : 'fixed', transparent: true } as const
    if (parsed.kind === 'spine') {
      const { SpinePlayer } = await import('@seer-pet-anim/spine-renderer')
      signal.throwIfAborted()
      player = new SpinePlayer()
      await player.mount(layer, parsed.clip, options)
    } else {
      const { SwfPlayer } = await import('@seer-pet-anim/swf-renderer')
      signal.throwIfAborted()
      if (!input.preview) layoutSwfBattleLayer(layer)
      player = new SwfPlayer()
      await player.mount(layer, parsed.clip, options)
    }
    signal.throwIfAborted()
    const canvas = player.getCanvas()
    canvas.dataset.animation = 'unity-mesh'
    canvas.dataset.unityKind = parsed.kind
    for (const row of player.getSequences()) if (row.playable) names.add(row.name)
    for (const [action, name] of Object.entries(input.actions ?? {})) {
      if (names.has(name)) actions[action] = name
    }
    idle = parsed.idle
    placeOnStage(player, parsed, input.preview)
    player.subscribe(event => {
      if (signal.aborted || event.playbackId !== playback) return
      if (event.type === 'marker' && !hit && /hit(?!ed)|damage|attackpoint/i.test(event.marker?.name ?? '')) {
        hit = true
        emit({ type: 'hit', state, instance })
      }
      if (event.type === 'complete') {
        const completed = state
        rest()
        emit({ type: 'complete', state: completed, instance })
      }
    })
    rest()
    return [...new Set(['待机', ...Object.keys(actions).filter(key => names.has(actions[key]))])]
  }
  return {
    async load() {
      try {
        return await mount()
      } catch (error) {
        dispose()
        throw error
      }
    },
    async setState(next, _effect, override) {
      if (!player) throw Error('动画尚未加载')
      if (next === '待机') return rest()
      const name = override && names.has(override) ? override : actions[next]
      const result = player.playSequence(name, { loop: false })
      if (!result.ok) throw Error('不可用的动画 ' + name)
      state = next
      hit = false
      playback = result.playbackId
    },
    supportsClip: clip => names.has(clip),
    getState: () => state,
    configure: bounds => {
      if (animation?.kind === 'swf' && !input.preview) layoutSwfBattleLayer(layer, bounds.reverse)
      layer.style.transform = bounds.reverse ? 'scaleX(-1)' : ''
    },
    dispose,
  }
}
