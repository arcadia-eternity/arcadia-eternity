import { beforeEach, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useGameSettingStore } from '@/stores/gameSetting'
import { eventScene, storyCue, objectiveText } from '../roadScene'
import { standardEvents } from '../../../../../expedition/src/standard/events'
import { phantom } from '../../../../../expedition/src/standard/expeditions'
import RoadVignette from '../RoadVignette.vue'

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
  const scene = eventScene('kitchen')
  const view = mount(RoadVignette, { props: { scene, title: '七味小厨', text: '舒尔摆好了餐具。' } })
  expect(view.get('h3').text()).toBe('七味小厨')
  expect(view.get('.setting').attributes('src')).toContain('kitchen.webp')
  expect(view.get('.speaker').attributes('src')).toContain('chef.webp')
  expect(view.get('.relic').attributes('src')).toContain('dish.webp')
  await view.setProps({ scene: storyCue('satan', 59)!.scene })
  expect(view.get('.setting').attributes('src')).toContain('temple.webp')
  expect(view.find('.speaker').exists()).toBe(false)
  expect(view.find('.relic').exists()).toBe(false)
  expect(view.get('picture source').attributes('srcset')).toContain('aura.webp')
  settings.battleMotion = 'reduced'
  await view.vm.$nextTick()
  expect(view.find('picture').exists()).toBe(false)
  expect(view.classes()).not.toContain('animated')
  view.unmount()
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

it('resolves the standard encounters without requiring a generic fallback or consulting wall time', () => {
  const events = standardEvents(new Map(), new Map([[phantom, phantom]]))
  expect(events.some(e => e.id === 'invasion')).toBe(true)
  for (const event of events) {
    const scene = eventScene(event.id)
    expect(scene.place ?? scene.backdrop, event.id).toBeTruthy()
  }
  expect(eventScene('invasion', phantom, '能源之潮').place).toContain('tide.webp')
  expect(eventScene('invasion').place).toContain('lake.webp')
  expect(eventScene('custom').place).toBeUndefined()
})
