import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import { newProfile, type ExpeditionContent } from '@arcadia-eternity/expedition'
import EggHall from '../EggHall.vue'

it('shows suspended and available eggs together when a target is unavailable or changes tier', () => {
  const dilan = { id: 'dilan', starter: 'pet_dilan', egg: { tier: 'rare' } }
  const content = {
    families: [dilan, ...['common', 'epic', 'legendary', 'special'].map(tier => ({ egg: { tier } }))],
    find: (key: string) => (key === dilan.id ? dilan : undefined),
    world: { name: () => '迪兰' },
  } as unknown as ExpeditionContent
  const profile = newProfile('saved-eggs')
  profile.serial = 3
  profile.eggs = [
    { serial: 0, tier: 'rare', source: 'candy', target: 'absent', remaining: 1 },
    { serial: 1, tier: 'common', source: 'trainer', target: 'dilan', remaining: 2 },
    { serial: 2, tier: 'rare', source: 'candy', target: 'dilan', remaining: 3 },
  ]
  const view = mount(EggHall, {
    props: { content, profile, busy: false },
    global: { stubs: { GameSettings: true, ItemIcon: true, ExpeditionImage: true } },
  })
  try {
    const rows = view.findAll('li')
    expect(rows[0].text()).toContain('#1 暂停孵化')
    expect(rows[1].text()).toContain('#2 暂停孵化')
    expect(rows[2].text()).toContain('迪兰精元蛋')
    expect(rows[2].text()).toContain('还需 3 胜')
  } finally {
    view.unmount()
  }
})
