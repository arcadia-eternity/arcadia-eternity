import { validateMark } from '@arcadia-eternity/schema'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import DexCard from '../DexCard.vue'
import MarkDetail from '../MarkDetail.vue'

const fixture = vi.hoisted(() => ({ id: '', marks: {} as Record<string, unknown> }))
vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: fixture.id } }) }))
vi.mock('i18next-vue', () => ({ useTranslation: () => ({ i18next: { t: (key: string) => key } }) }))
vi.mock('@/stores/resource', () => ({ useResourceStore: () => ({ loaded: true, getMarkImage: () => '' }) }))
vi.mock('@/stores/gameData', () => ({ useGameDataStore: () => ({ loaded: true, marks: { byId: fixture.marks } }) }))

it('shows distinct expiry rules beside the same duration on both Dex surfaces', async () => {
  for (const [id, durationClock, rule] of [
    ['mark_guanghuizhiying', { kind: 'globalRound', start: 'nextRound' }, '从施加或刷新后的下一回合末起扣。'],
    ['legacy', undefined, '回合末扣时，施加或刷新当回合也可计入。'],
    ['explicit-round', { kind: 'globalRound' }, '回合末扣时，施加或刷新当回合也可计入。'],
  ] as const) {
    const mark = validateMark({ id, config: { duration: 1, persistent: false, durationClock } })
    fixture.id = id
    fixture.marks[id] = mark
    const card = shallowMount(DexCard, { props: { item: mark, type: 'marks' } })
    const detail = shallowMount(MarkDetail)
    try {
      await flushPromises()
      for (const view of [card, detail]) {
        expect(view.text()).toContain('1 回合')
        expect(view.text()).toContain(`${rule}精灵印记仅在持有者在场时扣减。扣至 0 时进行到期结算。`)
      }
    } finally {
      card.unmount()
      detail.unmount()
    }
  }
})
