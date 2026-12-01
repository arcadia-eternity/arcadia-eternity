import { validateMark } from '@arcadia-eternity/schema'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import DexCard from '../DexCard.vue'
import MarkDetail from '../MarkDetail.vue'

const fixture = vi.hoisted(() => ({ id: '', marks: {} as Record<string, unknown> }))
vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: fixture.id } }) }))
vi.mock('i18next-vue', () => ({
  useTranslation: () => ({ i18next: { t: (key: string) => (key === 'dex.markDetail.unlimited' ? '无限制' : key) } }),
}))
vi.mock('@/stores/resource', () => ({ useResourceStore: () => ({ loaded: true, getMarkImage: () => '' }) }))
vi.mock('@/stores/gameData', () => ({ useGameDataStore: () => ({ loaded: true, marks: { byId: fixture.marks } }) }))

it('shows only the relevant pet presence hint on both Dex surfaces', async () => {
  for (const [id, durationClock, persistent, duration, hint] of [
    [
      'mark_guanghuizhiying',
      { kind: 'globalRound', start: 'nextRound' },
      false,
      '1 回合',
      '精灵印记仅在持有者在场时计时',
    ],
    ['legacy', undefined, false, '1 回合', '精灵印记仅在持有者在场时计时'],
    [
      'player-action',
      { kind: 'playerAction', bind: 'source' },
      false,
      '施加方玩家行动机会 1 次',
      '精灵印记在持有者下场后仍计时',
    ],
    ['permanent', undefined, true, undefined, undefined],
  ] as const) {
    const mark = validateMark({ id, config: { duration: 1, persistent, durationClock } })
    fixture.id = id
    fixture.marks[id] = mark
    const card = shallowMount(DexCard, { props: { item: mark, type: 'marks' } })
    const detail = shallowMount(MarkDetail)
    try {
      await flushPromises()
      for (const view of [card, detail]) {
        if (duration) expect(view.text()).toContain(duration)
        if (hint) expect(view.text()).toContain(hint)
        else expect(view.text()).not.toMatch(/计时|流逝/)
      }
      if (persistent) {
        expect(card.text()).toContain('永久')
        expect(detail.text()).toContain('无限制')
      }
    } finally {
      card.unmount()
      detail.unmount()
    }
  }
})
