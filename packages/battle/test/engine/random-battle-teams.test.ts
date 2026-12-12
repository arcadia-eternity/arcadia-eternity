import { expect, it } from 'vitest'
import { drawRandomBattleTeams, EnvironmentRulesSchema } from '../../engine'
import classic from '../../../../packs/environment-training-120/package.json'
import shipped from '../../../../packs/environment-random-battle/package.json'

it('uses the 120 battle mechanics and skill parameters while drawing full teams without selection', () => {
  const rules = EnvironmentRulesSchema.parse(shipped.arcadiaEnvironment.rules)
  expect(rules.mechanics).toEqual({
    ...classic.arcadiaEnvironment.rules.mechanics,
    individualValueDefault: 120,
    teamSelection: { enabled: false },
  })
  expect(rules.skillParameters).toEqual(classic.arcadiaEnvironment.rules.skillParameters)
})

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
    for (const pet of team) expect(pet.ivs).toEqual({ hp: 120, atk: 120, def: 120, spa: 120, spd: 120, spe: 120 })
    expect(new Set(team.map(pet => pet.species)).size).toBe(6)
  }
})
