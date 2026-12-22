import { beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useGameSettingStore } from '@/stores/gameSetting'
import { eventScene, storyCue, objectiveText } from '../roadScene'
import { standardEvents } from '../../../../../expedition/src/standard/events'
import { phantom } from '../../../../../expedition/src/standard/expeditions'
import RoadVignette from '../RoadVignette.vue'
import { registerExpeditionArt } from '../expeditionArt'
import { acquireImageUrl } from '@/services/mediaLoader'

vi.mock('@/services/mediaLoader', async importOriginal => ({
  ...(await importOriginal<typeof import('@/services/mediaLoader')>()),
  acquireImageUrl: vi.fn(async source => ({ url: 'blob:' + source, release: vi.fn() })),
}))
vi.mock('@vueuse/core', async importOriginal => ({
  ...(await importOriginal<typeof import('@vueuse/core')>()),
  usePreferredReducedMotion: () => ({ value: 'no-preference' }),
}))

beforeEach(() => setActivePinia(createPinia()))

it.each(['joseph', 'satan'])(
  'keeps %s cues before the reveal anonymous and gives every finale stop an individual beat',
  story => {
    const wins = [10, 20, 30, 40, 48, 56, 57, 58, 59, 60]
    const frames = wins.map(w => storyCue(story, w)!)
    expect(frames.every(f => f.scene.place)).toBe(true)
    expect(new Set(frames.map(f => f.line))).toHaveLength(wins.length)
    expect(
      frames
        .slice(0, 3)
        .map(f => f.line)
        .join(''),
    ).not.toMatch(/约瑟|撒旦/)
    expect(frames.map(f => f.anonymous).join('')).not.toMatch(/约瑟|撒旦|冥王|守关者|守护者/)
    expect(frames.at(-2)!.line).toContain(story === 'joseph' ? '约瑟' : '冥王')
    expect(frames[0].scene.place).not.toBe(frames.at(-1)!.scene.place)
    expect(frames).toEqual(wins.map(w => storyCue(story, w)))
    expect(storyCue(story, 9)).toBeUndefined()
    expect(storyCue('custom', 60)).toBeUndefined()
  },
)

it('replaces event assets with the next committed scene and respects motion preferences', async () => {
  const settings = useGameSettingStore()
  settings.battleMotion = 'standard'
  const base = new URL('https://example.test/app/')
  const resources = ['kitchen', 'chef', 'dish', 'temple', 'aura-frames'].map(id => ({
    id: 'expedition-' + id,
    source: 'expedition/assets/' + id + '.webp',
    kind: 'file' as const,
    bytes: 1,
    mime: 'image/webp',
    sha256: '1'.repeat(64),
  }))
  const unregister = registerExpeditionArt(
    { version: 2, bindings: [], locales: {}, defaultLocale: 'zh-CN', resources },
    base,
  )
  const view = mount(RoadVignette, {
    props: { scene: eventScene('kitchen'), title: '七味小厨', text: '舒尔摆好了餐具。' },
  })
  try {
    await flushPromises()
    expect(view.get('h3').text()).toBe('七味小厨')
    expect(view.get('.setting').attributes('src')).toBe('blob:https://example.test/app/expedition/assets/kitchen.webp')
    expect(view.get('.speaker').attributes('src')).toBe('blob:https://example.test/app/expedition/assets/chef.webp')
    expect(view.get('.relic').attributes('src')).toBe('blob:https://example.test/app/expedition/assets/dish.webp')
    await view.setProps({ scene: storyCue('satan', 59)!.scene })
    await flushPromises()
    expect(view.get('.setting').attributes('src')).toBe('blob:https://example.test/app/expedition/assets/temple.webp')
    expect(view.find('.speaker').exists()).toBe(false)
    expect(view.find('.relic').exists()).toBe(false)
    expect(view.get('.radiance').attributes('style')).toContain(
      'blob:https://example.test/app/expedition/assets/aura-frames.webp',
    )
    expect(acquireImageUrl).toHaveBeenCalledWith(
      'https://example.test/app/expedition/assets/aura-frames.webp',
      expect.any(AbortSignal),
    )
    settings.battleMotion = 'reduced'
    await view.vm.$nextTick()
    expect(view.find('.radiance').exists()).toBe(false)
    expect(view.classes()).not.toContain('animated')
  } finally {
    view.unmount()
    unregister()
  }
})

