import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useManagementAccessStore } from '../managementAccess'
import { rememberManagementDiscovery } from '@/services/managementSession'

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
})
describe('management navigation discovery', () => {
  it('does not contact any server for an anonymous offline player', async () => {
    const fetcher = vi.spyOn(globalThis, 'fetch')
    await useManagementAccessStore().check('https://offline.example')
    expect(fetcher).not.toHaveBeenCalled()
    expect(useManagementAccessStore().allowed).toBe(false)
    fetcher.mockRestore()
  })
  it('recovers the navigation entry after a deployment, only after a fresh administrator check', async () => {
    vi.useFakeTimers()
    const endpoint = 'https://reboot.example'
    rememberManagementDiscovery(endpoint)
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({}, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ principalId: 'owner', csrfToken: 'csrf' }))
      .mockResolvedValueOnce(Response.json({ isAdministrator: true }))
    try {
      const access = useManagementAccessStore()
      const pending = access.check(endpoint)
      await vi.advanceTimersByTimeAsync(500)
      expect(access.allowed).toBe(false)
      await vi.runAllTimersAsync()
      await pending
      expect(access.allowed).toBe(true)
      expect(fetcher.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
        '/api/management/v1/session',
        '/api/management/v1/session',
        '/api/management/v1/capabilities',
      ])
    } finally {
      fetcher.mockRestore()
      vi.useRealTimers()
    }
  })

  it('does not treat a forged local discovery hint as management permission', async () => {
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response(JSON.stringify({ error: { code: 'MANAGEMENT_UNAUTHENTICATED' } }), { status: 401 }),
      )
    rememberManagementDiscovery('https://forged.example')
    await useManagementAccessStore().check('https://forged.example')
    expect(fetcher).toHaveBeenCalled()
    expect(useManagementAccessStore().allowed).toBe(false)
    fetcher.mockRestore()
  })
})
