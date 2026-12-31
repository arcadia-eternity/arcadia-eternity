import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { beforeEach, expect, it } from 'vitest'
import { BattleMessageType, type BattleState } from '@arcadia-eternity/const'
import { arenaBoard, type Run } from '@arcadia-eternity/expedition'
import { useBattleStore, type TimestampedBattleMessage } from '@/stores/battle'
import ArenaCast from '../ArenaCast.vue'
import ArenaSpectator from '../ArenaSpectator.vue'

beforeEach(() => setActivePinia(createPinia()))

function watchMatch(key?: 'quick' | 'fifth' | 'pair') {
  const store = useBattleStore()
  store.battleState = {
    currentTurn: 5,
    players: [
      { id: 'red', activePet: 'swift' },
      { id: 'blue', activePet: 'guest' },
    ],
  } as BattleState
  const board = arenaBoard({
    wins: 15,
    visit: { id: 'sand-arena', wins: 15, choice: 'enter' },
    arena: {
      matches: [
        { id: key === 'pair' ? 's3' : 's7', flipped: true, red: 160, blue: 240, prop: key && { key, price: 225 } },
      ],
      index: 0,
      unit: 120,
      ticket: key && { pick: 'prop', holes: 2, paid: 120 },
    },
  } as Run)
  return mount(ArenaSpectator, { props: { board, fast: false, skipping: false } })
}

it('prints the locked ticket and only stamps a lost deadline once playback reaches turn six', async () => {
  const view = watchMatch('quick')
  const store = useBattleStore()
  expect(view.text()).toContain('蓝方练习生')
  expect(view.text()).toContain('×2.25')
  expect(view.text()).toContain('票面 240 豆')
  expect(view.text()).toContain('猜中返 540 豆')
  store.battleEndReceived = true
  await nextTick()
  expect(view.text()).not.toContain('未中')
  store.battleState!.currentTurn = 6
  await nextTick()
  expect(view.text()).toContain('未中')
  view.unmount()
})

it('follows the actual featured side and the first dice roll even if a later roll differs', async () => {
  const view = watchMatch('pair')
  const store = useBattleStore()
  const roll = (target: string, baseMarkId: string) =>
    ({ type: BattleMessageType.MarkApply, data: { target, baseMarkId } }) as TimestampedBattleMessage
  store.log.push(roll('swift', 'mark_baozi'))
  await nextTick()
  expect(view.text()).not.toContain('未中')
  store.log.push(roll('guest', 'mark_shunzi'), roll('guest', 'mark_yidui'))
  await nextTick()
  expect(view.text()).toContain('未中')
  view.unmount()
})

it('allows playback controls for a spectator with no ticket and disables both on skip', async () => {
  const view = watchMatch()
  expect(view.text()).toContain('只看不押')
  expect(view.text()).not.toContain('票面')
  const [speed, skip] = view.findAll<HTMLButtonElement>('button')
  await speed.trigger('click')
  expect(view.emitted('update:fast')).toEqual([[true]])
  expect(view.emitted('skip')).toBeUndefined()
  await skip.trigger('click')
  expect(view.emitted('skip')).toEqual([[]])
  await view.setProps({ skipping: true })
  expect(speed.element.disabled && skip.element.disabled).toBe(true)
  view.unmount()
})

it('cues the special act on its real moves and mirrors the basketball on the blue side', async () => {
  const view = mount(ArenaCast, { props: { match: 's7', skill: 'skill_shengbo', blue: true } })
  expect(view.text()).toBe('Music！')
  await view.setProps({ skill: 'skill_suike' })
  expect(view.find('.act').exists()).toBe(false)
  await view.setProps({ skill: 'skill_leiguangqiu' })
  expect(view.find('.blue [aria-label="篮球"]').exists()).toBe(true)
  await view.setProps({ match: 's1', skill: 'skill_leishentianmingshan' })
  expect(view.text()).toBe('我要秒杀你！')
  await view.setProps({ match: 'n1' })
  expect(view.find('.act').exists()).toBe(false)
  view.unmount()
})