it('keeps the invited speaker local to that event, and identifies each victory condition', () => {
  const member = { id: 'partner', species: 'pet_dilan', name: '迪兰' }
  const run = { team: [member] }
  expect(eventScene('purgatory-invitation', member.species).species).toBe(member.species)
  expect(eventScene('purgatory-invitation').species).toBeUndefined()
  expect(objectiveText(run, { kind: 'protect', member: member.id })).toBe('保护迪兰')
  expect(objectiveText(run, { kind: 'limit', turns: 4 })).toBe('4 回合内获胜')
  expect(objectiveText(run, { kind: 'retreat', turns: 3 })).toBe('坚持 3 回合后撤退')
  expect(objectiveText(run, { kind: 'elements', elements: ['Water', 'Fire'] })).toBe('使出水、火系招式')
  expect(objectiveText(run)).toBeUndefined()
})

it.each([
  ['实验室', 'ground', { backdrop: 'bg:laboratory' }],
  ['冰脊山脉', 'ice', { backdrop: 'bg:ice' }],
  ['赤链山脉', 'fire', { backdrop: 'bg:fire' }],
  ['漩涡谷地', 'water', { place: 'valley' }],
])('uses the scenery for the guest encounter at %s', (location, region, scenery) => {
  expect(eventScene('guest-stories', undefined, location, region)).toMatchObject(scenery)
})

it('uses the current region for guest replies and falls back to the plaza without a region', () => {
  expect(eventScene('guest-reply', 'pet_semi', undefined, 'wind')).toMatchObject({
    place: 'valley',
    species: 'pet_semi',
  })
  expect(eventScene('guest-reply', 'pet_leike')).toMatchObject({ place: 'plaza', species: 'pet_leike' })
})

it('resolves the standard encounters without requiring a generic fallback or consulting wall time', () => {
  const events = standardEvents(new Map(), new Map([[phantom, phantom]]))
  expect(events.some(e => e.id === 'invasion')).toBe(true)
  expect(eventScene('quest-leads', undefined, undefined, 'grass')).toMatchObject({ place: 'spring', actor: 'fisher' })
  expect(eventScene('guest-stories', undefined, undefined, 'water').place).toBe('water-battle')
  expect(eventScene('guest-stories', undefined, '能源之潮', 'water').place).toBe('tide')
  for (const event of events) {
    const scene = eventScene(event.id)
    expect(scene.place ?? scene.backdrop, event.id).toBeTruthy()
  }
  expect(eventScene('invasion', phantom, '能源之潮').place).toBe('tide')
  expect(eventScene('invasion').place).toBe('lake')
  expect(eventScene('custom').place).toBeUndefined()
})

it('shows conditions and choices only on the decision page and resets for the next scene', async () => {
  const wrapper = mount(RoadVignette, {
    props: { scene: {}, title: '微光湖畔', text: '湖边有人求援。', lines: ['留神影钩。'], interactive: true },
    slots: { default: '<button>赶去救援</button>', conditions: '<strong>坚持 3 回合</strong>' },
  })
  const button = (label: string) => wrapper.findAll('button').find(b => b.text() === label)!
  expect(wrapper.get('[aria-live]').text()).toBe('湖边有人求援。')
  expect(button('赶去救援')).toBeUndefined()
  expect(wrapper.text()).not.toContain('坚持 3 回合')
  await button('下一句').trigger('click')
  expect(wrapper.get('[aria-live]').text()).toBe('留神影钩。')
  expect(button('赶去救援').exists()).toBe(true)
  expect(wrapper.text()).toContain('坚持 3 回合')
  expect(button('下一句')).toBeUndefined()
  await button('上一句').trigger('click')
  expect(wrapper.text()).not.toContain('坚持 3 回合')
  expect(button('赶去救援')).toBeUndefined()
  await button('下一句').trigger('click')
  await wrapper.setProps({ text: '湖畔已经安静。', lines: undefined })
  expect(button('赶去救援').exists()).toBe(true)
  expect(wrapper.get('[aria-live]').text()).toBe('湖畔已经安静。')
  expect(wrapper.find('.dialogue-nav').exists()).toBe(false)
  wrapper.unmount()
})
