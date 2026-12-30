// @vitest-environment node
import { expect, it } from 'vitest'
import { exhibitionReceipt, exhibitionOpen, newLedger, recordShow } from '../exhibition'

it('opens for exactly fourteen Beijing days, independently of browser time zone', () => {
  const first = Date.parse('2026-12-30T16:00:00Z')
  const end = first + 14 * 86400000
  expect([first - 1, first, end - 1, end].map(exhibitionOpen)).toEqual([false, true, true, false])
})

it('prints the settled balance and counts refunded tickets separately from spectators', () => {
  const watched = recordShow(newLedger(), '狂野，震撼亚洲', 'watched', 1000)
  expect(exhibitionReceipt(watched).stamp).toBe('占座')
  const lost = recordShow(watched, '狂野，震撼亚洲', 'lost', 800)
  const refunded = recordShow(lost, '吴一把', 'void', 800)
  expect(refunded).toMatchObject({ chips: 800, won: 0, lost: 1, void: 1, watched: 1, rounds: 3 })
  expect(exhibitionReceipt(refunded).text).toContain('净收益 -200 筹码。最后一场《吴一把》')
  const won = recordShow(refunded, '空中接力', 'won', 1210)
  expect(exhibitionReceipt(won).profit).toBe('+210 筹码')
  expect(exhibitionReceipt(won).text).toContain('押中 1')
})
