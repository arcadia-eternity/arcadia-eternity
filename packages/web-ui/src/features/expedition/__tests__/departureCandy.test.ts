import { Category } from '@arcadia-eternity/const'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { expect, it, vi } from 'vitest'
import i18next from 'i18next'
import { newProfile, type ExpeditionContent, type Profile } from '@arcadia-eternity/expedition'
import DepartureHall from '../DepartureHall.vue'

vi.mock('@/i18n/environment', () => ({ gameplayName: (_kind: string, key: string) => key }))

it.each([
  ['splash', 2],
  ['rare', 3],
] as const)('previews %s, charges %i candy on confirmation and keeps the starter loadout', async (skill, price) => {
  await i18next.init({ lng: 'zh-CN', resources: {} })
  const family = {
    id: 'dilan',
    starter: 'pet_dilan',
    cost: 3,
    discounts: [],
    common: ['splash'],
    rare: ['rare'],
    trial: ['exclusive'],
    egg: { tier: 'special', candy: 5 },
  }
  const species = { id: family.starter, ability: [], learnable_skills: [{ level: 1, skill_id: 'strike' }] }
  const content = {
    families: [family, ...['common', 'rare', 'epic', 'legendary'].map(tier => ({ egg: { tier } }))],
    family: () => family,
    find: () => family,
    forSpecies: () => family,
    formsOf: () => [species.id],
    trial: () => undefined,
    hiddenForms: () => undefined,
    canInherit: () => true,
    events: [],
    world: { name: () => '迪兰', spec: { startLevel: 5, budget: 10, regions: [] } },
    index: {
      species: [species],
      getSpecies: () => species,
      getSkill: (id: string) => ({ category: id === 'exclusive' ? Category.Climax : Category.Special }),
    },
    companions: { hint: () => '' },
  } as unknown as ExpeditionContent
  const profile = (candy: number) =>
    ({
      ...newProfile('starter'),
      collection: { dilan: { best: {}, natures: ['Hardy'], candy, discounts: 0, hidden: [] } },
    }) as unknown as Profile
  const view = mount(DepartureHall, {
    props: { content, profile: profile(price - 1), busy: false },
    global: {
      plugins: [createPinia()],
      stubs: {
        PartyPosition: true,
        GameSettings: true,
        PetIcon: true,
        PartnerArt: true,
        ElementIcon: true,
        ExpeditionSkill: true,
      },
    },
  })
  expect(view.get('.candy').text()).toContain('捕捉或招募 +1，孵化 +2，通关时队内每只 +1')
  await view.get('.learning summary').trigger('click')
  const unlock = '.unlock-toggle[aria-label^="' + skill + ' ·"]'
  expect(view.findAll('.unlock-toggle')).toHaveLength(2)
  expect(view.get(unlock).text()).toContain(price + ' 颗')
  await view.get(unlock).trigger('click')
  expect(view.get('expedition-skill-stub').attributes('move')).toBe(skill)
  expect(view.get('.unlock button').text()).toContain('还差 1 颗')
  expect(view.get('.unlock button').attributes()).toHaveProperty('disabled')
  await view.setProps({ profile: profile(price), busy: true })
  expect(view.get('.unlock button').attributes()).toHaveProperty('disabled')
  expect(view.emitted('profile')).toBeUndefined()
  await view.setProps({ busy: false })
  await view.get('.unlock button').trigger('click')
  const [[paid]] = view.emitted<[Profile]>('profile')!
  expect(paid.collection.dilan).toMatchObject({ candy: 0, hidden: [skill] })
  await view.setProps({ profile: paid })
  expect(view.find(unlock).exists()).toBe(false)
  expect(view.findAll('.unlock-toggle')).toHaveLength(1)
  expect(view.get('.moves [aria-pressed="true"]').text()).toBe('strike')
  expect(view.get('.moves [aria-pressed="false"]').text()).toBe(skill)
  const unlocked = profile(0)
  unlocked.collection.dilan.hidden.push('exclusive')
  await view.setProps({ profile: unlocked })
  const climax = view.get('.moves [aria-pressed="false"]')
  expect(climax.text()).toContain('60 级习得')
  await climax.trigger('click')
  await view.get('.moves [aria-pressed="true"]').trigger('click')
  expect(view.get('.launch').attributes()).toHaveProperty('disabled')
  view.unmount()
})
