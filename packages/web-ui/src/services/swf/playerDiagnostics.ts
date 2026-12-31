type Backend = 'direct' | 'desktop' | 'iframe'
type Stage = 'runtime' | 'creating' | 'loading' | 'waiting-states' | 'waiting-frame' | 'ready'
type Attempt = {
  backend: Backend
  stage: Stage
  timeline: boolean
  movieBytes: number
  started: number
  changed: number
  ended?: number
  outcome?: 'failed' | 'disposed' | 'retry'
  readyMs?: number
  states?: number
  canvasPreferred?: boolean
  frames?: number
  lastFrame?: number
  width?: number
  height?: number
}

// Keep only numeric observations and fixed enums. No references to players, URLs or buffers.
const active = new Set<Attempt>()
const recent: Attempt[] = []

export function trackPlayer(backend: Backend, movieBytes: number, timeline: boolean) {
  const started = performance.now()
  const row: Attempt = { backend, movieBytes, timeline, started, changed: started, stage: 'runtime' }
  active.add(row)
  function stage(value: Stage) {
    if (row.ended !== undefined || value === row.stage) return
    row.stage = value
    row.changed = performance.now()
  }
  return {
    stage,
    preferCanvas(value: boolean) {
      row.canvasPreferred = value
    },
    ready(states: number) {
      stage('ready')
      row.states = states
      row.readyMs = Math.round(row.changed - started)
    },
    paint(width: number, height: number) {
      row.frames = (row.frames ?? 0) + 1
      row.lastFrame = performance.now()
      row.width = width
      row.height = height
    },
    finish(outcome: NonNullable<Attempt['outcome']>) {
      if (!active.delete(row)) return
      row.ended = performance.now()
      row.outcome = outcome
      recent.unshift(row)
      if (recent.length > 8) recent.pop()
    },
  }
}

export function playerSnapshot() {
  const now = performance.now()
  const snapshot = ({ started, changed, ended, lastFrame, ...details }: Attempt) => ({
    ...details,
    elapsedMs: Math.round((ended ?? now) - started),
    stageMs: Math.round((ended ?? now) - changed),
    endedAgoMs: ended === undefined ? undefined : Math.round(now - ended),
    lastFrameAgeMs: lastFrame === undefined ? undefined : Math.round((ended ?? now) - lastFrame),
  })
  return { active: Array.from(active, snapshot), recent: recent.map(snapshot) }
}

export function clearPlayerDiagnostics() {
  active.clear()
  recent.length = 0
}
