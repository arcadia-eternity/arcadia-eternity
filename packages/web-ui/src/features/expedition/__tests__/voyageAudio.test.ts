import { mount, flushPromises } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { h, inject, shallowRef, reactive } from 'vue'
import {
  expeditionMusic as music,
  journeyMusic,
  type ExpeditionContent,
  type Profile as RunProfile,
  type Run,
} from '@arcadia-eternity/expedition'
import ArchiveButton from '../ArchiveButton.vue'
import { useVoyageAudio } from '../voyageAudio'
import { arenaFinale } from '../arenaFinale'
import { useGameSettingStore } from '@/stores/gameSetting'

vi.mock('@/services/mediaLoader', () => ({ loadMedia: async () => new Blob() }))
vi.mock('../expeditionArt', () => ({ expeditionArt: (id: string) => id }))
vi.mock('@/stores/gameSetting', () => ({ useGameSettingStore: vi.fn() }))
const content = {
  index: { getSpecies: () => ({ num: 17 }) },
  world: { region: () => ({ leaders: [{ species: 'spt' }] }) },
} as unknown as ExpeditionContent
function state(kind: string, wins = 0, story = 'joseph'): Run {
  const phase = ['battle', 'wild', 'leader', 'trainer', 'champion', 'final'].includes(kind)
    ? {
        kind: 'battle',
        encounter: {
          kind,
          region: 'grass',
          enemies: [{ species: 'spt' }],
          capture: kind === 'leader' ? {} : undefined,
        },
      }
    : { kind }
  return { serial: 3, phase, story, path: ['grass'], wins } as unknown as Run
}
it('distinguishes clan leaders, invited challenges, guards and both final battles', () => {
  const track = (run: Run) => journeyMusic(content, run)
  expect(track(state('leader', 9))).toBe(music.spt)
  expect(track(state('leader', 8))).toBe(music.grass)
  const challenge = state('leader', 4)
  if (challenge.phase.kind !== 'battle') throw Error()
  challenge.phase.encounter.capture = undefined
  challenge.phase.encounter.invitation = true
  expect(track(challenge)).toBe(music.challenge)
  expect(track(state('reward', 56))).toBe(music.grass)
  for (const wins of [56, 57]) {
    expect(track(state('wild', wins))).toBe(music.psychic)
    expect(track(state('wild', wins, 'satan'))).toBe(music.purgatory)
  }
  expect(track(state('champion', 58))).toBe(music.champion)
  expect(track(state('final', 59))).toBe(music.joseph)
  expect(track(state('final', 59, 'satan'))).toBe(music.satan)
  expect(track(state('cleared', 60))).toBe(music.cleared)
  expect(track(state('failed', 3))).toBe(music.failed)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function mockPlayers() {
  const players: Player[] = []
  class Player extends EventTarget {
    loop = false
    paused = true
    currentTime = 0
    volume = 1
    muted = false
    constructor() {
      super()
      players.push(this)
    }
    play = vi.fn(async () => {
      this.paused = false
    })
    pause() {
      this.paused = true
    }
    removeAttribute() {}
    load() {}
  }
  vi.stubGlobal('Audio', Player)
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:test', revokeObjectURL: vi.fn() })
  return players
}

it('keeps the crash music through settlement, respects both channels and stops on the next match', async () => {
  vi.useFakeTimers()
  const settings = reactive({ mute: false, musicMute: false, soundMute: false, musicVolume: 50, soundVolume: 40 })
  vi.mocked(useGameSettingStore).mockReturnValue(settings as ReturnType<typeof useGameSettingStore>)
  const players = mockPlayers()
  const run = shallowRef<Run>(state('road'))
  const match = (id: string, seed: string) => ({ id, seed, flipped: false, red: 120, blue: 180 })
  const arena = { matches: [match('s17', 'flight'), match('s20', 'cats')], index: 0 } as NonNullable<Run['arena']>
  let cue!: (play: boolean) => void
  const spectator = {
    setup() {
      cue = inject(arenaFinale)!
      return () => null
    },
  }
  const wrapper = mount({
    setup() {
      useVoyageAudio(
        () => 'journey',
        () => run.value,
        () => content,
      )
      return () => (run.value.phase.kind === 'battle' ? h(spectator) : null)
    },
  })
  try {
    await flushPromises()
    const theme = players.find(player => player.loop)!
    theme.dispatchEvent(new Event('playing'))
    await vi.advanceTimersByTimeAsync(550)
    run.value = { ...state('wild'), arena }
    await flushPromises()
    expect(players.filter(p => !p.loop && !p.paused)).toHaveLength(0)
    cue(true)
    await flushPromises()
    const [voice, song] = players.filter(p => !p.loop && !p.paused)
    expect(voice.volume).toBeCloseTo(0.36)
    expect(song.volume).toBeCloseTo(0.39)
    expect(theme.volume).toBeLessThan(0.1)
    settings.soundMute = true
    run.value = { ...state('road'), arena: { ...arena } }
    await flushPromises()
    expect(voice.muted).toBe(true)
    expect(song).toMatchObject({ muted: false, paused: false })
    settings.musicMute = true
    await flushPromises()
    expect(song.muted).toBe(true)
    settings.musicMute = false
    run.value = { ...state('road'), arena: { ...arena, index: 1 } }
    await flushPromises()
    expect(song.paused).toBe(true)
    expect(voice.paused).toBe(true)
    expect(theme.volume).toBeCloseTo(0.5)
  } finally {
    wrapper.unmount()
  }
})

it('stops the old track before switching and mutes playing effects when volume is read-only', async () => {
  vi.spyOn(HTMLMediaElement.prototype, 'volume', 'set').mockImplementation(() => {})
  const settings = reactive({ mute: false, musicMute: false, soundMute: false, musicVolume: 20, soundVolume: 100 })
  vi.mocked(useGameSettingStore).mockReturnValue(settings as ReturnType<typeof useGameSettingStore>)
  const players = mockPlayers()
  const view = shallowRef<'home' | 'party'>('home')
  const wrapper = mount({
    setup() {
      const { interact } = useVoyageAudio(
        () => view.value,
        () => null,
        () => content,
      )
      return () => h('button', { onClick: interact })
    },
  })
  try {
    await flushPromises()
    const home = players.find(player => player.loop)!
    home.dispatchEvent(new Event('playing'))
    await wrapper.get('button').trigger('click')
    const effect = players.find(player => !player.loop && !player.paused)!
    expect(effect.muted).toBe(false)
    settings.soundVolume = 0
    await flushPromises()
    expect(effect.muted).toBe(true)
    expect(home.paused).toBe(false)
    view.value = 'party'
    await flushPromises()
    expect(home.paused).toBe(true)
    const party = players.find(player => player.loop && player !== home)!
    expect(party).toMatchObject({ paused: false, muted: false, volume: 1 })
    settings.musicVolume = 0
    await flushPromises()
    expect(party).toMatchObject({ paused: true, muted: true })
    settings.musicVolume = 100
    await flushPromises()
    expect(party).toMatchObject({ paused: false, muted: false })
  } finally {
    wrapper.unmount()
  }
  expect(players.every(player => player.paused)).toBe(true)
})

it('resumes an interrupted analyser on interaction and releases it on unmount', async () => {
  const settings = reactive({ mute: false, musicMute: false, soundMute: false, musicVolume: 20, soundVolume: 100 })
  vi.mocked(useGameSettingStore).mockReturnValue(settings as ReturnType<typeof useGameSettingStore>)
  const players = mockPlayers()
  const source = { connect: vi.fn(), disconnect: vi.fn() }
  const ctx = {
    state: 'running',
    destination: {},
    createAnalyser: () => ({}),
    createMediaElementSource: vi.fn(() => source),
    resume: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
  }
  vi.stubGlobal(
    'AudioContext',
    vi.fn(function () {
      return ctx
    }),
  )
  const run = state('road')
  const wrapper = mount({
    setup() {
      useVoyageAudio(
        () => 'journey',
        () => run,
        () => content,
      )
      return () => h('div')
    },
  })
  try {
    await flushPromises()
    const region = players.find(player => player.loop)!
    region.dispatchEvent(new Event('playing'))
    await flushPromises()
    expect(ctx.createMediaElementSource).toHaveBeenCalledWith(region)
    ctx.state = 'interrupted'
    document.dispatchEvent(new Event('pointerdown'))
    expect(ctx.resume).toHaveBeenCalledOnce()
  } finally {
    wrapper.unmount()
  }
  expect(source.disconnect).toHaveBeenCalledOnce()
  expect(ctx.close).toHaveBeenCalledOnce()
  document.dispatchEvent(new Event('pointerdown'))
  expect(ctx.resume).toHaveBeenCalledOnce()
})

it('keeps one theme across wild encounters, resumes it after trainers and announces actual playback once', async () => {
  vi.useFakeTimers()
  const settings = reactive({ mute: false, musicMute: false, soundMute: false, musicVolume: 50, soundVolume: 40 })
  vi.mocked(useGameSettingStore).mockReturnValue(settings as ReturnType<typeof useGameSettingStore>)
  const players = mockPlayers()
  const run = shallowRef(state('road'))
  const showModal = HTMLDialogElement.prototype.showModal
  HTMLDialogElement.prototype.showModal = vi.fn()
  const wrapper = mount(
    {
      setup() {
        const { notice } = useVoyageAudio(
          () => 'journey',
          () => run.value,
          () => content,
        )
        return () =>
          h('div', [
            h('output', notice.value?.title),
            h(ArchiveButton, { content, profile: { history: [] } as unknown as RunProfile }),
          ])
      },
    },
    {
      global: {
        stubs: {
          teleport: true,
          ArchiveGuide: true,
          ArchiveItems: true,
          ArchiveRecords: true,
          ExpeditionTypeChart: true,
        },
      },
    },
  )
  const change = async (kind: string) => {
    run.value = state(kind)
    await flushPromises()
  }
  try {
    await flushPromises()
    const region = players.find(a => a.loop)!
    expect(wrapper.get('output').text()).toBe('')
    region.dispatchEvent(new Event('playing'))
    await flushPromises()
    expect(wrapper.get('output').text()).toBe(music.grass.title)
    vi.advanceTimersByTime(3700)
    region.dispatchEvent(new Event('playing'))
    await change('wild')
    await change('reward')
    expect(wrapper.get('output').text()).toBe('')
    expect(players.filter(a => a.loop)).toHaveLength(1)
    region.currentTime = 25
    await change('trainer')
    vi.advanceTimersByTime(550)
    expect(region.paused).toBe(true)
    expect(players.filter(a => a.loop)).toHaveLength(2)
    players.at(-1)!.dispatchEvent(new Event('playing'))
    await flushPromises()
    expect(wrapper.get('output').text()).toBe('')
    await change('reward')
    const restored = players.at(-1)!
    expect(restored.currentTime).toBe(25)
    restored.dispatchEvent(new Event('playing'))
    vi.advanceTimersByTime(550)
    await flushPromises()
    expect(wrapper.get('output').text()).toBe('')
    expect(restored.volume).toBe(0.5)
    restored.currentTime = 36
    await wrapper.get('.archive-open').trigger('click')
    await flushPromises()
    players.at(-1)!.dispatchEvent(new Event('playing'))
    await flushPromises()
    expect(wrapper.get('output').text()).toBe('')
    const count = players.length
    for (const button of wrapper.findAll('nav button')) {
      await button.trigger('click')
      await flushPromises()
      expect(players).toHaveLength(count)
    }
    await wrapper.get('dialog').trigger('close')
    await flushPromises()
    const afterArchive = players.at(-1)!
    expect(afterArchive.currentTime).toBe(36)
    afterArchive.dispatchEvent(new Event('playing'))
    await flushPromises()
    expect(wrapper.get('output').text()).toBe('')
    run.value = { ...state('wild', 10), path: ['grass', 'water'] }
    await flushPromises()
    players.at(-1)!.dispatchEvent(new Event('playing'))
    await flushPromises()
    expect(wrapper.get('output').text()).toBe('少女与蝴蝶的小步舞曲 剧情1')
    run.value = state('road', 56)
    await flushPromises()
    players.at(-1)!.dispatchEvent(new Event('playing'))
    await flushPromises()
    expect(wrapper.get('output').text()).toBe(music.psychic.title)
    run.value = state('champion', 58)
    await flushPromises()
    players.at(-1)!.dispatchEvent(new Event('playing'))
    await flushPromises()
    expect(wrapper.get('output').text()).toBe('')
    run.value = state('final', 59)
    await flushPromises()
    players.at(-1)!.dispatchEvent(new Event('playing'))
    await flushPromises()
    expect(wrapper.get('output').text()).toBe('')
    await vi.advanceTimersByTimeAsync(500)
    expect(wrapper.get('output').text()).toBe(music.joseph.title)
    run.value = state('cleared', 60)
    await flushPromises()
    const ending = players.at(-1)!
    ending.dispatchEvent(new Event('playing'))
    await flushPromises()
    await vi.advanceTimersByTimeAsync(500)
    expect(wrapper.get('output').text()).toBe(music.cleared.title)
    settings.musicMute = true
    await flushPromises()
    expect(ending.paused).toBe(true)
    expect(wrapper.get('output').text()).toBe('')
  } finally {
    wrapper.unmount()
    HTMLDialogElement.prototype.showModal = showModal
  }
  expect(players.every(p => p.paused)).toBe(true)
})
