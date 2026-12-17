import { sha256Hex } from '@arcadia-eternity/const'
import { validateSwfFile } from '@arcadia-eternity/schema'
import { SWF_STATES, type SwfEventHandler, type SwfPlayer } from './protocol'

interface Movie extends HTMLElement {
  ruffle(): { load(options: object): Promise<void>; resume(): void; suspend(): void }
  getAvailableStates?(): string[]
  setState(state: string): void
  setClip?(state: string, clip: string): void
  armEffect?(url: string): void
  clearEffect?(): void
}
interface Runtime {
  createPlayer(): Movie
}

let runtime: Promise<Runtime> | undefined
function loadRuffle() {
  return (runtime ??= new Promise<Runtime>((resolve, reject) => {
    const root = new URL(import.meta.env.BASE_URL + 'ruffle/', location.href)
    const host = window as Window & { RufflePlayer?: { config: object; newest?(): Runtime } }
    host.RufflePlayer = { config: { publicPath: root.href, polyfills: false } }
    const script = document.createElement('script')
    script.src = new URL('ruffle.js', root).href
    const digest = __RUFFLE_RUNTIME_SHA256__['ruffle.js']
    script.integrity = 'sha256-' + btoa(digest.replace(/../g, hex => String.fromCharCode(parseInt(hex, 16))))
    script.onload = script.onerror = () => {
      script.remove()
      const player = host.RufflePlayer?.newest?.()
      if (player) resolve(player)
      else {
        runtime = undefined
        reject(Error('动画播放器加载失败'))
      }
    }
    document.head.append(script)
  }))
}

function movieUrl(bytes: ArrayBuffer) {
  return URL.createObjectURL(new Blob([bytes], { type: 'application/x-shockwave-flash' }))
}

// Each sprite owns one movie. Both sides share Ruffle, including during a switch.
export function createDirectSwfPlayer(
  layer: HTMLElement,
  emit: SwfEventHandler,
  movieHashes: ReadonlySet<string>,
  preferCanvas: boolean,
): SwfPlayer {
  const trustedMovie = (bytes: ArrayBuffer) => movieHashes.has(sha256Hex(new Uint8Array(bytes)))
  const instance = crypto.randomUUID()
  let player: Movie | undefined
  let movie = '',
    effect = '',
    current = '待机'
  let active = false,
    hit = false,
    disposed = false,
    seq = 0
  function receive({ source, data }: MessageEvent) {
    if (source !== window || data?.instanceId !== instance || !active || data.state !== current) return
    const event = { v: 1 as const, instance, task: 1, state: current }
    if (data.type === 'hit' && !hit) {
      hit = true
      emit({ ...event, seq: ++seq, type: 'hit' })
    } else if (data.type === 'animationComplete') {
      active = false
      current = '待机'
      emit({
        ...event,
        seq: ++seq,
        type: 'complete',
        duration: Math.min(60000, Math.max(0, Number(data.duration) || 0)),
      })
    }
  }
  function dispose() {
    disposed = true
    window.removeEventListener('message', receive)
    player?.remove()
    player = undefined
    if (movie) URL.revokeObjectURL(movie)
    if (effect) URL.revokeObjectURL(effect)
    movie = effect = ''
  }
  return {
    async load({ movie: bytes, container, timeline }) {
      if (!trustedMovie(bytes)) throw Error('精灵动画与客户端清单不符')
      const [ruffle] = await Promise.all([loadRuffle(), validateSwfFile(container), validateSwfFile(bytes)])
      if (disposed) throw Error('Playback disposed')
      const placement = typeof timeline === 'object' ? timeline : undefined
      movie = movieUrl(bytes)
      player = ruffle.createPlayer()
      player.style.cssText = 'display:block;width:100%;height:100%;pointer-events:none;background:transparent'
      layer.append(player)
      window.addEventListener('message', receive)
      try {
        await player.ruffle().load({
          data: new Uint8Array(container),
          parameters: {
            url: movie,
            instanceId: instance,
            scale: 'noscale',
            forceHttps: 'false',
            offsetX: String(placement?.x ?? 275),
            offsetY: String(placement?.y ?? 160),
            scaleX: String(placement?.scale ?? 1.1),
            scaleY: String(placement?.scale ?? 1.1),
            preview: typeof timeline === 'string' ? timeline : '',
          },
          ...(preferCanvas && { preferredRenderer: 'canvas' }),
          allowScriptAccess: true,
          autoplay: 'on',
          unmuteOverlay: 'hidden',
          splashScreen: false,
          menu: false,
          wmode: 'transparent',
          salign: 'TL',
          openUrlMode: 'deny',
        })
        const deadline = performance.now() + 5 * 60_000
        while (!disposed && performance.now() < deadline) {
          const available = player.getAvailableStates?.()
          if (available?.length) return SWF_STATES.filter(state => available.includes(state))
          await new Promise(resolve => setTimeout(resolve, 100))
        }
        throw Error('动画未就绪')
      } catch (error) {
        dispose()
        throw error
      }
    },
    async setState(state, bytes, clip) {
      if (!player || !SWF_STATES.some(value => value === state)) return
      current = state
      hit = false
      active = true
      player.ruffle().resume()
      if (effect) URL.revokeObjectURL(effect)
      effect = ''
      if (bytes && player.armEffect && trustedMovie(bytes)) {
        effect = movieUrl(bytes)
        player.armEffect(effect)
      }
      if (clip && player.setClip) player.setClip(state, clip)
      else player.setState(state)
    },
    configure({ reverse }) {
      if (player) player.style.transform = reverse ? 'scaleX(-1)' : ''
    },
    getState: () => current,
    stop() {
      current = '待机'
      active = false
      player?.clearEffect?.()
      player?.ruffle().suspend()
    },
    dispose,
  }
}
