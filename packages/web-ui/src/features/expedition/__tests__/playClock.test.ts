import { mount } from '@vue/test-utils'
import { ref, shallowRef } from 'vue'
import { it, expect, vi } from 'vitest'
import { newProfile, type Checkpoint } from '@arcadia-eternity/expedition'
import { usePlayClock } from '../playClock'
import { duration } from '../statistics'

it('caches active time across reload and consumes it once at the next checkpoint', () => {
  vi.useFakeTimers({ toFake: ['performance', 'setInterval', 'clearInterval'] })
  const saved = shallowRef<Checkpoint>()
  const profile = newProfile('clock')
  let stamp!: ReturnType<typeof usePlayClock>
  const load = () =>
    mount({
      setup() {
        stamp = usePlayClock(saved, ref('home'), ref(''))
      },
      template: '<div/>',
    })
  let page = load()
  try {
    saved.value = {
      format: 'arcadia.expedition',
      version: 1,
      revision: 'local',
      owner: { platform: 'lamp', account: 'test' },
      sequence: 0,
      campaign: { run: null, profile, attempts: 0 },
    }
    vi.advanceTimersByTime(310000)
    expect(stamp(saved.value.campaign).profile.playMs).toBe(300000)
    window.dispatchEvent(new Event('keydown'))
    vi.advanceTimersByTime(5000)
    const before = saved.value
    page.unmount()
    saved.value = undefined
    page = load()
    saved.value = before
    const campaign = stamp(before.campaign)
    expect(campaign.profile.playMs).toBe(305000)
    saved.value = { ...before, sequence: 1, campaign }
    expect(stamp(campaign).profile.playMs).toBe(305000)
    expect(duration(305000)).toBe('00:05:05')
  } finally {
    page.unmount()
    vi.useRealTimers()
  }
})
