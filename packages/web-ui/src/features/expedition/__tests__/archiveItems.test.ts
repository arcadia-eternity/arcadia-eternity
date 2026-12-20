import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { expect, it } from 'vitest'
import type { ExpeditionContent, Profile } from '@arcadia-eternity/expedition'
import ArchiveItems from '../ArchiveItems.vue'

it('unlocks a whole skill gem family from any variant and shows partner gem details', async () => {
  const gem = (id: string, title: string, detail: string, family: string, rarity = 'rare') => ({
    id,
    title,
    detail,
    category: 'gem',
    rarity,
    gem: { family },
  })
  const content = {
    rewards: {
      relics: [],
      items: [
        gem('aim.substitute-burn', '定向异构·烧伤宝石', '烧伤也满足异常增威条件', 'substitute'),
        gem('aim.substitute-poison', '定向异构·中毒宝石', '中毒也满足异常增威条件', 'substitute', 'epic'),
        gem('aim.heavy', '定向重击宝石', '提高威力', 'heavy'),
        {
          id: 'partner.survival',
          category: 'gem',
          title: '不屈宝石',
          detail: '每战可抵挡 1 次致命伤害，保留 1 点体力',
          rarity: 'rare',
          partnerGem: { id: 'survival' },
        },
      ],
    },
  } as unknown as ExpeditionContent
  const profile = {
    itemDiscoveries: ['aim.substitute-burn', 'partner.survival'],
    history: [],
    tickets: {},
  } as unknown as Profile
  const wrapper = mount(ArchiveItems, {
    props: { content, profile, developerMode: false },
    global: { plugins: [createPinia()], stubs: { ItemIcon: true } },
  })

  await wrapper
    .findAll('button')
    .find(button => button.text() === '招式宝石')!
    .trigger('click')
  expect(wrapper.findAll('li')).toHaveLength(2)
  expect(wrapper.get('.item-book-tools span').text()).toBe('2 / 7')
  expect(wrapper.get('li').text()).toContain('异构宝石')
  expect(wrapper.get('li').text()).toContain('目标带有指定异常时，也满足原招的异常增威条件')
  expect(wrapper.get('li').text()).not.toContain('中毒')
  expect(wrapper.findAll('li')[1].text()).toBe('未解锁')

  await wrapper.get('input').setValue('中毒')
  const card = wrapper.get('li')
  expect(wrapper.findAll('li')).toHaveLength(1)
  expect(card.findAll('strong').map(name => name.text())).toEqual(['异构宝石'])
  expect(card.findAll('p').map(detail => detail.text())).toEqual(['目标带有指定异常时，也满足原招的异常增威条件'])
  expect(card.text()).toContain('稀有 · 史诗')

  await wrapper.get('input').setValue('重击')
  expect(wrapper.findAll('li')).toHaveLength(0)
  await wrapper.get('input').setValue('')
  await wrapper
    .findAll('button')
    .find(button => button.text() === '精灵宝石')!
    .trigger('click')
  expect(wrapper.get('li p').text()).toBe('每战可抵挡 1 次致命伤害，保留 1 点体力')
  wrapper.unmount()
})
