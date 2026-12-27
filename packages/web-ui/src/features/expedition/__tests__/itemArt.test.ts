import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import ItemIcon from '../ItemIcon.vue'
import { eventOptionIcon, rewardIcon } from '../itemArt'

it('shows the departure icon when skipping training', () => {
  const leave = eventOptionIcon('camp', { key: 'leave' })
  for (const event of ['fire-kiln', 'friendship', 'wooden-bridge']) {
    expect(eventOptionIcon(event, { key: 'pass' })).toEqual(leave)
  }
})

it('shows the bound emblem on rewards, counter duplicates and event options', () => {
  const markId = 'mark_emblem_zhuiji'
  for (const icon of [
    rewardIcon('emblem', undefined, 'member/' + markId),
    rewardIcon('emblem.2', undefined, 'member/' + markId),
    eventOptionIcon('forge', { key: 'equip', emblem: markId }),
  ]) {
    const wrapper = mount(ItemIcon, { props: { icon }, global: { stubs: { MarkIcon: true } } })
    expect(wrapper.getComponent({ name: 'MarkIcon' }).props('markId')).toBe(markId)
    wrapper.unmount()
  }
})

it('uses the same generic emblem for the archive and open choices', () => {
  const icon = rewardIcon('emblem')
  expect(eventOptionIcon('race', { key: 'emblem' })).toEqual(icon)
  expect(icon.asset).toBe('items-emblem')
  expect(icon.markId).toBeUndefined()
})
