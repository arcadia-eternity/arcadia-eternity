import EventSkillOverlay from '../EventSkillOverlay.vue'
import { encounterRules } from '@arcadia-eternity/expedition'
import { beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { useGameSettingStore } from '@/stores/gameSetting'
import {
  journeyBackdrop,
  eventScene,
  battleSuccessScene,
  recruitmentScene,
  starMessages,
  storyCue,
  objectiveText,
} from '../roadScene'
import { habitats } from '../../../../../expedition/src/standard/habitats'
import { standardEvents } from '../../../../../expedition/src/standard/events'
import { expeditions, phantom } from '../../../../../expedition/src/standard/expeditions'
import RoadVignette from '../RoadVignette.vue'
import StageObjective from '../StageObjective.vue'
import type { Run } from '@arcadia-eternity/expedition'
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

it('keeps the rescue signal independent of invitations and echoes only witnessed choices', () => {
  const frames = [10, 20, 30, 40, 48, 56, 57, 58, 59, 60].map(n => storyCue('stargazer', n)!)
  expect(new Set(frames.map(f => f.line))).toHaveLength(10)
  expect(
    frames
      .slice(0, 3)
      .map(f => f.anonymous)
      .join(''),
  ).not.toMatch(/观星者|星神/)
  const base = { story: 'stargazer', starPair: 3, wins: 56, team: [] } as unknown as Run
  expect(starMessages(base).join('')).toContain('觉悟')
  expect(starMessages(base).join('')).not.toContain('灯')
  expect(starMessages({ ...base, storyFlags: ['lantern-lit'] }).join('')).toContain('一对翅膀')
  expect(starMessages({ ...base, story: 'satan' })).toEqual([])
  expect(starMessages({ ...base, wins: 60 }).at(-1)).toContain('赛尔号Ⅱ！收到！')
})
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

it('places the lantern watch on the current route and distinguishes its ally from a regular protect target', async () => {
  expect(eventScene('lantern-watch', 'pet_yingguangdie', '冰脊山脉', 'ice')).toMatchObject({
    place: 'map-620',
    species: 'pet_yingguangdie',
    mood: 'dusk',
  })
  const run = {
    phase: { kind: 'battle', encounter: { ally: { name: '荧光蝶' } } },
    team: [{ id: 'one', name: '迪兰' }],
    wins: 2,
    contract: { stages: [{ at: 2, objective: { kind: 'protect', member: 'one' } }] },
  } as Run
  const view = mount(StageObjective, { props: { run } })
  expect(view.get('[role=status]').text()).toContain('保护荧光蝶')
  expect(view.text()).toMatch(/自主行动.*不可换下.*友军倒下或己方全倒则护送失败/)
  await view.setProps({
    run: { ...run, phase: { kind: 'battle', encounter: { ally: { name: '耐普图隆' }, escortTurns: 3 } } } as Run,
  })
  expect(view.get('[role=status]').text()).toContain('和耐普图隆守住 3 回合或击败对手')
  await view.setProps({
    run: {
      ...run,
      phase: { kind: 'battle', encounter: { id: '幻灵骑士团', ally: { name: '伊鲁达' }, allyRole: 'support' } },
    } as Run,
  })
  expect(view.get('[role=status]').text()).toContain('击败幻灵骑士团')
  expect(view.text()).toContain('倒下后仍可继续战斗')
  expect(view.text()).not.toContain('护送失败')
  await view.setProps({
    run: {
      ...run,
      phase: { kind: 'battle', encounter: { id: '幻翼幽冥和它的影子', ally: { name: '伊鲁达' }, allyRole: 'partner' } },
    } as Run,
  })
  expect(view.text()).toContain('由你指挥首发和伊鲁达')
  expect(view.text()).not.toMatch(/自主行动|护送失败/)
  await view.setProps({ run: { ...run, phase: { kind: 'road' } } })
  expect(view.get('[role=status]').text()).toBe('保护迪兰')
  view.unmount()
})

it.each([
  ['实验室', 'ground', { place: 'map-20' }],
  ['冰脊山脉', 'ice', { place: 'map-620' }],
  ['赤链山脉', 'fire', { place: 'map-261' }],
  ['漩涡谷地', 'water', { place: 'valley' }],
])('uses the scenery for the guest encounter at %s', (location, region, scenery) => {
  expect(eventScene('guest-stories', undefined, location, region)).toMatchObject(scenery)
})

it('uses the current region for guest replies and falls back to the plaza without a region', () => {
  expect(eventScene('guest-reply', 'pet_semi', undefined, 'wind')).toMatchObject({
    place: 'map-890',
    species: 'pet_semi',
  })
  expect(eventScene('guest-reply', 'pet_leike')).toMatchObject({ place: 'plaza', species: 'pet_leike' })
})

it('resolves the standard encounters without requiring a generic fallback or consulting wall time', () => {
  const species = [phantom, 'pet_yida', 'pet_huanyiyouming', 'phantom-knights-community:pet_jufeng']
  const events = standardEvents(new Map(), new Map(species.map(id => [id, id])))
  expect(events.some(e => e.id === 'invasion')).toBe(true)
  expect(eventScene('quest-leads', undefined, undefined, 'grass')).toMatchObject({ place: 'map-152', actor: 'fisher' })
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

it('starts the shadow trial in 影月林 and follows the guide to 能源之潮', () => {
  expect(eventScene('trace-shadow')).toMatchObject({ place: 'map-3847', prop: 'shadow' })
  expect(eventScene('trace-shadow', phantom, '能源之潮')).toMatchObject({ place: 'tide', species: phantom })
})

it('shows the guide only at the tide, with the partners actually present', () => {
  const ray = { species: 'pet_leiyi', hp: 1 }
  const fire = { species: 'pet_kaisa', hp: 1 }
  const kaiyi = { species: 'expedition:pet_kaiyi', hp: 1 }
  const shadow = (team: (typeof ray)[], speaker?: string) =>
    eventScene('trace-shadow', speaker, speaker ? '能源之潮' : undefined, 'shadow', undefined, { team, wins: 24 })
  expect(shadow([ray, fire]).cast).toBeUndefined()
  expect(shadow([kaiyi]).species).toBe(kaiyi.species)
  expect(shadow([kaiyi], phantom).cast).toEqual([kaiyi.species, phantom])
  expect(shadow([ray, fire], phantom).cast).toEqual([ray.species, fire.species, phantom])
  expect(shadow([ray, { ...fire, hp: 0 }], phantom).cast).toEqual([phantom])
})

it('limits the radio portrait and the Yite medal to their own dialogue', () => {
  const tunnel = (species: string) =>
    eventScene('time-traveler-yiluda', 'pet_yiluda', '幻空通道', 'fire', undefined, {
      team: [{ species, hp: 1 }],
      wins: 11,
    })
  expect(tunnel('pet_dilan').prop).toBe('npc-6_0')
  expect(tunnel('pet_yida').prop).toBeUndefined()
  expect(tunnel('pet_yiluda').prop).toBeUndefined()
  const visit = { id: 'yite-brawl', choice: 'play', wins: 12, result: 'won' as const }
  const medal = (wins: number) =>
    eventScene(visit.id, 'pet_zhanyite', undefined, 'sand', undefined, { team: [], visit, wins })
  expect(medal(12).prop).toBe('items-400128')
  expect(medal(13).prop).toBeUndefined()
  expect(eventScene('sand-bottle').species).toBe('pet_lulu')
})

it('leaves the captain in the fortress when the twins take the stage', () => {
  expect(eventScene('ingvar').actor).toBe('npc-136_0')
  const gate = eventScene('ingvar', undefined, undefined, 'ice', 'twins')
  expect(gate.place).toBe('map-420')
  expect(gate.actor).toBeUndefined()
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

it.each([
  ['wooden-bridge', '朽木桥', 'map-122'],
  ['friendship-reunion', '水仙溪口', 'map-152'],
  ['friendship-response', '荆棘林', 'map-131'],
  ['seahorse', '水仙草界', 'map-151'],
  ['garden', '水仙溪口', 'map-152'],
  ['phoenix-kitchen', '焰之森', 'map-281'],
  ['post', '空港', 'map-770'],
  ['postcard', '时镜之岛', 'map-700'],
  ['kaiser', '蛮神战场', 'map-240'],
  ['thunder-fire', '蛮神战场', 'map-240'],
  ['time-traveler-yiluda', '幻空通道', 'map-291'],
  ['phantom-knights', '时镜之岛', 'map-700'],
  ['ingvar', '英格瓦要塞', 'map-81'],
])('matches %s to the route preview at %s regardless of region', (id, location, asset) => {
  expect(eventScene(id).place).toBe(asset)
  expect(journeyBackdrop('water', location)).toBe(asset)
  expect(eventScene('guest-stories', undefined, location, 'water').place).toBe(asset)
})

it('follows the actual route when a letter or rescue has multiple destinations', () => {
  expect(eventScene('ice-mail').place).toBe('map-220')
  expect(eventScene('ice-mail-arrival', undefined, undefined, 'ice').place).toBe('map-620')
  expect(eventScene('ice-mail-arrival', undefined, undefined, 'water').place).toBe('water-battle')
  expect(eventScene('thunder-rescue', undefined, undefined, 'bug')).toMatchObject({ place: 'map-1220', actor: 'ray' })
  expect(eventScene('thunder-rescue', undefined, undefined, 'fly').place).toBe('map-700')
  expect(eventScene('imperial-blade-finish', undefined, undefined, 'ground').place).toBe('map-520')
})

it('has a named backdrop for every standard habitat site without region context', () => {
  for (const h of habitats) {
    for (const site of [...h.common, ...h.uncommon, ...h.leaders, h.spt, h.trial]) {
      if (site) expect(journeyBackdrop(undefined, site[1]), site[1]).not.toBe('plaza')
    }
  }
})

it('starts the seahorse quest with Vera and keeps the family at Narcissus Meadow for the whistle', () => {
  expect(eventScene('seahorse', undefined, '水仙草界', 'grass')).toMatchObject({
    place: 'map-151',
    actor: 'npc-19_0',
    companions: ['seahorse'],
  })
  expect(eventScene('seahorse', undefined, '水仙草界', 'grass', 'whistle')).toMatchObject({
    place: 'map-151',
    actor: 'npc-11_0',
    companions: ['seahorse'],
  })
  expect(eventScene('bounty', undefined, '银脉山脊', 'water')).toMatchObject({ place: 'map-180', actor: 'hunter' })
})

it('changes the portrait for a nested conversation and lets an invitation show its challenger', () => {
  expect(eventScene('ice-mail').actor).toBe('npc-11_3')
  expect(eventScene('ice-mail', undefined, undefined, 'water', 'pearl').actor).toBe('npc-23_0')
  expect(eventScene('thunder-rescue', undefined, undefined, 'bug', 'wire')).toMatchObject({
    place: 'map-1220',
    actor: 'npc-10_2',
    mood: 'storm',
  })
  expect(eventScene('trace-water').actor).toBe('npc-23_0')
  expect(eventScene('trace-water', 'pet_dilan', '水源之心')).toMatchObject({
    place: 'spring',
    actor: undefined,
    species: 'pet_dilan',
  })
})

it('keeps the travelling merchant on the current road and the bazaar owner underground', () => {
  expect(eventScene('visiting-merchant', undefined, undefined, 'ice')).toEqual({ place: 'map-620', actor: 'npc-43_0' })
  expect(eventScene('bazaar')).toEqual({ place: 'bazaar', actor: 'npc-56_0' })
})

it('pairs the guide with Shajita and changes the second partner when following the diamond', () => {
  expect(eventScene('stone-door', 'pet_shajita')).toMatchObject({ companions: ['npc-45_0'], species: 'pet_shajita' })
  expect(eventScene('yite-trail', 'pet_anyite')).toMatchObject({ place: 'map-520', cast: ['pet_pipige', 'pet_anyite'] })
  expect(eventScene('yite-trail', 'pet_anyite', undefined, 'ground', 'diamond')).toMatchObject({
    place: 'map-480',
    cast: ['pet_yite', 'pet_anyite'],
  })
})

it.each([
  ['小小葵的梦境', 'map-139', 'pet_xiaoxiaokui', 'pet_gusi'],
  ['乌达的梦境', 'map-223', 'pet_wuda', 'pet_hema'],
])('shows the guide and both dream partners in %s', (location, place, sleeper, partner) => {
  expect(eventScene('camp', 'pet_fana', location, 'grass', 'night')).toMatchObject({
    place,
    cast: ['pet_fana', sleeper, partner],
  })
  expect(journeyBackdrop('fire', location)).toBe(place)
})

it.each(['ray', 'thunder-rescue'])('shows the shout only for the rival thunder finisher in %s', async id => {
  const run = {
    wins: 12,
    contract: { id, stages: [{ at: 12, optional: id === 'thunder-rescue', roster: ['pet_leiyi'] }] },
    phase: { kind: 'battle', encounter: { enemies: [{ id: 'rival', species: 'pet_leiyi' }] } },
  } as Run
  const overlay = encounterRules({ events: expeditions }, run)?.overlay
  const view = mount(EventSkillOverlay, { props: { overlay, caster: 'mine', skill: 'skill_leishentianmingshan' } })
  expect(view.find('img').exists()).toBe(false)
  await view.setProps({ caster: 'rival' })
  expect(view.get('img').attributes('alt')).toBe('我要秒杀你！')
  await view.setProps({ skill: 'skill_shanguangji' })
  expect(view.find('img').exists()).toBe(false)
  await view.setProps({ skill: 'skill_leishentianmingshan', overlay: undefined })
  expect(view.find('img').exists()).toBe(false)
  view.unmount()
})

it('only plays the current Salun scene and recalls a rescued companion', () => {
  const run = {
    wins: 2,
    phase: { kind: 'battle' },
    team: [{ species: 'pet_fengyong' }],
    contract: {
      id: 'grass-defense',
      stages: [
        { at: 2, location: '信奉广场', recruit: 'pet_fengyong' },
        { at: 5, location: '碧玉森林', recruit: 'pet_qingfeng' },
      ],
    },
  } as Run
  expect(recruitmentScene(run)?.text).toContain('最厉害的精灵')
  expect(recruitmentScene({ ...run, wins: 3 })).toBeUndefined()
  expect(recruitmentScene({ ...run, wins: 5 })?.text).toContain('队伍里传来三声')
  expect(eventScene('officer-return', undefined, undefined, 'wind')).toMatchObject({
    place: 'map-890',
    species: 'pet_wuzhuangxiluo',
  })
})

it('shows the alliance ending only after winning its own stage, without requiring a recruit', () => {
  const start = {
    wins: 34,
    phase: { kind: 'battle' },
    contract: { id: 'anti-salun', choice: 'cover', stages: [{ at: 34, location: '超能广场' }] },
  } as Run
  const lost = { wins: 34, phase: { kind: 'road' } } as Run
  expect(battleSuccessScene(start, lost)).toBeUndefined()
  const won = { ...lost, wins: 35 }
  expect(battleSuccessScene(start, won)?.text).toContain('提尔')
  expect(battleSuccessScene({ ...start, wins: 33 }, lost)).toBeUndefined()
})

it('gives each of Tina’s challenges a distinct ending only on recruitment', () => {
  const start = {
    wins: 8,
    phase: { kind: 'battle' },
    contract: { id: 'water-source', choice: 'bell', stages: [{ at: 8, location: '水源之心', recruit: 'pet_azi' }] },
  } as Run
  const timeout = { wins: 9, phase: { kind: 'road' } } as Run
  expect(battleSuccessScene(start, timeout)).toBeUndefined()
  const recruited = { wins: 9, phase: { kind: 'recruit' } } as Run
  const endings = ['bell', 'tide', 'upstream'].map(
    choice => battleSuccessScene({ ...start, contract: { ...start.contract!, choice } }, recruited)?.text,
  )
  expect(endings.every(Boolean)).toBe(true)
  expect(new Set(endings).size).toBe(3)
})

it('moves the alliance from the square to the hideout with both original portraits', async () => {
  const ids = ['map-3830', 'map-3827', 'npc-1016_0', 'npc-821_0', 'npc-1016_1', 'npc-821_1']
  const resources = ids.map(id => ({
    id: 'expedition-' + id,
    source: 'expedition/assets/' + id + '.webp',
    kind: 'file' as const,
    bytes: 1,
    mime: 'image/webp',
    sha256: '1'.repeat(64),
  }))
  const unregister = registerExpeditionArt(
    { version: 2, bindings: [], locales: {}, defaultLocale: 'zh-CN', resources },
    new URL('https://example.test/app/'),
  )
  const scene = (page?: string) => eventScene('anti-salun', undefined, undefined, 'psychic', page)
  const view = mount(RoadVignette, { props: { scene: scene(), title: '反萨联盟', text: '提尔', fullscreen: true } })
  try {
    const images = () => view.findAll('.setting, .speaker').map(img => img.attributes('src')?.split('/').at(-1))
    await flushPromises()
    expect(images()).toEqual(['map-3830.webp', 'npc-1016_0.webp', 'npc-821_0.webp'])
    await view.setProps({ scene: scene('success') })
    await flushPromises()
    expect(images()).toEqual(['map-3827.webp', 'npc-1016_1.webp', 'npc-821_1.webp'])
    expect(scene('scatter')).toEqual(scene('success'))
  } finally {
    view.unmount()
    unregister()
  }
})

it('keeps Salun combatants, recruits and disguise pages visually distinct', () => {
  expect(eventScene('false-guardian', undefined, undefined, 'grass', 'pursue').prop).toBe('items-100477')
  expect(eventScene('grass-defense').actor).toBe('npc-38_0')
  expect(eventScene('grass-defense', 'pet_qingfeng')).toMatchObject({
    place: 'map-101',
    actor: 'npc-15_0',
    species: 'pet_qingfeng',
  })
  expect(eventScene('water-source', 'pet_azi', '水源之心', 'water', 'success')).toMatchObject({
    actor: 'npc-39_1',
    species: 'pet_zidian',
  })
  expect(eventScene('frozen-sentry').actor).toBe('npc-32_2')
  expect(eventScene('salun-checkpoint', undefined, undefined, 'fire', 'sentry').actor).toBe('npc-32_1')
  expect(eventScene('officer-return', 'pet_wuzhuangxiluo').actor).toBe('npc-32_0')
  expect(eventScene('salun-factory').place).toBe('map-3836')
  expect(eventScene('salun-factory', undefined, undefined, 'psychic', 'copy')).toMatchObject({
    place: 'map-20',
    actor: 'npc-2_0',
  })
})
