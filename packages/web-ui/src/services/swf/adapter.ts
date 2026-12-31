import { trackPlayer } from './playerDiagnostics'
import { observeSwfRatio } from './quality'
import { validateSwfFile } from '@arcadia-eternity/schema'
import { readSwfRuntime } from './assets'
import playerDocument from './swf-player.html?raw'
import {
  validSwfFrame,
  validSwfFrameIdentity,
  type SwfFrame,
  type SwfFrameAck,
  validSwfEvent,
  SWF_STATES,
  type SwfBounds,
  type SwfBytes,
  type SwfCommand,
  type SwfEventHandler,
  type SwfPlayer,
} from './protocol'
interface DesktopBridge {
  create(options: { instance: string }): Promise<unknown>
  send(command: SwfCommand): Promise<unknown>
  bounds(options: { instance: string; width: number; height: number }): Promise<unknown>
  onFrame(callback: (value: unknown) => void): () => void
  ackFrame(value: SwfFrameAck): void
  dispose(options: { instance: string }): Promise<unknown>
  onEvent(callback: (value: unknown) => void): () => void
}
let preferCanvas: boolean | undefined

export function prefersCanvas() {
  return (preferCanvas ??= usesSwiftShader())
}

function usesSwiftShader() {
  try {
    const context = document.createElement('canvas').getContext('webgl2')
    if (!context) return false
    try {
      const info = context.getExtension('WEBGL_debug_renderer_info')
      return !!info && /SwiftShader/i.test(context.getParameter(info.UNMASKED_RENDERER_WEBGL))
    } finally {
      context.getExtension('WEBGL_lose_context')?.loseContext()
    }
  } catch {
    return false
  }
}

