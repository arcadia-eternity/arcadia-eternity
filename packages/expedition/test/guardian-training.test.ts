import {
  fieldNotice,
  tideTurn,
  freezeTurn,
  frostTurn,
  recentlyFrozen,
} from '@arcadia-eternity/expedition-assets/battle/standard/guardianBreaks'
import { describe, expect, it } from 'vitest'
import { individualValueSpread, trainingStat } from '@arcadia-eternity/const'
import { guardianBoss, guardian } from '../src/standard/guardians'
import { bossPolicies, encounterLevel, guardianController, guardianLevel } from '../src/standard/bosses'

const north = 'northern-spirit-beasts-community:pet_'
const south = 'southern-soul-beasts-community:pet_'
const cases = [
  [north + 'mulingshou', 2, 'Impish', 6, 1.5, 1.5],
  [north + 'mailingshou', 1, 'Modest', 252, 1, 1],
  [north + 'huanlingshou', 3, 'Jolly', 6, 1.25, 1.5],
  [north + 'zhaolingshou', 4, 'Adamant', 6, 1.25, 1.25],
  [north + 'yuelingshou', 3, 'Impish', 0, 2, 2.5],
  [north + 'qinlingshou', 4, 'Adamant', 6, 1.5, 1.75],
  [north + 'yilingshou', 4, 'Timid', 6, 2.5, 2.5],
  [south + 'tonghunshou', 4, 'Modest', 6, 1.75, 1.75],
  [south + 'shihunshou', 4, 'Calm', 6, 1.5, 1.5],
  ['expedition-phantom:pet_yinglingdehuanshi', 4, 'Modest', 6, 1.5, 1.5],
  [south + 'yuanhunshou', 4, 'Timid', 6, 2, 2],
] as const

describe('invited guardians', () => {
  it.each(cases)('scales the trained HP of %s by chapter', (species, divisions, nature, hp, early, late) => {
    const boss = guardianBoss(species)!
    expect(boss.divisions).toBe(divisions)
    const first = species.startsWith(north) ? 3 : 5
    for (const [chapter, level, ratio] of [
      [first, 67, early],
      [first + 1, 104, late],
    ]) {
      const fighter = boss.fighter(123, level, chapter)
      expect(fighter.nature).toBe(nature)
      expect(fighter.ivs).toEqual(individualValueSpread(31))
      expect(fighter.evs.hp).toBe(hp)
      expect(Object.values(fighter.evs).reduce((sum, n) => sum + n, 0)).toBe(510)
      expect(fighter.maxHp).toBe(Math.floor(trainingStat('hp', 123, level, 31, hp, 1) * ratio))
      expect(fighter.level).toBe(Math.min(level, 100))
      expect(bossPolicies[guardianController(species, level)].scriptedLevel).toEqual(
        level > 100 ? { species, level } : undefined,
      )
    }
  })
  it('uses the highest team level for the invitation only', () => {
    const run = { team: [{ level: 63 }, { level: 100, hp: 0 }, { level: 91 }] }
    const stop = { kind: 'leader', roster: [south + 'yuanhunshou'], level: 96 } as const
    expect(guardianLevel(run)).toBe(105)
    expect(encounterLevel(run, { ...stop, invitation: true })).toBe(105)
    expect(encounterLevel(run, stop)).toBe(96)
    expect(encounterLevel(run, { ...stop, roster: ['pet_sadan'], invitation: true })).toBe(96)
    expect(guardianController(stop.roster[0], 100)).toBe(guardian)
  })
})

describe('invitation fields', () => {
  const turns = Array.from({ length: 21 }, (_, i) => i + 1)
  it('keeps the water, frostbite and freeze schedules distinct', () => {
    expect(turns.filter(tideTurn)).toEqual([5, 10, 15, 18, 21])
    expect(turns.filter(frostTurn)).toEqual([6, 11, 14])
    expect(turns.filter(freezeTurn)).toEqual([6, 11, 16, 21])
  })
  it('caps quake and sand and keeps typhoon growing independently', () => {
    const notice = (kind: 'ground' | 'sand' | 'wind', turn: number) => fieldNotice(kind, turn, 1, 500)
    expect([1, 4, 7, 10, 31].map(t => notice('ground', t))).toEqual(
      [5, 10, 15, 20, 20].map(n => '强震 ' + n / 5 + ' 级 · 技能减伤 ' + n + '%'),
    )
    expect(notice('wind', 31)).toContain('200%')
    for (const [turn, amount] of [
      [10, 30],
      [11, 60],
      [20, 60],
      [21, 100],
      [31, 100],
    ])
      expect(notice('sand', turn)).toContain(amount + ' 点')
  })
  it('shows the opening heat, a ready burst and the spent counter', () => {
    const base = (1 << 16) + 1
    expect(fieldNotice('fire', 1, 1, 500)).toBe('炎爆 50/100')
    expect(fieldNotice('fire', 1, base + 50, 500)).toBe('炎爆 50/100')
    expect(fieldNotice('fire', 7, base + 100, 500)).toContain('炎爆就绪')
    expect(fieldNotice('fire', 8, base, 500)).toBe('炎爆 0/100')
  })
  it('prevents consecutive freezes only through the turn after the last one', () => {
    const frozenAtSix = (1 << 16) + 1 + 6
    expect(recentlyFrozen(1, 6)).toBe(false)
    expect(recentlyFrozen(frozenAtSix, 6)).toBe(true)
    expect(recentlyFrozen(frozenAtSix, 7)).toBe(true)
    expect(recentlyFrozen(frozenAtSix, 8)).toBe(false)
  })
})
