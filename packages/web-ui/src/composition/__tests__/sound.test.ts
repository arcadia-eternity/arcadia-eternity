import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, h, nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { registerMediaEnvironment } from '@/services/mediaLoader'
import { useMusic } from '../music'
import { setServerContentText } from '@/i18n/serverContent'
import { useSound } from '../sound'
import GameSettings from '@/components/battle/GameSettings.vue'
import { useGameSettingStore } from '@/stores/gameSetting'
import loadingEnterAudio from '@/assets/battle/sounds/loading-enter.mp3'
import type { baseSkillId } from '@arcadia-eternity/const'

const mocks = vi.hoisted(() => ({
  getSkill: vi.fn(),
  getSpecies: vi.fn(),
  lookupSkill: vi.fn(),
  lookupPet: vi.fn(),
  bytes: vi.fn(),
  serverFallback: true,
}))
vi.mock('@/stores/gameData', () => ({
  useGameDataStore: () => ({
    getSkill: mocks.getSkill,
    getSpecies: mocks.getSpecies,
    get serverFallback() {
      return mocks.serverFallback
    },
  }),
}))
vi.mock('@/stores/resource', () => ({
  useResourceStore: () => ({ getSkillSound: mocks.lookupSkill, getPetSoundByNum: mocks.lookupPet }),
}))
vi.mock('@/services/resourceTransport', async importOriginal => ({
  ...(await importOriginal<typeof import('@/services/resourceTransport')>()),
  readResourceBytes: mocks.bytes,
}))

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  mocks.serverFallback = true
  mocks.getSkill.mockReturnValue({ id: 'skill_qili' })
  mocks.getSpecies.mockReturnValue({ id: 'pet_dilan', num: 1 })
  mocks.lookupSkill.mockReturnValue('https://local.test/same-id.mp3')
  mocks.lookupPet.mockReturnValue('https://local.test/same-number.mp3')
})
afterEach(() => {
  setServerContentText(null)
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

class TestAudio extends EventTarget {
  volume = 1
  muted = false
  paused = true
  currentTime = 0
  play = vi.fn(async () => {
    this.paused = false
  })
  pause = vi.fn(() => {
    this.paused = true
  })
  removeAttribute = vi.fn()
  load = vi.fn()
}

function consumer() {
  let sound!: ReturnType<typeof useSound>
  const wrapper = mount(
    defineComponent({
      setup() {
        sound = useSound()
        return () => h('div')
      },
    }),
  )
  return { wrapper, sound }
}

it.each([
  ['1', 'https://seer2-resource.yuuinih.com/sound/pet/6.mp3', 'official-assets/resource/sound/pet/6.mp3'],
  ['', 'https://seer2-resource.yuuinih.com/sound/pet/6.mp3', 'https://seer2-resource.yuuinih.com/sound/pet/6.mp3'],
  ['1', 'https://creator.test/cry.mp3', 'https://creator.test/cry.mp3'],
])('resolves declared cries in static mode %s: %s', async (mode, source, expected) => {
  vi.stubEnv('VITE_STATIC_MODE', mode)
  vi.stubEnv('BASE_URL', './')
  mocks.getSpecies.mockReturnValue({ id: 'pet_xiuluosi', presentation: { cry: source } })
  mocks.bytes.mockRejectedValue(new Error('Stop after recording the requested URL'))
  const { wrapper, sound } = consumer()
  sound.playPetSound('pet_xiuluosi')
  await flushPromises()
  wrapper.unmount()
  expect(mocks.bytes).toHaveBeenCalledWith(new URL(expected, document.baseURI).href, expect.any(Object))
})

it('keeps missing remote skill/cry/victory media silent without consulting same-ID or numeric local media', async () => {
  vi.stubGlobal('Audio', vi.fn(TestAudio))
  setServerContentText({ species: [], skills: [], marks: [] })
  const { wrapper, sound } = consumer()
  sound.playSkillSound('skill_qili' as baseSkillId)
  sound.playPetSound('pet_dilan')
  await sound.prepareVictorySound()
  sound.playVictorySound()
  await flushPromises()
  expect(mocks.bytes).not.toHaveBeenCalled()
  expect(Audio).not.toHaveBeenCalled()
  expect(mocks.lookupSkill).not.toHaveBeenCalled()
  expect(mocks.lookupPet).not.toHaveBeenCalled()
  wrapper.unmount()
})

it('uses declared local skill audio, ignores missing cry declarations and consumes remote audio references', async () => {
  setServerContentText({ species: [], skills: [], marks: [] }, false)
  mocks.serverFallback = false
  mocks.getSkill.mockReturnValue({ id: 'skill_qili', presentation: { sfx: 'https://local.test/declared.mp3' } })
  const local = consumer()
  local.sound.playSkillSound('skill_qili' as baseSkillId)
  local.sound.playPetSound('pet_dilan')
  expect(mocks.lookupSkill).not.toHaveBeenCalled()
  await flushPromises()
  expect(mocks.bytes).toHaveBeenCalledWith('https://local.test/declared.mp3', expect.any(Object))
  expect(mocks.lookupPet).not.toHaveBeenCalled()
  local.wrapper.unmount()
  vi.clearAllMocks()
  mocks.serverFallback = true
  setServerContentText({ species: [], skills: [], marks: [] })
  mocks.getSkill.mockReturnValue({ id: 'skill_qili', presentation: { sfx: 'https://server.test/declared.ogg' } })
  mocks.bytes.mockResolvedValue(new Uint8Array([79, 103, 103, 83]))
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:owned-audio')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  vi.stubGlobal('Audio', vi.fn(TestAudio))
  const remote = consumer()
  remote.sound.playSkillSound('skill_qili' as baseSkillId)
  await flushPromises()
  expect(mocks.bytes).toHaveBeenCalledWith('https://server.test/declared.ogg', expect.any(Object))
  expect(Audio).toHaveBeenCalledExactlyOnceWith('blob:owned-audio')
  remote.wrapper.unmount()
})

function musicConsumer() {
  const tracks: TestAudio[] = []
  vi.stubGlobal(
    'Audio',
    class extends TestAudio {
      constructor() {
        super()
        tracks.push(this)
      }
    },
  )
  const catalog = { species: [], skills: [], marks: [] }
  registerMediaEnvironment(catalog, 'music-test', [
    { id: 'track', source: 'https://audio.test/track.ogg', tags: ['music'] },
  ])
  setServerContentText(catalog)
  mocks.bytes.mockResolvedValue(new Uint8Array([79, 103, 103, 83]))
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:music-test')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  let music!: ReturnType<typeof useMusic>
  const wrapper = mount(
    defineComponent({
      setup() {
        music = useMusic(false)
        return () => h('div')
      },
    }),
  )
  return { music, wrapper, tracks }
}

it('keeps mute and saved zero recoverable when the browser ignores volume changes', async () => {
  vi.spyOn(HTMLMediaElement.prototype, 'volume', 'set').mockImplementation(() => {})
  const settings = useGameSettingStore()
  const previous = { ...settings.$state }
  settings.$patch({ mute: false, musicMute: false, soundMute: false, musicVolume: 0, soundVolume: 20 })
  const { music, wrapper, tracks } = musicConsumer()
  const effects = consumer()
  const controls = mount(GameSettings, {
    global: { stubs: { DebugExport: true, SeerDialog: { template: '<div><slot /></div>' } } },
  })
  try {
    await flushPromises()
    music.startMusic()
    const track = tracks[0]!
    expect(track.muted).toBe(true)
    expect(track.play).not.toHaveBeenCalled()
    await controls.get('button[aria-label=游戏设置]').trigger('click')
    expect(controls.findAll('input[type=range]')).toHaveLength(0)
    const musicMute = controls.get('input[aria-label=音乐静音]')
    expect(musicMute.element).toHaveProperty('checked', true)
    await musicMute.setValue(false)
    expect(track).toMatchObject({ muted: false, paused: false, volume: 1 })
    effects.sound.playLoadingSound('enter')
    effects.sound.playLoadingSound('enter')
    expect(tracks).toHaveLength(3)
    settings.soundVolume = 0
    await nextTick()
    expect(tracks.slice(1).every(clip => clip.muted)).toBe(true)
    effects.sound.playLoadingSound('enter')
    expect(tracks).toHaveLength(3)
    settings.musicMute = true
    settings.soundVolume = 100
    await nextTick()
    expect(track.muted).toBe(true)
    expect(tracks.slice(1).every(clip => !clip.muted)).toBe(true)
    settings.mute = true
    await nextTick()
    expect(tracks.every(clip => clip.muted)).toBe(true)
  } finally {
    controls.unmount()
    effects.wrapper.unmount()
    wrapper.unmount()
    settings.$patch(previous)
  }
})

it('waits for native looping music, applies live settings and releases the media source', async () => {
  const { music, wrapper, tracks } = musicConsumer()
  const settings = useGameSettingStore()
  const previous = { mute: settings.mute, musicMute: settings.musicMute, musicVolume: settings.musicVolume }
  try {
    settings.$patch({ mute: false, musicMute: true, musicVolume: 30 })
    const ready = vi.fn()
    const pending = music.whenMusicReady().then(ready)
    await flushPromises()
    expect(tracks).toHaveLength(1)
    const track = tracks[0]!
    expect(track).toMatchObject({ loop: true, src: 'blob:music-test', muted: true, volume: 0.3 })
    expect(ready).not.toHaveBeenCalled()
    track.dispatchEvent(new Event('canplay'))
    await pending
    expect(ready).toHaveBeenCalledOnce()
    music.startMusic()
    expect(track.play).not.toHaveBeenCalled()
    settings.$patch({ musicMute: false, musicVolume: 60 })
    await nextTick()
    music.startMusic()
    expect(track.play).toHaveBeenCalledOnce()
    expect(track).toMatchObject({ muted: false, volume: 0.6 })
    track.currentTime = 4
    music.stopMusic()
    expect(track).toMatchObject({ paused: true, currentTime: 0 })
    expect(track.load).not.toHaveBeenCalled()
  } finally {
    wrapper.unmount()
    settings.$patch(previous)
  }
  expect(tracks[0]!.removeAttribute).toHaveBeenCalledWith('src')
  expect(tracks[0]!.load).toHaveBeenCalledOnce()
  expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:music-test')
})

it('retries blocked playback on user interaction only while music is requested', async () => {
  const { music, wrapper, tracks } = musicConsumer()
  const settings = useGameSettingStore()
  const previous = { mute: settings.mute, musicMute: settings.musicMute }
  try {
    settings.$patch({ mute: false, musicMute: false })
    await flushPromises()
    const track = tracks[0]!
    track.play.mockRejectedValueOnce(new DOMException('Blocked', 'NotAllowedError'))
    music.startMusic()
    await flushPromises()
    document.dispatchEvent(new Event('click'))
    expect(track.play).toHaveBeenCalledTimes(2)
    expect(track.paused).toBe(false)
    music.stopMusic()
    track.play.mockRejectedValueOnce(new DOMException('Blocked', 'NotAllowedError'))
    music.startMusic()
    await flushPromises()
    music.stopMusic()
    document.dispatchEvent(new Event('keydown'))
    expect(track.play).toHaveBeenCalledTimes(3)
  } finally {
    wrapper.unmount()
    settings.$patch(previous)
  }
})

it('unloads a rejected track before leaving the battle and reports the playback error', async () => {
  const { music, wrapper, tracks } = musicConsumer()
  try {
    const pending = music.whenMusicReady()
    await flushPromises()
    Object.assign(tracks[0]!, { error: { message: 'Invalid track' } })
    tracks[0]!.dispatchEvent(new Event('error'))
    await expect(pending).rejects.toThrow('Invalid track')
    expect(tracks[0]!.load).toHaveBeenCalledOnce()
    expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:music-test')
  } finally {
    wrapper.unmount()
  }
  expect(tracks[0]!.load).toHaveBeenCalledOnce()
  expect(URL.revokeObjectURL).toHaveBeenCalledOnce()
})

it('keeps readiness on the latest selection and ignores stale media events', async () => {
  const { music, wrapper, tracks } = musicConsumer()
  try {
    const ready = vi.fn()
    const pending = music.whenMusicReady().then(ready)
    await flushPromises()
    const next = { species: [], skills: [], marks: [] }
    registerMediaEnvironment(next, 'replacement', [
      { id: 'new-track', source: 'https://audio.test/other.ogg', tags: ['music'] },
    ])
    setServerContentText(next)
    await flushPromises()
    expect(tracks[0]!.load).toHaveBeenCalledOnce()
    tracks[0]!.dispatchEvent(new Event('error'))
    tracks[0]!.dispatchEvent(new Event('canplay'))
    await flushPromises()
    expect(ready).not.toHaveBeenCalled()
    expect(tracks[1]!.load).not.toHaveBeenCalled()
    tracks[1]!.dispatchEvent(new Event('canplay'))
    await pending
    expect(ready).toHaveBeenCalledOnce()
  } finally {
    wrapper.unmount()
  }
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2)
})

it('prepares the declared KO sound before the first playback and reuses its blob', async () => {
  const catalog = { species: [], skills: [], marks: [] }
  const source = 'https://audio.test/ko.ogg'
  registerMediaEnvironment(catalog, 'ko-test', [{ id: 'finish', source, tags: ['battle-ui:ko'] }])
  setServerContentText(catalog)
  const bytes = Promise.withResolvers<Uint8Array>()
  mocks.bytes.mockReturnValue(bytes.promise)
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:ko')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  const play = vi.fn(async () => {})
  vi.stubGlobal(
    'Audio',
    class extends TestAudio {
      play = play
    },
  )
  const { sound, wrapper } = consumer()
  try {
    const ready = vi.fn()
    const preparing = sound.prepareVictorySound().then(ready)
    await flushPromises()
    expect(mocks.bytes).toHaveBeenCalledWith(source, expect.any(Object))
    expect(ready).not.toHaveBeenCalled()
    bytes.resolve(new Uint8Array([79, 103, 103, 83]))
    await preparing
    expect(play).not.toHaveBeenCalled()
    sound.playVictorySound()
    expect(play).toHaveBeenCalledOnce()
    expect(create).toHaveBeenCalledOnce()
    expect(mocks.bytes).toHaveBeenCalledTimes(1)
  } finally {
    wrapper.unmount()
  }
})

it('plays bundled loading audio with the current settings and honors an active pack override', async () => {
  const catalog = { species: [], skills: [], marks: [] }
  const override = 'https://audio.test/loading-vanish.ogg'
  registerMediaEnvironment(catalog, 'loading-test', [
    { id: 'exit', source: override, tags: ['battle-ui:loading-vanish'] },
  ])
  setServerContentText(catalog)
  mocks.bytes.mockResolvedValue(new Uint8Array([79, 103, 103, 83]))
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:loading-vanish')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})

  const playback = vi.fn()
  vi.stubGlobal(
    'Audio',
    class extends TestAudio {
      constructor(source: string) {
        super()
        playback(source, this)
      }
    },
  )
  const settings = useGameSettingStore()
  const { sound, wrapper } = consumer()
  const previous = { soundVolume: settings.soundVolume, soundMute: settings.soundMute, mute: settings.mute }
  try {
    settings.$patch({ soundVolume: 35, soundMute: false, mute: false })
    sound.playLoadingSound('enter')
    expect(playback).toHaveBeenCalledWith(loadingEnterAudio, expect.objectContaining({ volume: 0.35, muted: false }))
    expect(mocks.bytes).not.toHaveBeenCalled()

    settings.soundMute = true
    sound.playLoadingSound('vanish')
    await nextTick()
    expect(mocks.bytes).not.toHaveBeenCalled()
    expect(playback.mock.calls[0]![1].muted).toBe(true)

    settings.soundMute = false
    sound.playLoadingSound('vanish')
    await flushPromises()
    expect(mocks.bytes).toHaveBeenCalledWith(override, expect.any(Object))
    expect(playback).toHaveBeenLastCalledWith(
      'blob:loading-vanish',
      expect.objectContaining({ volume: 0.35, muted: false }),
    )
  } finally {
    wrapper.unmount()
    settings.$patch(previous)
  }
  const enter = playback.mock.calls[0]![1] as TestAudio
  const vanish = playback.mock.calls[1]![1] as TestAudio
  expect(enter.removeAttribute).toHaveBeenCalledWith('src')
  expect(enter.load).toHaveBeenCalledOnce()
  expect(vanish.load).not.toHaveBeenCalled()
  vanish.dispatchEvent(new Event('ended'))
  vanish.dispatchEvent(new Event('error'))
  expect(vanish.removeAttribute).toHaveBeenCalledWith('src')
  expect(vanish.load).toHaveBeenCalledOnce()
  expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:loading-vanish')
})

it('stops a skipped commentary clip without silencing another sound owner', () => {
  vi.stubGlobal('Audio', vi.fn(TestAudio))
  const booth = consumer()
  const field = consumer()
  try {
    const reply = vi.fn()
    booth.sound.prepareBundledEffect('crowd.mp3')
    booth.sound.prepareBundledEffect('crowd.mp3')
    expect(Audio).toHaveBeenCalledOnce()
    expect(vi.mocked(Audio).mock.instances[0].play).not.toHaveBeenCalled()
    booth.sound.playBundledEffect('crowd.mp3', 1, 2, reply)
    field.sound.playBundledEffect('impact.mp3', 1, 1, reply)
    expect(Audio).toHaveBeenCalledTimes(2)
    const [crowd, impact] = vi.mocked(Audio).mock.instances
    expect(crowd.play).toHaveBeenCalledOnce()
    booth.sound.stopEffects()
    expect(crowd.pause).toHaveBeenCalledOnce()
    expect(impact.pause).not.toHaveBeenCalled()
    crowd.dispatchEvent(new Event('ended'))
    expect(reply).not.toHaveBeenCalled()
    impact.dispatchEvent(new Event('ended'))
    impact.dispatchEvent(new Event('ended'))
    expect(reply).toHaveBeenCalledOnce()
  } finally {
    booth.wrapper.unmount()
    field.wrapper.unmount()
  }
})

it('keeps the relative level of a bundled impact when volume changes and respects mute', async () => {
  vi.stubGlobal('Audio', vi.fn(TestAudio))
  const settings = useGameSettingStore()
  const { sound, wrapper } = consumer()
  const previous = { soundVolume: settings.soundVolume, soundMute: settings.soundMute, mute: settings.mute }
  try {
    settings.$patch({ soundVolume: 40, soundMute: false, mute: false })
    sound.playBundledEffect('trainee-shoulder.mp3', 0.5, 2)
    const clip = vi.mocked(Audio).mock.instances[0]
    expect(clip.playbackRate).toBe(2)
    expect(clip.volume).toBeCloseTo(0.2)
    settings.soundVolume = 20
    await nextTick()
    expect(clip.volume).toBeCloseTo(0.1)
    settings.soundMute = true
    await nextTick()
    expect(clip.muted).toBe(true)
    sound.playBundledEffect('bounce.mp3')
    expect(Audio).toHaveBeenCalledOnce()
    expect(mocks.bytes).not.toHaveBeenCalled()
  } finally {
    wrapper.unmount()
    settings.$patch(previous)
  }
})
