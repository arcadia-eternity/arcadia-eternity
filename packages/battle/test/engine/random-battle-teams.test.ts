import { expect, it } from 'vitest'
import { drawRandomBattleTeams, EnvironmentRulesSchema } from '../../engine'
import classic from '../../../../packs/environment-training-120/package.json'
import shipped from '../../../../packs/environment-random-battle/package.json'

it('requires prepared references and never draws a partial or duplicate-species team', () => {
  const rules = EnvironmentRulesSchema.parse(shipped.arcadiaEnvironment.rules)
  expect(rules.team?.randomPool?.every(entry => entry.presets?.length)).toBe(true)
  expect(() => drawRandomBattleTeams(rules)).toThrow('尚未准备')
  expect(() => drawRandomBattleTeams({ ...rules, team: { randomPool: [] } })).toThrow('随机精灵池为空')
  const pool = Array.from({ length: 8 }, (_, i) => ({
    species: 'test:species-' + i,
    sets: ['a', 'b'].map(build => ({ nature: 'Hardy', skills: ['test:' + build] })),
  }))
  const configured = { ...rules, team: { ...rules.team, randomPool: pool } }
  for (const restriction of [{ element: 'Fire' }, { weaknesses: ['Water'] }, { group: 'form' }]) {
    expect(() =>
      drawRandomBattleTeams({
        ...rules,
        team: { ...rules.team, randomPool: pool.map(entry => ({ ...entry, ...restriction })) },
      }),
    ).toThrow(/无法组成|不足/)
  }
  expect(() => drawRandomBattleTeams({ ...rules, team: { ...rules.team, randomPool: pool.slice(0, 5) } })).toThrow(
    '不足',
  )
  const draw = (seed: string) =>
    drawRandomBattleTeams(configured, seed).map(team => team.map(({ id: _id, ...build }) => build))
  const teams = draw('test')
  expect(draw('test')).toEqual(teams)
  expect(draw('another')).not.toEqual(teams)
  expect(teams[0]).not.toEqual(teams[1])
  for (const team of teams) {
    expect(team).toHaveLength(6)
    expect(new Set(team.map(pet => pet.species)).size).toBe(6)
  }
})

it('shares the 120 battle behavior without changing random team training rules', () => {
  const random = EnvironmentRulesSchema.parse(shipped.arcadiaEnvironment.rules)
  const original = EnvironmentRulesSchema.parse(classic.arcadiaEnvironment.rules)
  const behavior = {
    multiplicativeDamageBonuses: true,
    selfStatusUsesOpponentEvasion: true,
    combineMultihitPower: false,
    simultaneousSwitchSkills: true,
  }
  expect(random.mechanics).toMatchObject(behavior)
  expect(original.mechanics).toMatchObject(behavior)
  expect(random.mechanics?.individualValues?.max).toBe(31)
  expect(original.mechanics?.individualValues?.max).toBe(120)
  expect(random.mechanics?.teamSelection?.enabled).toBe(false)
})
