// @vitest-environment node
import { expect, it, vi } from 'vitest'
import type { Run } from '@arcadia-eternity/expedition'
import { createExhibitionHistory, exhibitionReceipt, exhibitionOpen, newLedger, recordShow } from '../exhibition'

it('opens for exactly fourteen Beijing days, independently of browser time zone', () => {
  const first = Date.parse('2026-12-30T16:00:00Z')
  const end = first + 14 * 86400000
  expect([first - 1, first, end - 1, end].map(exhibitionOpen)).toEqual([false, true, true, false])
})

it('keeps completed matches for the active account between visits and stops at closing time', () => {
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: storage.get.bind(storage), setItem: storage.set.bind(storage) })
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-01T00:00:00Z'))
  try {
    const owner = { platform: 'toy', account: 'visitor' } as const
    const arena = { index: 0, matches: [{ id: 'n1' }] } as NonNullable<Run['arena']>
    const album = createExhibitionHistory(owner)
    album.offer('n1')
    expect(album.rotation).toEqual({ misses: 0, played: [] })
    album.offer('s1')
    album.offer('s1')
    expect(createExhibitionHistory(owner).rotation.misses).toBe(2)
    album.offer('s20')
    expect(createExhibitionHistory(owner).rotation).toEqual({ misses: 0, played: ['s20'] })
    expect(createExhibitionHistory({ ...owner, account: 'other' }).rotation.played).toEqual([])
    album.record(arena)
    expect(album.count.value).toBe(0)
    arena.result = {
      outcome: 'watched',
      winner: 'red',
      turns: 4,
      paid: 0,
      returned: 0,
      tickets: 0,
      propHit: false,
      line: 'ok',
    }
    album.record(arena)
    album.record(arena)
    expect(createExhibitionHistory(owner).count.value).toBe(2)
    expect(createExhibitionHistory({ ...owner, account: 'other' }).count.value).toBe(0)
    expect(createExhibitionHistory({ ...owner, platform: 'lamp' }).count.value).toBe(0)
    arena.matches[0].id = 's20'
    clock.mockReturnValue(Date.parse('2027-01-13T16:00:00Z'))
    album.offer('s16')
    expect(album.rotation).toEqual({ misses: 0, played: ['s20'] })
    album.record(arena)
    expect(album.count.value).toBe(2)
  } finally {
    vi.unstubAllGlobals()
    clock.mockRestore()
  }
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
