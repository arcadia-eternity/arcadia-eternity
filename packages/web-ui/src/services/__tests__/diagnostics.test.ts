import { createApp, effectScope } from 'vue'
import { expect, it, vi, afterEach } from 'vitest'
import {
  diagnosticReport,
  diagnosticSummary,
  installDiagnostics,
  traceError,
  traceEvent,
  trackSwfLoad,
  useDiagnosticSection,
} from '../diagnostics'

afterEach(() => vi.unstubAllGlobals())

it('keeps bounded, independent snapshots and releases the live context on unmount', () => {
  const scope = effectScope()
  let turn = 3
  scope.run(() => useDiagnosticSection('battle', () => ({ turn })))
  for (let i = 0; i < 60; i++) traceEvent('submit', { sequence: i })
  for (let i = 0; i < 16; i++) traceError('expedition', Error('Stale expedition save'))
  const report = diagnosticReport({})
  turn++
  expect(diagnosticReport({}).battle?.turn).toBe(4)
  scope.stop()
  traceEvent('submit', { sequence: 60 })
  expect(report.battle?.turn).toBe(3)
  expect(diagnosticReport({}).battle).toBeUndefined()
  expect(report.events).toHaveLength(48)
  expect(report.events[0]?.sequence).toBe(12)
  expect(report.events.at(-1)?.sequence).toBe(59)
  expect(report.errors).toHaveLength(12)
  expect(diagnosticSummary(report)).toContain('stale-save')
})

it('omits exception text, links, local paths and credentials, without consuming browser errors', () => {
  const app = createApp({ render: () => null })
  app.mount(document.createElement('div'))
  // Deliver synthetic errors only to the listeners under test, not Vitest's uncaught exception handler.
  vi.stubGlobal('window', new EventTarget())
  app.use(installDiagnostics)
  const error = new TypeError('Bearer secret')
  error.stack = [
    'TypeError: Bearer secret',
    '    at fn (https://secret.local/assets/app-hash.js?token=secret:12:34)',
    '    at file:///Users/secret/private.ts:3:6',
    '    at https://secret.local/src/pages/battlePage.vue:10:11',
  ].join('\n')
  const event = new ErrorEvent('error', { error, cancelable: true })
  window.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(false)
  const report = diagnosticReport({})
  expect(report.errors.at(-1)).toMatchObject({ kind: 'TypeError', frames: 'app-hash.js:12:34 battlePage.vue:10:11' })
  expect(JSON.stringify(report) + diagnosticSummary(report)).not.toMatch(/secret|Bearer|private.ts/)
  app.unmount()
  window.dispatchEvent(event)
  expect(diagnosticReport({}).errors).toEqual([])
})

it('distinguishes SWF resource failures from startup and ignores late results after unmount', () => {
  const app = createApp({ render: () => null })
  app.use(installDiagnostics)
  app.mount(document.createElement('div'))
  const { signal } = new AbortController()
  const pending = trackSwfLoad(signal)
  trackSwfLoad(signal).fail(Error('Failed to fetch'))
  const report = diagnosticReport({})
  expect(report.swf).toMatchObject({ assets: 1, starting: 0, failures: 1 })
  expect(diagnosticSummary(report)).toContain('swf-assets · Error · fetch-failed')
  app.unmount()
  pending.fail(Error('late'))
  expect(diagnosticReport({}).errors).toEqual([])
  expect(diagnosticSummary(diagnosticReport({}))).not.toContain('SWF')
})
