import { shallowMount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import type { Run } from '@arcadia-eternity/expedition'
import ArenaDesk from '../ArenaDesk.vue'
import dispute from '../arena-audio/special/dispute.mp3'

const effects = vi.hoisted(() => ({ playBundledEffect: vi.fn(), stopEffects: vi.fn() }))
vi.mock('@/composition/sound', () => ({ useSound: () => effects }))

type Arena = NonNullable<Run['arena']>

function desk(coins = 1000, fields: Partial<Arena> = {}): Run {
  return {
    wins: 15,
    coins,
    visit: { id: 'sand-arena', wins: 15, choice: 'enter' },
    phase: { kind: 'road' },
    arena: {
      matches: ['n1', 's8', 'n3'].map(id => ({
        id,
        flipped: false,
        seed: 'chick-2',
        red: 160,
        blue: 240,
        prop: { key: 'close' as const, price: 200 },
      })),
      unit: 120,
      remaining: 6,
      version: 1,
      tickets: 0,
      net: 0,
      index: 0,
      ...fields,
    },
  } as Run
}

it('plays the argument once on the basketball verdict and cuts it off on the next card', async () => {
  const run = desk()
  const arena = run.arena!
  arena.matches[0].id = 's16'
  const view = shallowMount(ArenaDesk, { props: { run, busy: false } })
  expect(effects.playBundledEffect).not.toHaveBeenCalled()
  const result = {
    winner: 'red',
    turns: 4,
    outcome: 'watched',
    paid: 0,
    returned: 0,
    tickets: 0,
    propHit: false,
    line: '走步！',
  } as const
  await view.setProps({ run: desk(1000, { ...arena, result: { ...result, winner: 'draw' } }) })
  expect(effects.playBundledEffect).not.toHaveBeenCalled()
  await view.setProps({ run: desk(1000, { ...arena, result }) })
  await view.setProps({ run: desk(1000, { ...arena, result: { ...result } }) })
  expect(effects.playBundledEffect).toHaveBeenCalledExactlyOnceWith(dispute, 0.95)
  effects.stopEffects.mockClear()
  await view.setProps({ run: desk(1000, { ...arena, index: 1 }) })
  expect(effects.stopEffects).toHaveBeenCalledOnce()
  view.unmount()
})

it('previews the subsidized stake, actual return and first-win vouchers before placing a single ticket', async () => {
  const view = shallowMount(ArenaDesk, { props: { run: desk(), busy: false } })
  const confirm = view.get<HTMLButtonElement>('.arena-confirm')
  expect(confirm.element.disabled).toBe(true)
  await view.get('.arena-pick.blue').trigger('click')
  await view.findAll('.arena-stake')[1].trigger('click')
  expect(view.get('.receipt').text()).toContain('票面 240 豆')
  expect(view.get('.receipt').text()).toContain('576 豆')
  expect(view.get('.prize').text()).toContain('普通扭蛋券 ×1')
  expect(confirm.text()).toContain('付 120 豆')
  await view.get('.arena-pick.prop').trigger('click')
  expect(view.get('.receipt').text()).toContain('480 豆')
  expect(view.get('.prize').text()).toContain('普通扭蛋券 ×2')
  expect(view.emitted('choose')).toBeUndefined()
  await confirm.trigger('click')
  expect(view.emitted('choose')).toEqual([['bet/prop/2']])
  await view.setProps({ busy: true })
  expect(confirm.element.disabled).toBe(true)
  view.unmount()
})

it('keeps the free hole accessible with zero coins, resets each round and permits watching after all holes are used', async () => {
  const view = shallowMount(ArenaDesk, { props: { run: desk(0), busy: false } })
  const stakes = () => view.findAll<HTMLButtonElement>('.arena-stake').map(s => s.element.disabled)
  expect(stakes()).toEqual([false, true, true])
  await view.get('.arena-pick.red').trigger('click')
  await view.get('.arena-confirm').trigger('click')
  expect(view.emitted('choose')).toEqual([['bet/red/1']])
  await view.setProps({ run: desk(1000, { index: 1, remaining: 1 }) })
  expect(stakes()).toEqual([false, true, true])
  expect(view.get<HTMLButtonElement>('.arena-confirm').element.disabled).toBe(true)
  expect(view.find('.arena-pick.red .sealed').exists()).toBe(true)
  expect(view.text()).not.toContain('楼兰')
  await view.setProps({ run: desk(1000, { index: 2, remaining: 0 }) })
  expect(stakes()).toEqual([])
  expect(view.get<HTMLButtonElement>('.arena-pick.red').element.disabled).toBe(true)
  const controls = view.findAll('footer button')
  expect(controls.map(b => b.text())).toEqual(['只看不押', '离开'])
  await controls[0].trigger('click')
  await controls[1].trigger('click')
  expect(view.emitted('choose')).toEqual([['bet/red/1'], ['watch'], ['leave']])
  view.unmount()
})

it('separates the side that won from a successful prop and shows the net amount plus awarded vouchers', async () => {
  const run = desk(1360, {
    remaining: 4,
    tickets: 2,
    net: 360,
    result: {
      winner: 'blue',
      turns: 6,
      outcome: 'won',
      pick: 'prop',
      paid: 120,
      returned: 480,
      tickets: 2,
      propHit: true,
      line: '险些打平。',
    },
  })
  const view = shallowMount(ArenaDesk, { props: { run, busy: false } })
  const result = view.get('.arena-result')
  expect(result.text()).toContain('蓝方胜')
  expect(result.text()).toContain('押「险胜」')
  expect(result.text()).toContain('+360 豆')
  expect(result.get('.prize').text()).toContain('普通扭蛋券 +2')
  await result.get('button').trigger('click')
  expect(view.emitted('choose')).toEqual([['next']])
  view.unmount()
})

it('shows a void bet as a refund and closes the final bout without offering another wager', async () => {
  const run = desk(1000, {
    index: 2,
    result: {
      winner: 'draw',
      turns: 8,
      outcome: 'void',
      pick: 'red',
      paid: 120,
      returned: 120,
      tickets: 0,
      propHit: false,
      line: '锣响了八遍。',
    },
  })
  const view = shallowMount(ArenaDesk, { props: { run, busy: false } })
  const result = view.get('.arena-result')
  expect(result.text()).toMatch(/平局.*退票.*返还 120/)
  expect(view.find('.prize').exists()).toBe(false)
  expect(view.find('.stakes').exists()).toBe(false)
  await result.get('button').trigger('click')
  expect(view.emitted('choose')).toEqual([['leave']])
  view.unmount()
})
