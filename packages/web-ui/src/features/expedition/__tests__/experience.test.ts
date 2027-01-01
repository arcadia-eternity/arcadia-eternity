import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { experienceAt, type Member, type Run, type ExpeditionContent } from '@arcadia-eternity/expedition'
import ExpeditionMemberHeader from '../ExpeditionMemberHeader.vue'
import VictoryNews from '../VictoryNews.vue'

vi.mock('@/i18n/environment', () => ({ gameplayName: (_kind: string, _id: string, name: string) => name }))
vi.mock('@/stores/gameData', () => ({ useGameDataStore: () => ({ getSpecies: () => undefined }) }))
vi.mock('../memberHp', () => ({ memberHpLabel: () => 'HP 20/20' }))
vi.mock('@/components/PetIcon.vue', () => ({ default: { template: '<i />' } }))

it('shows partial progress after a catch without leveling and hides the meter at the cap', async () => {
  const member = {
    name: '迪兰',
    species: 'pet_dilan',
    gender: 'Male',
    level: 8,
    hp: 1,
    experience: experienceAt(8) + 93,
  } as Member
  const wrapper = mount(ExpeditionMemberHeader, { props: { member } })
  expect(wrapper.get('.name img.seer-gender-icon').attributes('alt')).toBe('雄性')
  const progress = wrapper.get('progress').element
  expect(progress.value).toBe(93)
  expect(progress.max).toBe(experienceAt(9) - experienceAt(8))
  await wrapper.setProps({ member: { ...member, level: 100, experience: experienceAt(100) } })
  expect(wrapper.find('progress').exists()).toBe(false)
  wrapper.unmount()
})

it('shows experience only on the two partners when switching between them and their fusion', async () => {
  const member = { name: '凯伊', species: 'expedition:pet_kaiyi', gender: 'Fusion', level: 50, hp: 1 } as Member
  const props = { member, fusion: true }
  const wrapper = mount(ExpeditionMemberHeader, { props })
  expect(wrapper.text()).toContain('Lv.50')
  expect(wrapper.find('progress').exists()).toBe(false)
  for (const [species, name, progress] of [
    ['pet_leiyi', '雷伊', 73],
    ['pet_kaisa', '凯萨', 96],
  ] as const) {
    await wrapper.setProps({
      member: { ...member, species, name, gender: 'Male', experience: experienceAt(50) + progress } as Member,
      fusion: false,
    })
    expect(wrapper.get('progress').element.value).toBe(progress)
  }
  wrapper.unmount()
})

it('shows which evolved form inherits a hatch without changing the hatched species', () => {
  const content = {
    world: { name: (id: string) => (id === 'pet_yite' ? '伊特' : '冰伊特') },
    family: () => ({ starter: 'pet_yite' }),
    index: { getNature: () => ({ name: '保守' }) },
    hiddenForms: (family: string, move: string) =>
      family === 'yite' && move === 'skill_hanbingjia' ? ['pet_bingyite'] : undefined,
  } as unknown as ExpeditionContent
  const run = {
    phase: { kind: 'reward' },
    report: {
      income: 0,
      tickets: {},
      growth: [],
      hatched: [{ family: 'yite', nature: 'Modest', hidden: 'skill_hanbingjia' }],
    },
  } as unknown as Run
  const wrapper = mount(VictoryNews, { props: { content, run }, global: { stubs: { ItemIcon: true } } })
  expect(wrapper.text()).toContain('孵化 伊特 · 保守')
  expect(wrapper.text()).toContain('冰伊特专属')
  wrapper.unmount()
})

it('distinguishes a trainer egg drop from a hatch and shows the per-member clear reward', async () => {
  const content = {
    world: { name: () => '拉奥' },
    family: () => ({ starter: 'pet_laao' }),
  } as unknown as ExpeditionContent
  const report = { income: 0, tickets: {}, growth: [], hatched: [] }
  const run = { phase: { kind: 'reward' }, report: { ...report, trainerEgg: 'laao' } } as unknown as Run
  const wrapper = mount(VictoryNews, { props: { content, run }, global: { stubs: { ItemIcon: true } } })
  expect(wrapper.text()).toBe('拉奥精元蛋 × 1')
  await wrapper.setProps({ run: { ...run, phase: { kind: 'cleared' }, report: { ...report, candyPerMember: 1 } } })
  expect(wrapper.text()).toBe('终战队员各获糖果 × 1')
  wrapper.unmount()
})

it('shows both family candies and the ten-pull voucher for a rematch', () => {
  const content = {
    world: { name: (id: string) => (id === 'pet_leiyi' ? '雷伊' : '凯萨') },
    family: (id: string) => ({ starter: 'pet_' + id }),
  } as unknown as ExpeditionContent
  const run = {
    phase: { kind: 'reward' },
    report: { income: 0, tickets: { premium: 1 }, eventCandy: { leiyi: 1, kaisa: 1 }, growth: [], hatched: [] },
  } as unknown as Run
  const wrapper = mount(VictoryNews, { props: { content, run }, global: { stubs: { ItemIcon: true } } })
  expect(wrapper.findAll('li').map(row => row.text())).toEqual(['雷伊糖果 × 1', '凯萨糖果 × 1', '10 连券 × 1'])
  wrapper.unmount()
})

it('shows awarded experience in the victory summary even without a level change', () => {
  const content = { world: { name: () => '迪兰' } } as unknown as ExpeditionContent
  const run = {
    phase: { kind: 'reward' },
    report: {
      income: 0,
      tickets: {},
      hatched: [],
      growth: [{ member: 'd'.repeat(21), species: 'pet_dilan', level: 8, experienceGain: 93, moves: [], equipped: [] }],
    },
  } as unknown as Run
  const wrapper = mount(VictoryNews, { props: { content, run } })
  expect(wrapper.text()).toContain('迪兰 Lv.8 · 经验 +93')
  wrapper.unmount()
})