export function createSwfPlayer(element: HTMLElement, onEvent: SwfEventHandler): SwfPlayer {
  const instance = crypto.randomUUID()
  let task = 0,
    loadSequence = 0,
    seq = 0,
    incoming = 0,
    disposed = false,
    current = '待机',
    frame: HTMLIFrameElement | undefined,
    port: MessagePort | undefined,
    timer: ReturnType<typeof setTimeout> | undefined,
    resolve: ((states: string[]) => void) | undefined,
    reject: ((error: Error) => void) | undefined,
    received = 0,
    epoch = Date.now()
  let loading: AbortController | undefined
  let nativeCreated: Promise<unknown> | undefined
  let nativeReady = false
  let nativeLoaded = false
  let ratio = 0
  let sentRatio = 0
  function updateRatio(value: number) {
    ratio = value
    if (!nativeLoaded || sentRatio === ratio) return
    sentRatio = ratio
    send({ ...command({ type: 'resolution' }), ratio } as SwfCommand)
  }
  let pendingConfiguration: SwfBounds | undefined
  let boundsFrame: number | undefined
  let lastBounds = ''
  let canvas: HTMLCanvasElement | undefined
  let context: CanvasRenderingContext2D | undefined
  let pendingReady: string[] | undefined
  let paintedTask = 0
  let lastFrame = 0
  let decoding = false
  let pendingFrame: SwfFrame | undefined
  const acknowledgements = new Set<string>()
  const acknowledge = (value: SwfFrameAck) => {
    const key = `${value.task}:${value.frame}`
    if (acknowledgements.has(key)) return
    acknowledgements.add(key)
    if (acknowledgements.size > 64) acknowledgements.delete(acknowledgements.values().next().value!)
    if (typeof desktop?.ackFrame === 'function') desktop.ackFrame({ instance, task: value.task, frame: value.frame })
  }
  let diagnostics: ReturnType<typeof trackPlayer> | undefined
  const finishReady = () => {
    if (!pendingReady || (desktop && paintedTask !== task)) return
    if (timer) clearTimeout(timer)
    diagnostics?.ready(pendingReady.length)
    resolve?.(pendingReady)
    resolve = undefined
    reject = undefined
    pendingReady = undefined
  }
  const publishNativeBounds = () => {
    if (!desktop || !nativeReady || disposed) return
    const bounds = { instance, width: element.clientWidth || 1, height: element.clientHeight || 1 }
    const key = JSON.stringify(bounds)
    if (lastBounds !== key) {
      lastBounds = key
      const owner = task
      void desktop.bounds(bounds).catch(() => {
        if (owner === task) fail('Desktop playback bounds unavailable')
      })
    }
  }
  const updateNativeBounds = () => {
    if (!desktop || !nativeReady || disposed) return
    publishNativeBounds()
    boundsFrame = requestAnimationFrame(updateNativeBounds)
  }
  const desktop = (window as Window & { arcadiaSwf?: DesktopBridge }).arcadiaSwf
  const cleanup = () => {
    diagnostics?.finish('disposed')
    diagnostics = undefined
    loading?.abort()
    if (timer) clearTimeout(timer)
    port?.close()
    port = undefined
    if (frame) {
      frame.onload = null
      frame.remove()
    }
    frame = undefined
    if (canvas) {
      canvas.width = canvas.height = 0
      canvas.remove()
    }
    canvas = undefined
    context = undefined
    pendingReady = undefined
    paintedTask = 0
    lastFrame = 0
    if (pendingFrame) acknowledge(pendingFrame)
    pendingFrame = undefined
  }
  const fail = (message: string, notify = true) => {
    if (disposed) return
    diagnostics?.finish('failed')
    if (notify) onEvent({ v: 1, instance, task, seq: ++incoming, type: 'error', message: message.slice(0, 240) })
    if (boundsFrame !== undefined) cancelAnimationFrame(boundsFrame)
    boundsFrame = undefined
    if (nativeCreated) void desktop?.dispose({ instance }).catch(() => {})
    nativeCreated = undefined
    nativeReady = false
    nativeLoaded = false
    lastBounds = ''
    task++
    reject?.(new Error(message))
    resolve = undefined
    reject = undefined
    cleanup()
  }
  const receive = (value: unknown) => {
    if (
      disposed ||
      !validSwfEvent(value) ||
      value.instance !== instance ||
      value.task !== task ||
      value.seq <= incoming
    )
      return
    if (Date.now() - epoch > 1000) {
      epoch = Date.now()
      received = 0
    }
    if (++received > 60) {
      fail('Playback callback rate exceeded')
      return
    }
    incoming = value.seq
    if (value.type === 'ready') {
      nativeLoaded = true
      updateRatio(ratio)
      if (pendingConfiguration) {
        configure(pendingConfiguration)
        pendingConfiguration = undefined
      }
      if (desktop && paintedTask !== task) diagnostics?.stage('waiting-frame')
      pendingReady = value.states
      finishReady()
    }
    if (value.type === 'complete') current = '待机'
    if (value.type === 'error') fail(value.message, false)
    onEvent(value)
  }
  const drawFrame = async (value: SwfFrame) => {
    decoding = true
    let bitmap: ImageBitmap | undefined
    const target = canvas
    try {
      bitmap = await createImageBitmap(new Blob([value.png as Uint8Array<ArrayBuffer>], { type: 'image/png' }))
      if (disposed || value.task !== task || target !== canvas || !canvas || !context) return
      if (bitmap.width !== value.width || bitmap.height !== value.height)
        throw new Error('Invalid decoded frame dimensions')
      const resized = canvas.width !== value.canvasWidth || canvas.height !== value.canvasHeight
      if (
        (paintedTask !== task || resized) &&
        (value.x !== 0 || value.y !== 0 || value.width !== value.canvasWidth || value.height !== value.canvasHeight)
      )
        throw new Error('Desktop playback requires a full initial frame')
      if (resized) {
        canvas.width = value.canvasWidth
        canvas.height = value.canvasHeight
      }
      context.clearRect(value.x, value.y, value.width, value.height)
      context.drawImage(bitmap, value.x, value.y)
      diagnostics?.paint(canvas.width, canvas.height)
      paintedTask = task
      finishReady()
    } catch {
      if (!disposed && value.task === task && target === canvas) fail('Desktop playback frame unavailable')
    } finally {
      bitmap?.close()
      acknowledge(value)
      decoding = false
      const next = pendingFrame
      pendingFrame = undefined
      if (next) {
        if (!disposed && next.task === task) void drawFrame(next)
        else acknowledge(next)
      }
    }
  }
  const receiveFrame = (value: unknown) => {
    if (!validSwfFrameIdentity(value) || value.instance !== instance) return
    if (disposed || value.task !== task || value.frame <= lastFrame) {
      acknowledge(value)
      return
    }
    if (!validSwfFrame(value)) {
      acknowledge(value)
      fail('Invalid desktop playback frame')
      return
    }
    lastFrame = value.frame
    if (decoding) {
      if (pendingFrame) acknowledge(pendingFrame)
      pendingFrame = value
    } else void drawFrame(value)
  }
  const unsubscribe = typeof desktop?.onEvent === 'function' ? desktop.onEvent(receive) : undefined
  const unsubscribeFrames = typeof desktop?.onFrame === 'function' ? desktop.onFrame(receiveFrame) : undefined
  const command = (value: Omit<SwfCommand, 'v' | 'instance' | 'task' | 'seq'>) =>
    ({ v: 1 as const, instance, task, seq: ++seq, ...value }) as SwfCommand
  const send = (value: SwfCommand) => {
    if (desktop)
      void desktop.send(value).catch(() => {
        if (value.task === task) fail('Desktop playback unavailable')
      })
    else port?.postMessage(value)
  }
  function configure(bounds: SwfBounds) {
    if (disposed) return
    if (!nativeLoaded) {
      pendingConfiguration = bounds
      return
    }
    // Mirror in stage coordinates. Device emulation can resize the child viewport independently.
    if (frame) {
      frame.style.transform = bounds.reverse ? 'scaleX(-1)' : ''
      return
    }
    send({ ...command({ type: 'configure' }), bounds } as SwfCommand)
    publishNativeBounds()
  }
  const unexpectedNavigation = () => fail('Playback document navigated')
  return {
    async load(bytes: SwfBytes) {
      if (disposed) throw new Error('Playback disposed')
      // Validation may finish out of order. Only the newest request can replace the active task.
      const sequence = ++loadSequence
      for (const file of [bytes.container, bytes.movie]) {
        await validateSwfFile(file)
        if (disposed) throw new Error('Playback disposed')
        if (sequence !== loadSequence) throw new Error('Playback replaced')
      }
      reject?.(new Error('Playback replaced'))
      cleanup()
      task++
      incoming = 0
      const loadingTask = task
      const attempt = trackPlayer(desktop ? 'desktop' : 'iframe', bytes.movie.byteLength, !!bytes.timeline)
      diagnostics = attempt
      nativeLoaded = false
      loading = new AbortController()
      const ready = new Promise<string[]>((yes, no) => {
        resolve = yes
        reject = no
      })
      void ready.catch(() => {})
      try {
        const runtime = desktop ? undefined : await readSwfRuntime(loading.signal, 'playback')
        if (disposed || loadingTask !== task) throw new Error('Playback replaced')
        // Network reads have their own idle timeout. Start the player clock once the runtime is available.
        timer = setTimeout(() => fail('Animation loading timed out'), 5 * 60_000)
        observeSwfRatio(updateRatio, loading.signal)
        sentRatio = ratio
        const load = { ...command({ type: 'load' }), bytes, runtime, ratio } as SwfCommand
        attempt.stage('creating')
        if (desktop) {
          if (
            typeof desktop.onFrame !== 'function' ||
            typeof desktop.ackFrame !== 'function' ||
            typeof createImageBitmap !== 'function'
          )
            throw new Error('Desktop frame playback unavailable')
          canvas = document.createElement('canvas')
          canvas.dataset.swfPlayer = instance
          canvas.style.cssText = 'display:block;width:100%;height:100%;pointer-events:none;background:transparent'
          context = canvas.getContext('2d') ?? undefined
          if (!context) throw new Error('Desktop canvas playback unavailable')
          element.append(canvas)
          nativeCreated ??= desktop.create({ instance })
          await nativeCreated
          if (disposed || loadingTask !== task) throw new Error('Playback replaced')
          nativeReady = true
          if (boundsFrame === undefined) updateNativeBounds()
          attempt.stage('loading')
          send(load)
        } else {
          frame = document.createElement('iframe')
          frame.setAttribute('sandbox', 'allow-scripts')
          frame.setAttribute(
            'allow',
            "autoplay *; camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'; fullscreen 'none'",
          )
          frame.referrerPolicy = 'no-referrer'
          frame.title = '精灵动画'
          frame.style.cssText = 'border:0;width:100%;height:100%;pointer-events:none;background:transparent'
          frame.srcdoc = playerDocument
          const child = frame
          child.onload = () => {
            if (disposed || frame !== child || loadingTask !== task) return
            child.onload = unexpectedNavigation
            const channel = new MessageChannel()
            port = channel.port1
            port.onmessage = e => receive(e.data)
            port.start()
            const preferCanvas = prefersCanvas()
            attempt.preferCanvas(preferCanvas)
            attempt.stage('loading')
            child.contentWindow?.postMessage({ type: 'arcadia-swf-connect', preferCanvas }, '*', [channel.port2])
            port.postMessage(load)
          }
          element.append(child)
        }
      } catch (error) {
        if (!disposed && loadingTask === task) fail(error instanceof Error ? error.message : 'Playback failed')
      }
      return ready
    },
    async setState(state: string, effect?: ArrayBuffer, clip?: string) {
      if (disposed || !SWF_STATES.includes(state as (typeof SWF_STATES)[number]))
        throw new Error('Invalid animation state')
      // An invalid optional VFX is dropped; the attack itself still plays.
      if (effect)
        effect = await validateSwfFile(effect).then(
          () => effect,
          () => undefined,
        )
      if (disposed) throw new Error('Playback disposed')
      current = state
      send({ ...command({ type: 'play' }), state, ...(clip && { clip }), ...(effect && { effect }) } as SwfCommand)
    },
    getState: () => current,
    configure,
    stop() {
      current = '待机'
      if (!disposed) send(command({ type: 'stop' }))
    },
    dispose() {
      if (disposed) return
      // Desktop releases the native instance through desktop.dispose below; a dispose command would race it.
      if (!desktop) send(command({ type: 'dispose' }))
      disposed = true
      if (boundsFrame !== undefined) cancelAnimationFrame(boundsFrame)
      reject?.(new Error('Playback disposed'))
      cleanup()
      unsubscribe?.()
      unsubscribeFrames?.()
      if (nativeCreated) void desktop?.dispose({ instance }).catch(() => {})
    },
  }
}
