import { Category } from '@arcadia-eternity/const'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { expect, it, vi } from 'vitest'
import i18next from 'i18next'
import { newProfile, type ExpeditionContent, type Profile } from '@arcadia-eternity/expedition'
import DepartureHall from '../DepartureHall.vue'

vi.mock('@/i18n/environment', () => ({ gameplayName: (_kind: string, key: string) => key }))

function profile(candy: number) {
  return {
    ...newProfile('starter'),
    collection: { dilan: { best: {}, natures: ['Hardy'], candy, discounts: 0, hidden: [] } },
  } as unknown as Profile
}

async function mountHall(candy: number, budget = 10, unlocked = false) {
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
    canCapture: () => unlocked,
    world: {
      name: () => '迪兰',
      spec: {
        startLevel: 5,
        budget,
        regions: [],
        stories: [{ id: 'stargazer', title: '星神降临', final: { species: 'boss' } }],
      },
    },
    index: {
      species: [species],
      getSpecies: () => species,
      getSkill: (id: string) => ({ category: id === 'exclusive' ? Category.Climax : Category.Special }),
    },
    companions: { hint: () => '' },
  } as unknown as ExpeditionContent
  return mount(DepartureHall, {
    props: { content, profile: profile(candy), busy: false },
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
}

it('defaults to a random story and passes an unlocked choice with the same party and seed', async () => {
  const locked = await mountHall(0)
  expect(locked.find('select.story').exists()).toBe(false)
  locked.unmount()
  const view = await mountHall(0, 10, true)
  await view.get('.actions .join').trigger('click')
  const select = view.get<HTMLSelectElement>('select.story')
  expect(select.element.value).toBe('')
  await view.get('.launch').trigger('click')
  await select.setValue('stargazer')
  await view.get('.launch').trigger('click')
  const [random, selected] = view.emitted('depart')!
  expect(random[2]).toBeUndefined()
  expect(selected).toEqual([random[0], random[1], 'stargazer'])
  view.unmount()
})

it('keeps the joined marker and the lineup when filtering the compact roster by ribbons', async () => {
  const view = await mountHall(0)
  const p = profile(0)
  p.collection.dilan.starterClears = { standard: { count: 4 } }
  await view.setProps({ profile: { ...p, clears: 4, ribbons: ['dilan'] } })
  await view.get('.actions .join').trigger('click')
  expect(view.get('.roster button').attributes('aria-label')).toContain('已入队，出发通关 4 次')
  expect(view.find('.roster .clear-ribbon').exists()).toBe(true)
  expect(view.find('.roster .joined').exists()).toBe(true)
  await view.get('.filters button').trigger('click')
  expect(view.find('.roster').exists()).toBe(false)
  expect(view.get('.slots button').attributes('aria-label')).toBe('首发 迪兰')
  await view.get('.empty button').trigger('click')
  expect(view.get('.clear-count').text()).toBe('出发通关 4 次')
  view.unmount()
})

it('keeps the previous lineup editable when prices change and blocks an over-budget departure', async () => {
  const view = await mountHall(0, 2)
  await view.setProps({ previous: ['dilan'] })
  expect(view.findAll('.slots button')).toHaveLength(0)
  await view.get('.quick-team').trigger('click')
  expect(view.get('.slots button').attributes('aria-label')).toBe('首发 迪兰')
  expect(view.get('header strong').text()).toBe('费用 3 / 2')
  expect(view.get('.launch').attributes()).toHaveProperty('disabled')
  await view.get('.actions button').trigger('click')
  expect(view.findAll('.slots button')).toHaveLength(0)
  view.unmount()
})

it.each([
  ['splash', 2],
  ['rare', 3],
] as const)('previews %s, charges %i candy on confirmation and keeps the starter loadout', async (skill, price) => {
  const view = await mountHall(price - 1)
  await view.get('.actions .join').trigger('click')
  expect(view.get('.launch').attributes()).not.toHaveProperty('disabled')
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

it('shows family friendship and spends five candies on a focused egg', async () => {
  const view = await mountHall(5)
  await view.setProps({
    profile: { ...profile(5), collection: { dilan: { ...profile(5).collection.dilan, friendship: 19 } } },
  })
  expect(view.get('.candy').text()).toContain('亲密度 4/15')
  await view.get('select[aria-label="培养倾向"]').setValue('spe')
  await view.get('.egg-exchange button').trigger('click')
  const next = view.emitted<[Profile]>('profile')![0][0]
  expect(next.eggs[0]).toMatchObject({ target: 'dilan', focus: 'spe', source: 'candy' })
  expect(next.collection.dilan.candy).toBe(0)
})
