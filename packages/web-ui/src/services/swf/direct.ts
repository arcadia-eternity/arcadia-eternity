import { trackPlayer } from './playerDiagnostics'
import { traceError } from '../diagnostics'
import { hasNativePlayer } from './assets'
import { observeSwfRatio } from './quality'
import { sha256Hex } from '@arcadia-eternity/const'
import { validateSwfFile } from '@arcadia-eternity/schema'
import { createSwfPlayer, prefersCanvas } from './adapter'
import { loadBundledRuffle, type BundledMovie } from './bundledRuffle'
import { SWF_STATES, type SwfEventHandler, type SwfPlayer, type SwfBounds, type SwfBytes } from './protocol'

function movieUrl(bytes: ArrayBuffer) {
  return URL.createObjectURL(new Blob([bytes], { type: 'application/x-shockwave-flash' }))
}

// Each sprite owns one movie. The application supplies a build-time allowlist once per scene.
export function createBundledSwfFactory(movieHashes: Iterable<string>): typeof createSwfPlayer {
  const trusted = new Set(movieHashes)
  return (layer, emit) => createPlayer(layer, emit, trusted)
}

function createPlayer(layer: HTMLElement, emit: SwfEventHandler, trusted: ReadonlySet<string>): SwfPlayer {
  const instance = crypto.randomUUID()
  const controller = new AbortController()
  const { signal } = controller
  let player: BundledMovie | undefined
  let isolated: SwfPlayer | undefined
  let bounds: SwfBounds | undefined
  let movie = '',
    effect = '',
    current = '待机'
  let active = false,
    hit = false,
    started = false,
    seq = 0,
    action = 0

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
        duration: Number.isFinite(data.duration) ? Math.min(60000, Math.max(0, data.duration)) : 0,
      })
    }
  }
  function clearEffect() {
    if (effect) {
      player?.clearEffect?.()
      URL.revokeObjectURL(effect)
      effect = ''
    }
  }
  let attempt: ReturnType<typeof trackPlayer> | undefined
  const direct = new AbortController()
  function dispose() {
    if (signal.aborted) return
    controller.abort()
    isolated?.dispose()
    releaseDirect()
  }
  function releaseDirect() {
    if (direct.signal.aborted) return
    attempt?.finish('disposed')
    direct.abort()
    active = false
    window.removeEventListener('message', receive)
    clearEffect()
    player?.remove()
    player = undefined
    if (movie) URL.revokeObjectURL(movie)
  }
  function configure(value: SwfBounds) {
    bounds = value
    if (isolated) isolated.configure(value)
    if (player) player.style.transform = value.reverse ? 'scaleX(-1)' : ''
  }

  function loadIsolated(bytes: SwfBytes) {
    isolated = createSwfPlayer(layer, emit)
    if (bounds) isolated.configure(bounds)
    return isolated.load(bytes)
  }

  return {
    async load(bytes) {
      signal.throwIfAborted()
      if (started) throw Error('Playback already started')
      started = true
      const data = bytes.movie.slice(0)
      const container = bytes.container.slice(0)
      const timeline = bytes.timeline
      if (!trusted.has(sha256Hex(new Uint8Array(data)))) return loadIsolated(bytes)
      if (sha256Hex(new Uint8Array(container)) !== __SWF_CONTAINER_SHA256__[timeline ? 'timeline' : 'movie'])
        throw Error('SWF container does not match this client build')
      const placement = typeof timeline === 'object' ? timeline : bytes.moviePlacement
      if (placement && ![placement.x, placement.y, placement.scale].every(Number.isFinite))
        throw Error('Invalid timeline placement')
      await Promise.all([validateSwfFile(data), validateSwfFile(container)])
      signal.throwIfAborted()
      const desktop = hasNativePlayer()
      const diagnostics = trackPlayer('direct', data.byteLength, !!timeline)
      attempt = diagnostics
      // A stalled in-page runtime must not keep desktop sprites on their posters for a whole battle.
      const start = async () => {
        const ruffle = await loadBundledRuffle()
        direct.signal.throwIfAborted()
        movie = movieUrl(data)
        observeSwfRatio(ratio => {
          Object.assign(window, { __arcadiaSwfRatio: ratio })
        }, direct.signal)
        diagnostics.stage('creating')
        player = ruffle.createPlayer()
        player.style.cssText = 'display:block;width:100%;height:100%;pointer-events:none;background:transparent'
        if (bounds) configure(bounds)
        layer.append(player)
        window.addEventListener('message', receive)
        const canvas = prefersCanvas()
        diagnostics.preferCanvas(canvas)
        diagnostics.stage('loading')
        await player.ruffle().load({
          data: new Uint8Array(desktop ? container.slice(0) : container),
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
          preferredRenderer: canvas ? 'canvas' : 'webgl',
          allowScriptAccess: true,
          autoplay: 'on',
          unmuteOverlay: 'hidden',
          splashScreen: false,
          menu: false,
          wmode: 'transparent',
          salign: 'TL',
          openUrlMode: 'deny',
          maxExecutionDuration: 5,
        })
        diagnostics.stage('waiting-states')
        const deadline = performance.now() + 5 * 60_000
        while (performance.now() < deadline) {
          direct.signal.throwIfAborted()
          const available = player.getAvailableStates?.()
          if (available?.length) {
            const states = SWF_STATES.filter(state => available.includes(state))
            diagnostics.ready(states.length)
            return states
          }
          await new Promise(resolve => setTimeout(resolve, 100))
        }
        throw Error('动画未就绪')
      }
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        if (!desktop) return await start()
        const timeout = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(Error('动画未就绪')), 15_000)
          direct.signal.addEventListener('abort', () => reject(direct.signal.reason), { once: true })
        })
        return await Promise.race([start(), timeout])
      } catch (error) {
        diagnostics.finish(desktop ? 'retry' : 'failed')
        releaseDirect()
        if (signal.aborted || !desktop) throw error
        traceError('swf-desktop-retry', error)
        return loadIsolated({ movie: data, container, timeline })
      } finally {
        clearTimeout(timer)
      }
    },
    async setState(state, bytes, clip) {
      signal.throwIfAborted()
      if (isolated) return isolated.setState(state, bytes, clip)
      if (!player || !SWF_STATES.some(value => value === state)) throw Error('Invalid animation state')
      const request = ++action
      const vfx = bytes?.slice(0)
      const useEffect =
        vfx &&
        trusted.has(sha256Hex(new Uint8Array(vfx))) &&
        (await validateSwfFile(vfx).then(
          () => true,
          () => false,
        ))
      if (signal.aborted || request !== action) return
      current = state
      hit = false
      active = true
      player.ruffle().resume()
      clearEffect()
      if (useEffect && player.armEffect) {
        effect = movieUrl(vfx)
        player.armEffect(effect)
      }
      if (clip && clip.length <= 100 && player.setClip) player.setClip(state, clip)
      else player.setState(state)
    },
    configure,
    getState: () => isolated?.getState() ?? current,
    stop() {
      action++
      current = '待机'
      active = false
      isolated?.stop()
      clearEffect()
      player?.ruffle().suspend()
    },
    dispose,
  }
}
