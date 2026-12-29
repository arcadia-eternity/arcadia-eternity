import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it } from 'vitest'
import {
  BattleMessageType as Event,
  type BattleMessage,
  type PlayerMessage,
  type petId,
  type playerId,
  type speciesId,
} from '@arcadia-eternity/const'
import DoublesStatus from '@/components/battle/DoublesStatus.vue'
import EggReveal from '../EggReveal.vue'
import { battleFeedback, combineFeedback } from '../battleFeedback'

beforeEach(() => {
  setActivePinia(createPinia())
})

it('keeps the ally label on the guest when two identical pets trade places', async () => {
  const team = ['mine', 'guest'].map(id => ({
    id: id as petId,
    isUnknown: false,
    speciesID: 'pet_yingguangdie' as speciesId,
    element: 'Bug',
    name: '荧光蝶',
    level: 32,
    currentHp: 90,
    maxHp: 90,
    marks: [],
  }))
  const side = (index: number): PlayerMessage => ({
    team,
    teamAlives: team.length,
    id: 'player' as playerId,
    name: '远征队',
    rage: 20,
    maxRage: 100,
    activePet: team[index].id,
    activePets: [team[index], team[1 - index]].map(({ id }) => ({ id, rage: 20, maxRage: 100 })),
  })
  const view = mount(DoublesStatus, {
    props: { player: side(0), side: 'left', actor: 'mine', alliedPet: 'guest' },
    global: { stubs: { PetIcon: true, ElementIcon: true, BattleBarNumber: true } },
  })
  const levels = () => view.findAll('.level').map(node => node.text())
  expect(levels()).toEqual(['Lv. 32', '友军 32级'])
  await view.setProps({ player: side(1) })
  expect(levels()).toEqual(['友军 32级', 'Lv. 32'])
  expect(view.get('[aria-current="true"] .level').text()).toBe('Lv. 32')
  view.unmount()
})

it('renders a simultaneous hatch as one dismissible reveal', async () => {
  const results = [
    { species: 'pet_dilan', label: '迪兰', detail: '淹没' },
    { species: 'pet_xiuxiu', label: '休休' },
  ]
  const wrapper = mount(EggReveal, { props: { results, hatching: true }, global: { stubs: { PartnerArt: true } } })
  expect(wrapper.findAll('.award')).toHaveLength(2)
  expect(wrapper.text()).toContain('淹没')
  await wrapper.get('.reveal').trigger('click')
  expect(wrapper.emitted('done')).toHaveLength(1)
  wrapper.unmount()
})

it('uses causal parent IDs and actual deltas, ignoring attempts, unrelated messages, zero healing and failed effects', () => {
  const cue = battleFeedback({
    instance: id => (id === 'burn' ? 'mark_shaoshang' : id === 'energy' ? 'mark_energy' : undefined),
    mark: id => (id === 'mark_shaoshang' ? '烧伤' : id === 'mark_energy' ? '蓄能' : id),
    skill: () => '炎火',
  })
  const dispatch = (type: Event, data: unknown, sequenceId: number, parentSequenceId?: number) =>
    cue({ type, data, sequenceId, parentSequenceId, battleId: 'test', stateDelta: undefined } as BattleMessage)
  expect(dispatch(Event.SkillUse, { baseSkill: 'skill_fire' }, 1)).toBeUndefined()
  expect(dispatch(Event.EffectApply, { effect: 'expedition/gem/spark' }, 2, 1)).toBeUndefined()
  expect(dispatch(Event.RageChange, { before: 20, after: 35, reason: 'skillHit' }, 3, 1)).toBeUndefined()
  expect(dispatch(Event.MarkApply, { baseMarkId: 'mark_shaoshang', mark: { isActive: true } }, 4, 2)).toEqual({
    from: '火种',
    result: '烧伤',
  })
  expect(dispatch(Event.EffectApply, { effect: 'energy-gain', source: 'energy' }, 5, 1)).toBeUndefined()
  expect(dispatch(Event.Heal, { actualAmount: 0, amount: 99 }, 6, 5)).toBeUndefined()
  expect(dispatch(Event.RageChange, { before: 100, after: 100, reason: 'effect' }, 7, 5)).toBeUndefined()
  const rage = dispatch(Event.RageChange, { before: 84, after: 100, reason: 'effect' }, 8, 5)!
  expect(rage).toEqual({ from: '蓄能', result: '怒气', amount: 16 })
  expect(dispatch(Event.EffectApply, { effect: 'burn-turn', source: 'burn' }, 9)).toBeUndefined()
  const burn = dispatch(Event.Damage, { hpLoss: 23 }, 10, 9)!
  expect(combineFeedback([rage, burn], burn)).toEqual([rage, { from: '烧伤', result: '伤害', amount: 46 }])
  expect(dispatch(Event.EffectApplyFail, { effect: 'energy-gain', source: 'energy' }, 11, 1)).toBeUndefined()
})
