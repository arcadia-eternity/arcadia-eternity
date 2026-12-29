import { mount } from '@vue/test-utils'
import type { Run } from '@arcadia-eternity/expedition'
import { expect, it, vi } from 'vitest'
import EventEffort from '../EventEffort.vue'

vi.mock('@/stores/gameData', () => ({ useGameDataStore: () => ({ getSpecies: () => undefined }) }))

function panel(choices: InstanceType<typeof EventEffort>['$props']['choices']) {
  const run = {
    team: ['full', 'first', 'second'].map((id, i) => ({
      id,
      name: '伊特',
      species: 'pet_yite',
      level: 8,
      evs: { atk: [255, 249, 2][i], def: [255, 240, 0][i], spa: [0, 16, 0][i], spd: 0, hp: 0, spe: 0 },
    })),
  } as Run
  return mount(EventEffort, { props: { run, choices }, global: { stubs: { PetIcon: true } } })
}

it('keeps the effort preview local and clears the stat when switching between identical partners', async () => {
  const view = panel([
    { member: 'first', key: 'one-atk', gains: { atk: 5 } },
    { member: 'first', key: 'one-spa', gains: { spa: 5 } },
    { member: 'second', key: 'two-atk', gains: { atk: 10 } },
    { member: 'second', key: 'two-spa', gains: { spa: 10 } },
  ])
  const [full, first, second] = view.findAll<HTMLButtonElement>('[aria-label="选择队员"] button')
  const confirm = view.get<HTMLButtonElement>('button.confirm')
  expect(full.element.disabled).toBe(true)
  expect(first.attributes('aria-pressed')).toBe('true')
  expect(first.attributes('aria-label')).not.toBe(second.attributes('aria-label'))
  expect(confirm.element.disabled).toBe(true)
  await view.get('[aria-label="选择属性"] button').trigger('click')
  expect(view.text()).toContain('254 / 255')
  expect(view.text()).toContain('510 / 510')
  expect(confirm.element.disabled).toBe(false)
  await second.trigger('click')
  expect(confirm.element.disabled).toBe(true)
  await view.findAll('[aria-label="选择属性"] button')[1].trigger('click')
  expect(view.emitted('confirm')).toBeUndefined()
  await confirm.trigger('click')
  expect(view.emitted('confirm')).toEqual([['two-spa']])
  await view.setProps({ busy: true })
  expect(confirm.element.disabled).toBe(true)
  view.unmount()
})

it('shows both results when the first fruit fills the last five points of the shared limit', async () => {
  const view = panel([{ member: 'first', key: 'solo-first', gains: { atk: 5, spa: 0 } }])
  const stats = view.get('[aria-label="选择属性"]')
  expect(stats.text()).toContain('物攻 +5')
  expect(stats.text()).toContain('特攻 +0')
  expect(view.text()).toContain('510 / 510')
  expect(view.emitted('confirm')).toBeUndefined()
  await view.get('button.confirm').trigger('click')
  expect(view.emitted('confirm')).toEqual([['solo-first']])
  view.unmount()
})
