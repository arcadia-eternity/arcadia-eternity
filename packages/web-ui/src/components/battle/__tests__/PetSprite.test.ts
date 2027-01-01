import { flushPromises, mount } from '@vue/test-utils'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { sha256Hex } from '@arcadia-eternity/const'
import { SkinReleaseSchema } from '@arcadia-eternity/schema'
import { prepareSkins } from '@/services/skins'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { diagnosticReport, diagnosticSummary } from '@/services/diagnostics'
import PetSprite from '../PetSprite.vue'
import { setServerContentText } from '@/i18n/serverContent'
import unknownPet from '@/assets/icons/unknown-pet.svg'
import { createSwfPlayer } from '@/services/swf/adapter'
import { registerMediaEnvironment } from '@/services/mediaLoader'
import { readResourceBytes } from '@/services/resourceTransport'
function moviePresentation(source: string, fallback?: string) {
  return { battle: { renderer: 'seer2-swf' as const, source, fallback } }
}
const pending = vi.hoisted(() => ({
  resolve: undefined as ((states: string[]) => void) | undefined,
  reject: undefined as ((error: Error) => void) | undefined,
  dispose: vi.fn(),
}))
vi.mock('@/services/swf/adapter', () => ({
  createSwfPlayer: vi.fn(() => ({
    load: () =>
      new Promise((yes, no) => {
        pending.resolve = yes
        pending.reject = no
      }),
    configure: vi.fn(),
    setState: vi.fn(),
    dispose: pending.dispose,
  })),
}))
vi.mock('@/services/resourceTransport', async importOriginal => ({
  ...(await importOriginal<typeof import('@/services/resourceTransport')>()),
  readResourceBytes: vi.fn(async () => new Uint8Array([70, 87, 83, 9, 8, 0, 0, 0])),
}))
beforeEach(() => {
  setServerContentText(null)
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(new Uint8Array([70, 87, 83, 9, 8, 0, 0, 0]))),
  )
  vi.clearAllMocks()
})
afterEach(() => {
  setServerContentText(null)
  vi.unstubAllGlobals()
})
describe('official Seer 1 skins', () => {
  const pack = SkinReleaseSchema.parse(
    JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../../../../packs/base/skins.json'), 'utf8')),
  )

  it.each(['seer1-90-70', 'seer1-90-9999', 'seer1-178-1069'])(
    'plays the extra attack for %s only on climax',
    async id => {
      const { actions, battle } = pack.skins.find(row => row.id === id)!
      const sprite = mount(PetSprite, { props: { presentation: { actions, battle } } })
      await flushPromises()
      pending.resolve?.(['待机', '物理攻击'])
      await sprite.vm.movieReady
      expect(sprite.vm.availableState).toContain('必杀')
      const player = vi.mocked(createSwfPlayer).mock.results[0]!.value
      type State = Parameters<typeof sprite.vm.setState>[0]
      await sprite.vm.setState('必杀' as State)
      expect(player.setState).toHaveBeenCalledWith('必杀', undefined, 'attack1')
      await sprite.vm.setState('物理攻击' as State)
      expect(player.setState).toHaveBeenLastCalledWith('物理攻击', undefined, undefined)
      sprite.unmount()
    },
  )

  it('faces the opponent with a Seer 1 portrait and restores the default facing on fallback', async () => {
    const png = new Uint8Array(24)
    png.set([137, 80, 78, 71, 13, 10, 26, 10])
    png.set([73, 72, 68, 82], 12)
    png[19] = png[23] = 1
    vi.mocked(readResourceBytes).mockResolvedValueOnce(png)
    const fixture = structuredClone(pack)
    fixture.resources.find(row => row.id === 'seer1:portrait:70')!.sha256 = sha256Hex(png)
    const installation = prepareSkins({ pack: fixture, urls: {} }, 'test')
    const skin = installation.skins.find(row => row.id === 'seer1-90-9999')!
    const sprite = mount(PetSprite, { props: { presentation: { portrait: unknownPet }, skin, imageOnly: true } })
    try {
      await flushPromises()
      expect(sprite.get('img').element.style.transform).toBe('scaleX(-1)')
      await sprite.setProps({ reverse: true })
      expect(sprite.get('.battle-pet-fallback').classes()).toContain('battle-pet-fallback--reverse')
      expect(sprite.get('img').element.style.transform).toBe('scaleX(-1)')
      await sprite.get('img').trigger('error')
      expect(sprite.get('img').attributes('src')).toBe(unknownPet)
      expect(sprite.get('img').element.style.transform).toBe('')
    } finally {
      sprite.unmount()
      installation.release()
    }
  })
})

