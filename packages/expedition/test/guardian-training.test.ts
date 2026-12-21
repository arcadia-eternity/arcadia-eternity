import { describe, expect, it } from 'vitest'
import { individualValueSpread, trainingStat } from '@arcadia-eternity/const'
import { guardianBoss, guardian } from '../src/standard/guardians'
import { bossPolicies, encounterLevel, guardianController, guardianLevel } from '../src/standard/bosses'

const north = 'northern-spirit-beasts-community:pet_'
const south = 'southern-soul-beasts-community:pet_'
const cases = [
  [north + 'mulingshou', 2, 'Impish', 6, 1.5, 1.5],
  [north + 'mailingshou', 3, 'Modest', 252, 1, 1],
  [north + 'huanlingshou', 3, 'Jolly', 6, 1.25, 1.5],
  [north + 'zhaolingshou', 4, 'Adamant', 6, 1.25, 1.25],
  [north + 'yuelingshou', 3, 'Impish', 0, 2, 2.5],
  [north + 'qinlingshou', 4, 'Modest', 6, 1.5, 1.75],
  [north + 'yilingshou', 4, 'Timid', 6, 2.5, 2.5],
  [south + 'tonghunshou', 4, 'Modest', 6, 1.75, 1.75],
  [south + 'shihunshou', 4, 'Calm', 6, 1.5, 1.5],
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
