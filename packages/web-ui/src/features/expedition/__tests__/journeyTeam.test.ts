import { Category } from '@arcadia-eternity/const'
import { shallowMount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import JourneyTeam from '../JourneyTeam.vue'
import ExpeditionParty from '../ExpeditionParty.vue'

vi.mock('@arcadia-eternity/expedition', async importOriginal => ({
  ...(await importOriginal<typeof import('@arcadia-eternity/expedition')>()),
  openingMember: () => undefined,
  learnable: () => ['new', 'ultimate', 'extra'],
  skillTrials: () => [],
}))
vi.mock('@/stores/gameData', () => ({ useGameDataStore: () => ({ getNature: () => undefined }) }))
vi.mock('@/utils/teamBuildComparison', () => ({ buildStatSteps: () => ({}), statList: [] }))
vi.mock('@/i18n/environment', () => ({ gameplayName: () => '' }))

function prepare() {
  const team = ['a', 'b'].map(id => ({ id, skills: ['old', 'locked'], gems: {} }))
  return shallowMount(JourneyTeam, {
    props: {
      current: { run: { team, lead: 'a', relics: {} } },
      content: {
        index: { getSkill: (id: string) => ({ category: id === 'ultimate' ? Category.Climax : 'normal' }) },
        companions: { hint: () => '' },
        rewards: {},
      },
      road: {
        actions: { canExecute: () => true },
        lead: () => ({}),
        moveOptions: (_: unknown, s: string) => ({ equip: s !== 'new', replace: s === 'new' ? ['old'] : [] }),
        replaceNewMove: (...args: string[]) => args,
        equip: (...args: string[]) => args,
      },
    } as unknown as InstanceType<typeof JourneyTeam>['$props'],
  })
}
describe('journey team', () => {
  it('only equips a climax move in the dedicated slot', async () => {
    const wrapper = prepare()
    await wrapper.get('button.critical').trigger('click')
    const candidates = wrapper.findAll('.moves:last-child button')
    expect(candidates.map(c => c.element.hasAttribute('disabled'))).toEqual([true, false, true])
    await candidates[1].trigger('click')
    expect(wrapper.emitted('act')).toEqual([[['a', 'ultimate']]])
  })
  it.each([true, false])('pairs compatible moves in either order, slot first %s', async slotFirst => {
    const wrapper = prepare()
    expect(wrapper.findAll('.slot:not(.critical)')).toHaveLength(4)
    expect(wrapper.findAll('.slot.critical.empty')).toHaveLength(1)
    const slot = wrapper.get('button.equipped-move')
    const move = wrapper.get('.moves:last-child button')
    await (slotFirst ? slot : move).trigger('click')
    expect(wrapper.emitted('act')).toBeUndefined()
    await (slotFirst ? move : slot).trigger('click')
    expect(wrapper.emitted('act')).toEqual([[['a', 'new', 'old']]])
  })
  it('clears selection on member change and fills an empty slot', async () => {
    const wrapper = prepare()
    await wrapper.get('button.equipped-move').trigger('click')
    wrapper.getComponent(ExpeditionParty).vm.$emit('select', 'b')
    await wrapper.vm.$nextTick()
    expect(wrapper.get('button.equipped-move').attributes('aria-pressed')).toBe('false')
    await wrapper.get('button.empty:not(.critical)').trigger('click')
    expect(wrapper.get('.moves:last-child button').attributes()).toHaveProperty('disabled')
    await wrapper.get('.moves:last-child button:last-child').trigger('click')
    expect(wrapper.emitted('act')).toEqual([[['b', 'extra']]])
  })
})
