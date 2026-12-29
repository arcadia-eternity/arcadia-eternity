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

it('matches the four invitations to the original knight cards', () => {
  const choices = ['jufeng', 'zhouyu', 'leidian'].map(name => 'phantom-knights-community:pet_' + name)
  const icons = [...choices, 'pet_youming'].map(key => eventOptionIcon('phantom-knights', { key }).asset)
  expect(icons).toEqual(['items-400189', 'items-400190', 'items-400193', 'items-400187'])
})

it('uses the same warm heart at the camp and the bottle, keeping the nectar reward art', () => {
  const heart = eventOptionIcon('camp', { key: 'warm-heart' })
  expect(heart.asset).toBe('items-400223')
  expect(eventOptionIcon('sand-bottle', { key: 'guest' })).toEqual(heart)
  expect(eventOptionIcon('starlight-bloom', { key: 'lure', rewardId: 'nectar.sweet' }).asset).toBe('items-nectar-sweet')
})

it('distinguishes a party revival from a single full revive', () => {
  for (const [key, count] of [
    ['revive.party', 3],
    ['revive.full', 1],
  ] as const) {
    const wrapper = mount(ItemIcon, {
      props: { icon: rewardIcon(key) },
      global: { stubs: { ExpeditionImage: true } },
    })
    expect(wrapper.findAll('expedition-image-stub')).toHaveLength(count)
    wrapper.unmount()
  }
})
