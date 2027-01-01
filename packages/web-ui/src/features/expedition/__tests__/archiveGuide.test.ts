import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { expect, it } from 'vitest'
import { newProfile, type ExpeditionContent, type Profile } from '@arcadia-eternity/expedition'
import ExpeditionSkill from '../ExpeditionSkill.vue'
import ArchiveGuide from '../ArchiveGuide.vue'

function mountGuide() {
  const families = ['a', 'b'].map(id => ({
    id,
    starter: id,
    cost: 5,
    discounts: [{ cost: 3, price: 20 }],
    common: [],
    rare: [],
    trial: [],
    ...(id === 'b' && { finale: { required: ['a'], roster: ['a'], minimum: 1 } }),
  }))
  const baseStats = { hp: 88, atk: 115, def: 121, spa: 105, spd: 120, spe: 100 }
  const species = ['a', 'a2', 'b'].map((id, num) => ({
    id,
    num,
    baseStats,
    element: id === 'a2' ? 'Fire' : 'Water',
    ability: [],
    emblem: [],
    learnable_skills: [{ level: num + 2, skill_id: id + '-move' }],
  }))
  const content = {
    families,
    companions: { hint: ({ species }: { species: string }) => (species === 'a2' ? '每胜一场额外孵化一步' : undefined) },
    events: [],
    canCapture: (_family: unknown, p: Profile) => !!(p.collection.a || p.collection.b),
    family: (key: string) => families.find(f => f.id === key),
    forSpecies: (id: string) => families.find(f => id.startsWith(f.id)),
    formsOf: (key: string) => species.filter(s => s.id.startsWith(key)).map(s => s.id),
    rewards: { findItem: () => undefined },
    branchForms: () => undefined,
    world: {
      name: (id: string) => id,
      spec: { growth: [{ from: 'a', to: 'a2', level: 20 }], regions: [], invitations: [], stories: [] },
    },
    index: {
      species,
      getSpecies: (id: string) => species.find(s => s.id === id),
      getSkill: (id: string) => ({ id, element: 'Water', category: 'Physical', power: 35, rage: 5, accuracy: 100 }),
    },
  } as unknown as ExpeditionContent
  const profile = {
    ...newProfile('guide'),
    collection: { a: { discounts: 1, best: { hp: 24, atk: 24, def: 24, spa: 24, spd: 24, spe: 24 }, hidden: [] } },
  } as unknown as Profile
  return mount(ArchiveGuide, {
    props: { content, profile },
    global: {
      plugins: [createPinia()],
      stubs: { PetIcon: true, PartnerArt: true, ElementIcon: true, ContentDescription: true },
    },
  })
}

it('shows one ribbon per family across forms and only offers collected partners as new targets', async () => {
  const view = mountGuide()
  const p = view.props('profile')
  await view.setProps({ profile: { ...p, clears: 2, ribbons: ['a'] } })
  expect(view.get('.book-count').text()).toContain('通关 1 / 2')
  await view.get('input').setValue('a2')
  expect(view.get('[data-family="a"]').attributes('aria-label')).toContain('出发通关 至少 1 次')
  expect(view.findAll('.book-grid .clear-ribbon')).toHaveLength(1)
  await view.get('input').setValue('')
  const filter = view.get('select[aria-label="收集状态"]')
  await filter.setValue('unearned')
  expect(view.find('.book-empty').exists()).toBe(true)
  await view.setProps({ profile: { ...view.props('profile'), collection: { ...p.collection, b: p.collection.a } } })
  expect(view.get('[data-family]').attributes('data-family')).toBe('b')
  expect(view.find('.book-grid .clear-ribbon').exists()).toBe(false)
  await filter.setValue('earned')
  expect(view.get('[data-family]').attributes('data-family')).toBe('a')
  view.unmount()
})

it('hides finale requirements only after the boss has been obtained', async () => {
  const wrapper = mountGuide()
  await wrapper.get('[data-family="b"]').trigger('click')
  const sheet = wrapper.get('.book-sheet')
  expect(sheet.text()).toContain('已满足招募条件')
  const profile = wrapper.props('profile')
  await wrapper.setProps({ profile: { ...profile, collection: {} } })
  expect(sheet.get('[data-missing="a"]').text()).toBe('a')
  await wrapper.setProps({ profile: { ...profile, collection: { b: profile.collection.a } } })
  expect(wrapper.get('[data-family="b"]').attributes('aria-label')).toContain('已获得')
  expect(sheet.text()).not.toContain('终章招募')
  expect(sheet.text()).not.toContain('已满足招募条件')
  expect(sheet.find('[aria-label="缺失家族"]').exists()).toBe(false)
})

it('combines current costs, form elements, search and ownership and resets empty results', async () => {
  const wrapper = mountGuide()
  const fee = wrapper.get('select[aria-label="费用"]')
  const element = wrapper.get('select[aria-label="属性"]')
  expect(fee.findAll('option').map(o => o.text())).toEqual(['全部费用', '3 费', '5 费'])
  await fee.setValue('3')
  expect(wrapper.findAll('[data-family]')).toHaveLength(1)
  await element.setValue('Fire')
  expect(wrapper.get('[data-family="a"] > span').text()).toBe('a2')
  expect(wrapper.get('.book-moves').text()).toContain('Lv.3')
  await wrapper.get('input').setValue('0')
  expect(wrapper.find('.book-empty').exists()).toBe(true)
  await wrapper.get('input').setValue('a2')
  expect(wrapper.find('.book-empty').exists()).toBe(false)
  await wrapper.get('select[aria-label="收集状态"]').setValue('missing')
  await wrapper.get('.book-empty button').trigger('click')
  expect(wrapper.findAll('[data-family]')).toHaveLength(2)
  await fee.setValue('5')
  expect(wrapper.get('[data-family]').attributes('data-family')).toBe('b')
})

it('shows family prices, reopens on selection and switches level skills with the form', async () => {
  const wrapper = mountGuide()
  expect(wrapper.findAll('.book-cost').map(el => el.text())).toEqual(['3', '5'])
  expect(wrapper.text()).toContain('原价 5 费')
  expect(wrapper.text()).not.toContain('每胜一场额外孵化一步')
  await wrapper.get('.book-moves button').trigger('click')
  expect(wrapper.get('.book-move-detail').getComponent(ExpeditionSkill).props('move')).toBe('a-move')
  expect(wrapper.get('.book-forms button:last-child').text()).toContain('Lv.20 自动进化')
  await wrapper.get('.book-forms button:last-child').trigger('click')
  expect(wrapper.text()).toContain('每胜一场额外孵化一步')
  expect(wrapper.get('.book-moves').text()).toContain('Lv.3')
  expect(wrapper.find('.book-move-detail').exists()).toBe(false)
  await wrapper.get('.book-toggle').trigger('click')
  expect(wrapper.classes()).toContain('collapsed')
  await wrapper.get('[data-family="b"]').trigger('click')
  expect(wrapper.classes()).not.toContain('collapsed')
  expect(wrapper.get('.book-sheet').text()).toContain('出发费用 5 费')
})