describe('isolated PetSprite readiness', () => {
  it('accepts a per-skill clip even when the movie lacks that category', async () => {
    const skin = {
      key: 'demo#swap',
      id: 'swap',
      species: 'pet_example',
      name: '换招',
      source: 'demo',
      version: '1.0.0',
      skills: { skill_example: { action: '物理攻击' } },
    }
    const sprite = mount(PetSprite, { props: { presentation: moviePresentation('/pet.swf'), skin } })
    await flushPromises()
    pending.resolve?.(['待机', '物理攻击'])
    await sprite.vm.ready
    const category = '特殊攻击' as Parameters<typeof sprite.vm.canPlaySkill>[0]
    expect(sprite.vm.canPlaySkill(category, 'skill_example')).toBe(true)
    expect(sprite.vm.canPlaySkill(category, 'skill_unknown')).toBe(false)
    const player = vi.mocked(createSwfPlayer).mock.results[0]!.value
    await sprite.vm.setState('闪避' as typeof category)
    expect(player.setState).not.toHaveBeenCalled()
    await sprite.vm.setState(category, undefined, 'skill_example')
    expect(player.setState).toHaveBeenCalledWith('物理攻击', undefined, undefined)
    sprite.unmount()
  })
  it('retains pose and portrait after a failed poster and movie, even when the base is recomputed', async () => {
    const skin = {
      key: 'demo#layered',
      id: 'layered',
      species: 'pet_example',
      name: '分层回退',
      source: 'demo',
      version: '1.0.0',
      scale: 0.7,
      portrait: unknownPet,
      ...moviePresentation('/bad-movie.swf', '/bad-poster.png'),
    }
    const sprite = mount(PetSprite, { props: { presentation: moviePresentation('/base.swf'), skin } })
    await flushPromises()
    expect(sprite.get('img').attributes('src')).toBe(unknownPet)
    expect(createSwfPlayer).toHaveBeenCalledOnce()
    pending.reject?.(new Error('bad movie'))
    await flushPromises()
    await sprite.setProps({ presentation: moviePresentation('/base.swf') })
    await flushPromises()
    expect(createSwfPlayer).toHaveBeenCalledOnce()
    expect(sprite.get('img').attributes('src')).toBe(unknownPet)
    expect(sprite.get('[data-skin="demo#layered"]').attributes('style')).toContain('scale(0.7)')
    await sprite.get('img').trigger('load')
    await sprite.vm.ready
    sprite.unmount()
  })
  it('announces each playback start so a replaced cast can release its wait', async () => {
    const sprite = mount(PetSprite, { props: { presentation: moviePresentation('/pet.swf') } })
    await flushPromises()
    pending.resolve?.(['待机', '物理攻击', '被打'])
    await sprite.vm.ready
    const state = '物理攻击' as Parameters<typeof sprite.vm.setState>[0]
    await sprite.vm.setState(state)
    await sprite.vm.setState('被打' as typeof state)
    expect(sprite.emitted('animateStart')).toEqual([[{ state }], [{ state: '被打' }]])
    sprite.unmount()
  })
  it('waits for bounded bytes and player readiness', async () => {
    const sprite = mount(PetSprite, { props: { presentation: moviePresentation('/pet.swf') } })
    await flushPromises()
    const ready = vi.fn()
    void sprite.vm.ready.then(ready)
    expect(createSwfPlayer).toHaveBeenCalledOnce()
    expect(ready).not.toHaveBeenCalled()
    pending.resolve?.(['待机'])
    await flushPromises()
    expect(ready).toHaveBeenCalledOnce()
    expect(sprite.vm.availableState).toEqual(['待机'])
    sprite.unmount()
    expect(pending.dispose).toHaveBeenCalled()
  })
  it('defers recovered states until the battle task ends', async () => {
    const sprite = mount(PetSprite, { props: { presentation: moviePresentation('/pet.swf'), allowRecovery: false } })
    await flushPromises()
    pending.resolve?.(['待机'])
    await flushPromises()
    expect(sprite.vm.availableState).toEqual([])
    await sprite.setProps({ allowRecovery: true })
    expect(sprite.vm.availableState).toEqual(['待机'])
    sprite.unmount()
  })
  it('hands a completed attack directly to the prepared form even while recovery is locked', async () => {
    const sprite = mount(PetSprite, { props: { presentation: moviePresentation('/normal.swf') } })
    await flushPromises()
    pending.resolve?.(['待机', '合体攻击'])
    await sprite.vm.ready
    await sprite.setProps({ allowRecovery: false, nextPresentation: moviePresentation('/awakened.swf') })
    await flushPromises()
    expect(createSwfPlayer).toHaveBeenCalledTimes(2)
    pending.resolve?.(['待机', '必杀'])
    await flushPromises()
    expect(sprite.vm.availableState).toEqual(['待机', '合体攻击'])
    expect(pending.dispose).not.toHaveBeenCalled()
    await sprite.setProps({ presentation: moviePresentation('/awakened.swf'), nextPresentation: undefined })
    expect(sprite.find('[data-testid="pet-static-fallback"]').exists()).toBe(false)
    expect(sprite.vm.availableState).toEqual(['待机', '必杀'])
    expect(pending.dispose).toHaveBeenCalledOnce()
    expect(createSwfPlayer).toHaveBeenCalledTimes(2)
    sprite.unmount()
    expect(pending.dispose).toHaveBeenCalledTimes(2)
  })
  it('holds the moving form across an early state update until the stage reveals the new movie', async () => {
    const sprite = mount(PetSprite, { props: { presentation: moviePresentation('/chick.swf') } })
    await flushPromises()
    pending.resolve?.(['待机', '物理攻击'])
    await sprite.vm.movieReady
    const next = moviePresentation('/adult.swf')
    const release = sprite.vm.prepareTransformation(next)
    await sprite.setProps({ allowRecovery: false, presentation: next })
    await flushPromises()
    expect(sprite.findAll('.pet-render > div')).toHaveLength(2)
    expect(sprite.find('img').exists()).toBe(false)
    expect(sprite.vm.availableState).toEqual(['待机', '物理攻击'])
    pending.resolve?.(['待机', '必杀'])
    await sprite.vm.nextMovieReady()
    expect(pending.dispose).not.toHaveBeenCalled()
    release()
    await flushPromises()
    expect(sprite.findAll('.pet-render > div')).toHaveLength(1)
    expect(sprite.find('[data-testid="pet-static-fallback"]').exists()).toBe(false)
    expect(sprite.vm.availableState).toEqual(['待机', '必杀'])
    expect(createSwfPlayer).toHaveBeenCalledTimes(2)
    expect(pending.dispose).toHaveBeenCalledOnce()
    sprite.unmount()
  })

  it('does not let a stale transformation release a newer one on the same side', async () => {
    const sprite = mount(PetSprite, { props: { presentation: moviePresentation('/old.swf') } })
    await flushPromises()
    pending.resolve?.(['待机'])
    await sprite.vm.movieReady
    const cancelled = sprite.vm.prepareTransformation(moviePresentation('/cancelled.swf'))
    await flushPromises()
    const release = sprite.vm.prepareTransformation(moviePresentation('/next.swf'))
    await flushPromises()
    cancelled()
    await flushPromises()
    expect(sprite.vm.nextMovieReady()).toBeDefined()
    release()
    await flushPromises()
    expect(sprite.vm.nextMovieReady()).toBeUndefined()
    expect(sprite.vm.availableState).toEqual(['待机'])
    sprite.unmount()
  })

  it('prepares a reserve while a portrait-only pet leaves and reuses its player on entry', async () => {
    const sprite = mount(PetSprite, {
      props: { presentation: { battle: { renderer: 'image', source: unknownPet } }, allowRecovery: false },
    })
    const reserve = moviePresentation('/reserve.swf')
    await sprite.setProps({ nextPresentation: reserve })
    await flushPromises()
    expect(createSwfPlayer).toHaveBeenCalledOnce()
    pending.resolve?.(['待机'])
    await sprite.vm.nextMovieReady()
    expect(sprite.find('img').exists()).toBe(true)
    await sprite.setProps({ presentation: reserve, nextPresentation: undefined })
    expect(sprite.vm.availableState).toEqual(['待机'])
    expect(sprite.find('img').exists()).toBe(false)
    expect(createSwfPlayer).toHaveBeenCalledOnce()
    sprite.unmount()
    expect(pending.dispose).toHaveBeenCalledOnce()
  })
  it('does not spend the entrance budget waiting for a player in image mode', async () => {
    const sprite = mount(PetSprite, { props: { presentation: moviePresentation('/pet.swf'), imageOnly: true } })
    const settled = vi.fn()
    void sprite.vm.movieReady.then(settled)
    await flushPromises()
    expect(settled).toHaveBeenCalledOnce()
    expect(createSwfPlayer).not.toHaveBeenCalled()
    sprite.unmount()
  })
  it('discards a cancelled transformation without forwarding events from the standby movie', async () => {
    const sprite = mount(PetSprite, { props: { presentation: moviePresentation('/original.swf') } })
    await flushPromises()
    pending.resolve?.(['待机', '合体攻击'])
    await sprite.vm.ready
    await sprite.setProps({ nextPresentation: moviePresentation('/cancelled.swf') })
    await flushPromises()
    const standby = vi.mocked(createSwfPlayer).mock.calls[1]![1]
    standby({ v: 1, instance: 'standby', task: 1, seq: 1, type: 'complete', state: '合体攻击' })
    expect(sprite.emitted('animateComplete')).toBeUndefined()
    await sprite.setProps({ nextPresentation: undefined })
    pending.resolve?.(['待机', '必杀'])
    await flushPromises()
    expect(sprite.vm.availableState).toEqual(['待机', '合体攻击'])
    expect(sprite.vm.nextMovieReady()).toBeUndefined()
    expect(pending.dispose).toHaveBeenCalledOnce()
    sprite.unmount()
  })
  it('keeps the attack running if preparation fails and allows a normal load after transformation', async () => {
    const sprite = mount(PetSprite, { props: { presentation: moviePresentation('/active.swf') } })
    await flushPromises()
    pending.resolve?.(['待机', '合体攻击'])
    await sprite.vm.ready
    await sprite.setProps({ nextPresentation: moviePresentation('/retry.swf') })
    await flushPromises()
    pending.reject?.(new Error('failed to prepare movie'))
    await flushPromises()
    expect(sprite.vm.availableState).toEqual(['待机', '合体攻击'])
    expect(sprite.vm.nextMovieReady()).toBeUndefined()
    await sprite.setProps({ nextPresentation: undefined, presentation: moviePresentation('/retry.swf') })
    await flushPromises()
    expect(createSwfPlayer).toHaveBeenCalledTimes(3)
    pending.resolve?.(['待机', '必杀'])
    await sprite.vm.ready
    expect(sprite.vm.availableState).toEqual(['待机', '必杀'])
    sprite.unmount()
  })
  it('shows a ready switch-in before entry while the current task still locks recovery', async () => {
    const sprite = mount(PetSprite, { props: { presentation: moviePresentation('/outgoing.swf') } })
    await flushPromises()
    pending.resolve?.(['待机'])
    await sprite.vm.ready

    await sprite.setProps({ allowRecovery: false, presentation: moviePresentation('/incoming.swf') })
    await flushPromises()
    pending.resolve?.(['待机'])
    await sprite.vm.ready
    expect(sprite.find('[data-testid="pet-static-fallback"]').exists()).toBe(true)

    expect(sprite.vm.movieStatus).toBe('waiting-for-recovery')
    sprite.vm.activateLoadedSwf()
    await sprite.vm.$nextTick()
    expect(sprite.find('[data-testid="pet-static-fallback"]').exists()).toBe(false)
    expect(sprite.get<HTMLDivElement>('.pet-render').element.style.opacity).toBe('1')
    expect(sprite.vm.availableState).toEqual(['待机'])
    sprite.unmount()
  })
  it('is ready on its fallback image while the movie keeps loading', async () => {
    const sprite = mount(PetSprite, { props: { presentation: moviePresentation('/slow.swf', unknownPet) } })
    await flushPromises()
    const movie = vi.fn()
    void sprite.vm.movieReady.then(movie)
    await sprite.get('img').trigger('load')
    await sprite.vm.ready
    expect(movie).not.toHaveBeenCalled()
    expect(sprite.vm.movieStatus).toBe('loading')
    expect(sprite.find('[data-testid="pet-static-fallback"]').exists()).toBe(true)
    pending.resolve?.(['待机'])
    await flushPromises()
    expect(movie).toHaveBeenCalledOnce()
    expect(sprite.vm.movieStatus).toBe('ready')
    expect(sprite.vm.availableState).toEqual(['待机'])
    sprite.unmount()
  })
  it('settles readiness when the fallback portrait fails before the movie', async () => {
    const sprite = mount(PetSprite, { props: { presentation: moviePresentation('/broken.swf', unknownPet) } })
    await flushPromises()
    await sprite.get('img').trigger('error')
    const failed = expect(sprite.vm.ready).rejects.toThrow('精灵图片加载失败')
    pending.reject?.(new Error('broken SWF'))
    await failed
    sprite.vm.activateLoadedSwf()
    expect(sprite.vm.availableState).toEqual([])
    sprite.unmount()
  })
  it('ignores readiness from a disposed source', async () => {
    const sprite = mount(PetSprite, { props: { presentation: moviePresentation('/first.swf') } })
    await flushPromises()
    const old = pending.resolve
    await sprite.setProps({ presentation: moviePresentation('/second.swf') })
    await flushPromises()
    const ready = vi.fn()
    void sprite.vm.ready.then(ready)
    old?.(['待机'])
    await flushPromises()
    expect(ready).not.toHaveBeenCalled()
    pending.resolve?.(['待机'])
    await flushPromises()
    expect(ready).toHaveBeenCalledOnce()
    sprite.unmount()
  })
  it('separates cancelled startup from a failed load even if the player rejects later', async () => {
    const before = diagnosticReport({}).swf
    const sprite = mount(PetSprite, { props: { presentation: moviePresentation('/pet.swf') } })
    await flushPromises()
    expect(diagnosticReport({}).swf.starting).toBe(before.starting + 1)
    sprite.unmount()
    pending.reject?.(new Error('Playback disposed'))
    await flushPromises()
    expect(diagnosticReport({}).swf).toEqual({ ...before, cancelled: before.cancelled + 1 })
  })
  it('rejects a player failure', async () => {
    const before = diagnosticReport({}).swf
    const sprite = mount(PetSprite, { props: { presentation: moviePresentation('/pet.swf') } })
    await flushPromises()
    const failed = expect(sprite.vm.ready).rejects.toThrow('broken SWF')
    pending.reject?.(new Error('broken SWF'))
    await failed
    const report = diagnosticReport({})
    expect(report.swf).toEqual({ ...before, failures: before.failures + 1 })
    expect(sprite.vm.movieStatus).toBe('failed')
    expect(diagnosticSummary(report)).toContain('swf-starting')
    expect(JSON.stringify(report)).not.toContain('broken SWF')
    sprite.unmount()
  })
  it('image mode requests no SWF player or bytes', async () => {
    const sprite = mount(PetSprite, { props: { presentation: {}, imageOnly: true } })
    await flushPromises()
    expect(createSwfPlayer).not.toHaveBeenCalled()
    expect(readResourceBytes).not.toHaveBeenCalled()
    await sprite.get('img').trigger('load')
    await sprite.vm.ready
    sprite.unmount()
  })
  it('keeps the loaded portrait ready when another catalog uses the same media scope', async () => {
    const original = { species: [], skills: [], marks: [] }
    const replacement = { species: [], skills: [], marks: [] }
    registerMediaEnvironment(original, 'same-environment-version')
    registerMediaEnvironment(replacement, 'same-environment-version')
    setServerContentText(original)
    const sprite = mount(PetSprite, { props: { presentation: {}, imageOnly: true } })
    await sprite.get('img').trigger('load')
    const ready = sprite.vm.ready
    await ready

    setServerContentText(replacement)
    await flushPromises()
    expect(sprite.vm.ready).toBe(ready)
    sprite.unmount()
  })
  it('releases the poster during playback and restores it from cached bytes on failure', async () => {
    const poster = 'https://assets.test/live-poster.png'
    const png = new Uint8Array(readFileSync(resolve(import.meta.dirname, '../../../../tests/fixtures/logo.png')))
    vi.mocked(readResourceBytes).mockResolvedValueOnce(png)
    const revoke = vi.spyOn(URL, 'revokeObjectURL')
    const sprite = mount(PetSprite, { props: { presentation: moviePresentation('/live.swf', poster) } })
    try {
      await flushPromises()
      const first = sprite.get('img').attributes('src')
      expect(first).toMatch(/^blob:/)
      pending.resolve?.(['待机'])
      await flushPromises()
      expect(sprite.find('img').exists()).toBe(false)
      expect(revoke).toHaveBeenCalledWith(first)
      const callback = vi.mocked(createSwfPlayer).mock.calls[0]![1]
      callback({ v: 1, instance: 'fixture', task: 1, seq: 2, type: 'error', message: 'renderer failed' })
      await flushPromises()
      expect(sprite.get('img').attributes('src')).toMatch(/^blob:/)
      expect(sprite.get('img').attributes('src')).not.toBe(first)
      expect(vi.mocked(readResourceBytes).mock.calls.filter(([url]) => url === poster)).toHaveLength(1)
    } finally {
      sprite.unmount()
      revoke.mockRestore()
    }
  })
  it('clears recovered states after a live player failure', async () => {
    const before = diagnosticReport({}).swf
    const sprite = mount(PetSprite, { props: { presentation: moviePresentation('/pet.swf') } })
    await flushPromises()
    pending.resolve?.(['待机'])
    await flushPromises()
    const callback = vi.mocked(createSwfPlayer).mock.calls[0]![1]
    callback({ v: 1, instance: 'fixture', task: 1, seq: 2, type: 'error', message: 'renderer failed' })
    await flushPromises()
    expect(sprite.vm.availableState).toEqual([])
    expect(sprite.find('[data-testid="pet-static-fallback"]').exists()).toBe(true)
    expect(diagnosticReport({}).swf).toEqual({
      ...before,
      ready: before.ready + 1,
      playbackErrors: before.playbackErrors + 1,
    })
    await sprite.setProps({ allowRecovery: false })
    await sprite.setProps({ allowRecovery: true })
    expect(sprite.vm.availableState).toEqual([])
    sprite.unmount()
  })

  it('uses the declared movie URL', async () => {
    const sprite = mount(PetSprite, { props: { presentation: moviePresentation('/remote.swf') } })
    await flushPromises()
    expect(readResourceBytes).toHaveBeenCalledWith(
      '/remote.swf',
      expect.objectContaining({ maxBytes: 16 * 1024 * 1024 }),
    )
    sprite.unmount()
  })
})

it('never loads a same-number official movie or portrait for remote missing optional media', async () => {
  setServerContentText({ species: [], skills: [], marks: [] })
  const sprite = mount(PetSprite, { props: { presentation: {} } })
  await flushPromises()
  expect(createSwfPlayer).not.toHaveBeenCalled()
  expect(readResourceBytes).not.toHaveBeenCalled()
  expect(fetch).not.toHaveBeenCalled()
  expect(sprite.get('img').attributes('src')).toBe(unknownPet)
  await sprite.get('img').trigger('load')
  await sprite.vm.ready
  sprite.unmount()
})
