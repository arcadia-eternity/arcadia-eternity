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

it('credits only the matching departure when another branch used the same attempt number', () => {
  vi.useFakeTimers({ toFake: ['performance', 'setInterval', 'clearInterval'] })
  const saved = shallowRef<Checkpoint>()
  let stamp!: ReturnType<typeof usePlayClock>
  const page = mount({
    setup() {
      stamp = usePlayClock(saved, ref('journey'), ref(''))
    },
    template: '<div/>',
  })
  try {
    const profile = newProfile('shared')
    const previous = {
      seed: 'first',
      serial: 0,
      statistics: { elapsed: 8000, battles: 5 },
      story: 'test',
      path: [],
      starters: [],
      wins: 4,
      team: [],
      relics: {},
      cleared: false,
    }
    const active = { ...previous, seed: 'second', statistics: { elapsed: 1000, battles: 2 } }
    profile.history = [previous]
    const { relics, cleared: _cleared, ...position } = active
    const run = {
      ...position,
      modifiers: { relics },
      phase: { kind: 'road' as const },
      lead: 'pet',
      coins: 0,
      capsules: { regular: 0, great: 0, ultra: 0, rogue: 0, master: 0 },
    }
    saved.value = {
      format: 'arcadia.expedition',
      version: 1,
      revision: 'local',
      owner: { platform: 'lamp', account: 'test' },
      sequence: 0,
      campaign: { run, profile, attempts: 1 },
    }
    vi.advanceTimersByTime(2000)
    const ended = stamp({
      run: { ...run, phase: { kind: 'failed' } },
      profile: { ...profile, history: [active, previous] },
      attempts: 1,
    })
    expect(ended.run?.statistics).toMatchObject({ elapsed: 3000, battles: 2 })
    expect(ended.profile.history[0].statistics).toEqual(ended.run?.statistics)
    expect(ended.profile.history[1]).toEqual(previous)
    const other = { ...run, seed: 'other' }
    expect(stamp({ ...ended, run: other }).run).toEqual(other)
    saved.value = { ...saved.value, sequence: 1, campaign: { ...ended, run } }
    vi.advanceTimersByTime(5000)
    expect(stamp({ ...ended, run: { ...run, phase: { kind: 'failed' } } }).profile.history).toEqual(
      ended.profile.history,
    )
  } finally {
    page.unmount()
    vi.useRealTimers()
  }
})
