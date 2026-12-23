import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { expect, it } from 'vitest'
import type { ExpeditionContent, Profile } from '@arcadia-eternity/expedition'
import ArchiveGuide from '../ArchiveGuide.vue'

it('shows family prices, reopens on selection and switches level skills with the form', async () => {
  const families = ['a', 'b'].map(id => ({
    id,
    starter: id,
    cost: 5,
    discounts: [{ cost: 3, price: 20 }],
    common: [],
    rare: [],
    trial: [],
  }))
  const species = ['a', 'a2', 'b'].map((id, num) => ({
    id,
    num,
    element: 'Water',
    learnable_skills: [{ level: num + 2, skill_id: id + '-move' }],
  }))
  const content = {
    families,
    events: [],
    family: (key: string) => families.find(f => f.id === key),
    forSpecies: (id: string) => families.find(f => id.startsWith(f.id)),
    formsOf: (key: string) => species.filter(s => s.id.startsWith(key)).map(s => s.id),
    world: { name: (id: string) => id, spec: { regions: [], invitations: [], stories: [] } },
    index: { species, getSpecies: (id: string) => species.find(s => s.id === id) },
  } as unknown as ExpeditionContent
  const profile = { collection: { a: { discounts: 1, best: {}, hidden: [] } } } as unknown as Profile
  const wrapper = mount(ArchiveGuide, {
    props: { content, profile },
    global: {
      plugins: [createPinia()],
      stubs: { PetIcon: true, PartnerArt: true, ElementIcon: true, ExpeditionSkill: true },
    },
  })
  expect(wrapper.findAll('.book-cost').map(el => el.text())).toEqual(['3', '5'])
  expect(wrapper.text()).toContain('原价 5 费')
  await wrapper.get('.book-moves button').trigger('click')
  expect(wrapper.get('expedition-skill-stub').attributes('move')).toBe('a-move')
  await wrapper.get('.book-forms button:last-child').trigger('click')
  expect(wrapper.get('.book-moves').text()).toContain('Lv.3')
  expect(wrapper.find('expedition-skill-stub').exists()).toBe(false)
  await wrapper.get('.book-toggle').trigger('click')
  expect(wrapper.classes()).toContain('collapsed')
  await wrapper.get('[data-family="b"]').trigger('click')
  expect(wrapper.classes()).not.toContain('collapsed')
  expect(wrapper.get('.book-sheet').text()).toContain('出发费用 5 费')
})
