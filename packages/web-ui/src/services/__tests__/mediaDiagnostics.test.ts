import { afterEach, expect, it, vi } from 'vitest'
import { diagnosticReport, diagnosticSummary } from '../diagnostics'
import { mediaSnapshot } from '../mediaDiagnostics'
import { readMediaBytes } from '../mediaLoader'
import { startMediaPreload } from '../mediaPreloadProgress'
import { clearPlayerDiagnostics, trackPlayer } from '../swf/playerDiagnostics'

afterEach(() => {
  clearPlayerDiagnostics()
  vi.unstubAllGlobals()
})

it('counts verified SWF cache reads, shared loads and writes without leaking media keys', async () => {
  const bytes = Uint8Array.of(70, 87, 83, 9, 8, 0, 0, 0)
  const readMediaCache = vi.fn().mockResolvedValueOnce(bytes).mockResolvedValue(null)
  const writeMediaCache = vi.fn().mockRejectedValue(new DOMException('private-name', 'QuotaExceededError'))
  vi.stubGlobal('arcadiaDesktop', { readMediaCache, writeMediaCache })
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(bytes.slice())),
  )
  const environment = { scope: 'private-name', resources: [], hashes: new Map<string, string>() }
  const read = (id: string) => readMediaBytes('https://private-name.test/' + id + '.swf', { environment, kind: 'swf' })
  const snapshot = () => diagnosticReport({}, mediaSnapshot())
  const first = snapshot()
  await Promise.all([read('first'), read('first')])
  await read('first')
  await read('second')
  const report = snapshot()
  expect(first.media?.cache.swf.memoryHits).toBe(0)
  expect(report.media?.cache).toMatchObject({
    backend: 'desktop',
    pendingReads: 0,
    pendingWrites: 0,
    swf: {
      storedHits: 1,
      memoryHits: 1,
      sharedReads: 1,
      storedMisses: 1,
      sourceReads: 1,
      writeErrors: 1,
      quotaErrors: 1,
    },
  })
  expect(diagnosticSummary(report)).toContain('持久命中 1')
  expect(JSON.stringify(report)).not.toContain('private-name')
})

it('keeps bounded, detached player history and omits preload labels and media names', () => {
  const batch = startMediaPreload('private-path', 2, new AbortController().signal)
  try {
    const attempt = trackPlayer('direct', 8192, false)
    attempt.stage('waiting-states')
    const report = diagnosticReport({}, mediaSnapshot())
    attempt.finish('retry')
    expect(report.players.active[0]?.stage).toBe('waiting-states')
    expect(report.players.recent).toHaveLength(0)
    expect(diagnosticSummary(report)).toContain('当前播放 · direct · waiting-states')
    expect(JSON.stringify(report)).not.toContain('private-path')
    expect(diagnosticSummary(diagnosticReport({}))).toContain('近期播放 · direct · waiting-states · retry')
    for (let i = 0; i < 10; i++) trackPlayer('iframe', i, false).finish('disposed')
    const { players } = diagnosticReport({})
    expect(players.active).toHaveLength(0)
    expect(players.recent).toHaveLength(8)
    expect(players.recent[0]?.movieBytes).toBe(9)
  } finally {
    batch.finish()
  }
})
