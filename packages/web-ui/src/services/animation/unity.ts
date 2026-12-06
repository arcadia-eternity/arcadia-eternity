import type { SwfClipData } from '@seer-pet-anim/swf-bundle'
import { SwfPlayer } from '@seer-pet-anim/swf-renderer'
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

async function parseMesh({ signal, model }: AnimationSource): Promise<SwfClipData> {
  const [movie, materials] = await Promise.all([
    readAnimationBytes(model.source, 'unity', signal),
    model.materials && readAnimationBytes(model.materials, 'unity', signal),
  ])
  signal.throwIfAborted()
  const worker = new Worker(new URL('./unity.worker.ts', import.meta.url), { type: 'module' })
  const lifetime = AbortSignal.any([signal, AbortSignal.timeout(20000)])
  try {
    return await new Promise<SwfClipData>((resolve, reject) => {
      lifetime.onabort = () => reject(lifetime.reason)
      worker.onerror = event => reject(Error(event.message))
      worker.onmessage = event => (event.data.error ? reject(Error(event.data.error)) : resolve(event.data.clip))
      worker.postMessage({ movie, materials }, materials ? [movie, materials] : [movie])
    })
  } finally {
    lifetime.onabort = null
    worker.terminate()
  }
}
export function createMeshPlayer(input: AnimationSource): AnimationPlayer {
  const { layer, signal, emit } = input
  const player = new SwfPlayer()
  const instance = crypto.randomUUID()
  let clip: SwfClipData | undefined
  let state = '待机',
    idle = '',
    playback = -1,
    hit = false
  const names = new Set<string>()
  const actions = { ...defaults }
  function rest() {
    state = '待机'
    playback = -1
    player.playSequence(idle, { loop: idle === 'standby' || idle === 'await' || idle === input.actions?.待机 })
    if (idle === 'attack' && actions.待机 !== idle) {
      player.gotoFrame(0)
      player.pause()
    }
  }
  return {
    async load() {
      const parsed = await parseMesh(input)
      if (signal.aborted) {
        parsed.atlas.close()
        signal.throwIfAborted()
      }
      clip = parsed
      await player.mount(layer, clip, { signal, mode: 'fixed', transparent: true })
      signal.throwIfAborted()
      const canvas = player.getCanvas()
      canvas.dataset.animation = 'unity-mesh'
      for (const row of player.getSequences()) if (row.playable) names.add(row.name)
      for (const [action, name] of Object.entries(input.actions ?? {})) {
        if (names.has(name)) actions[action] = name
      }
      idle = [actions.待机, 'await', 'attack', ...names].find(name => names.has(name)) ?? ''
      if (!idle) throw Error('缺少可用动画')
      // Use one reference pose for the whole sequence so attacks retain their movement.
      const vertices = clip.sequences.find(row => row.name === idle)?.frames[0]?.mesh.positions
      if (!vertices?.length) throw Error('缺少待机网格')
      let left = Infinity,
        right = -Infinity,
        top = -Infinity,
        bottom = Infinity
      for (let i = 0; i < vertices.length; i += 2) {
        left = Math.min(left, vertices[i])
        right = Math.max(right, vertices[i])
        bottom = Math.min(bottom, vertices[i + 1])
        top = Math.max(top, vertices[i + 1])
      }
      const scale = Math.min((clip.pixelsPerUnit ?? 100) * 3, 245 / Math.max(right - left, top - bottom))
      player.setFixedTransform(
        { x: 415 - ((left + right) * scale) / 2, y: 440 + ((bottom + top) * scale) / 2 },
        { x: scale, y: -scale },
      )
      player.subscribe(event => {
        if (signal.aborted || event.playbackId !== playback) return
        if (event.type === 'marker' && !hit && /hit|damage|attackpoint/i.test(event.marker?.name ?? '')) {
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
    },
    async setState(next, _effect, override) {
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
      layer.style.transform = bounds.reverse ? 'scaleX(-1)' : ''
    },
    dispose() {
      player.destroy()
      clip?.atlas.close()
    },
  }
}
