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
        gem('gem.extend-burn', '延续·烧伤宝石', '烧伤延长一回合', 'extend'),
        gem('aim.extend-burn', '定向延续·烧伤宝石', '烧伤延长一回合', 'extend', 'epic'),
        gem('gem.extend-poison', '延续·中毒宝石', '中毒延长一回合', 'extend'),
        gem('gem.force', '加力宝石', '提高威力', 'force'),
        {
          id: 'partner.flow',
          category: 'gem',
          title: '气流宝石',
          detail: '在场时回合末回复 10 怒',
          rarity: 'rare',
          partnerGem: { id: 'flow' },
        },
      ],
    },
  } as unknown as ExpeditionContent
  const profile = {
    itemDiscoveries: ['aim.extend-burn', 'partner.flow'],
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
  expect(wrapper.get('li').text()).toContain('延续宝石')
  expect(wrapper.get('li').text()).toContain('指定印记的持续时间 +1 回合')
  expect(wrapper.get('li').text()).not.toContain('中毒')
  expect(wrapper.findAll('li')[1].text()).toBe('未解锁')

  await wrapper.get('input').setValue('中毒')
  const card = wrapper.get('li')
  expect(wrapper.findAll('li')).toHaveLength(1)
  expect(card.findAll('strong').map(name => name.text())).toEqual(['延续宝石'])
  expect(card.findAll('p').map(detail => detail.text())).toEqual(['指定印记的持续时间 +1 回合'])
  expect(card.text()).toContain('稀有 · 史诗')

  await wrapper.get('input').setValue('加力')
  expect(wrapper.findAll('li')).toHaveLength(0)
  await wrapper.get('input').setValue('')
  await wrapper
    .findAll('button')
    .find(button => button.text() === '精灵宝石')!
    .trigger('click')
  expect(wrapper.get('li p').text()).toBe('在场时回合末回复 10 怒')
  wrapper.unmount()
})
