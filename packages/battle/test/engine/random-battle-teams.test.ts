import { expect, it } from 'vitest'
import { drawRandomBattleTeams, EnvironmentRulesSchema, type EnvironmentRules } from '../../engine'
import classic from '../../../../packs/environment-training-120/package.json'
import shipped from '../../../../packs/environment-random-battle/package.json'

function draftEntry(species: string) {
  return {
    species,
    element: species,
    weaknesses: [] as string[],
    resistances: [] as string[],
    sets: [
      {
        preset: species,
        role: species,
        nature: 'Hardy',
        skills: [species],
        physical: true,
        draft: {
          counters: [] as string[],
          needs: [] as string[],
          offers: [] as string[],
          reliable: [] as string[],
          self: [] as string[],
        },
      },
    ],
  }
}

function draftTeam(randomPool: ReturnType<typeof draftEntry>[], maxSize: number) {
  return {
    maxSize,
    randomPool,
    randomDraft: {
      minDistinctElements: Math.min(maxSize, 5),
      supportAttemptChance: 1,
      retain: [] as string[],
      conditions: [{ mark: 'rain', reliable: ['setter'], benefitsFrom: ['user'], mutexGroup: 'weather' }],
    },
  }
}

it('requires an independent counter to a shared weakness with only a same-element resist', () => {
  const pool = ['Electric', 'Flying', 'Shadow', 'Ice', 'Light', 'Mystery'].map(element => draftEntry(element))
  const rules = { schemaVersion: 2 as const, team: draftTeam(pool, 6) }
  const draw = () => drawRandomBattleTeams(rules, 3)
  pool[0].resistances.push('Electric')
  pool[1].weaknesses.push('Electric')
  pool[2].weaknesses.push('Electric')
  pool[1].sets[0].draft.counters.push('Electric')
  expect(draw).toThrow('联防')
  pool[3].sets[0].draft.counters.push('Electric')
  expect(draw()[0]).toHaveLength(6)
  pool[4].weaknesses.push('Electric')
  pool[0].resistances = []
  expect(draw).toThrow('联防')
  pool[5].resistances.push('Electric')
  pool[3].sets[0].draft.counters = []
  expect(draw()[0]).toHaveLength(6)
  pool[1].element = 'Ice'
  pool[2].element = 'Light'
  expect(draw).toThrow('联防')
})

it('only recruits reliable support and preserves protected builds, weather, coverage and team bans', () => {
  const user = draftEntry('user')
  const filler = draftEntry('filler')
  const setter = draftEntry('setter')
  user.sets[0].draft.needs.push('rain')
  setter.sets[0].draft.offers.push('rain')
  const team = draftTeam([user, filler, setter], 2)
  const rules: EnvironmentRules = { schemaVersion: 2, team }
  const draw = (seed: number) =>
    drawRandomBattleTeams(rules, seed)[0]
      .map(member => member.species)
      .sort()
  const seed = Array.from({ length: 32 }, (_, index) => index).find(index => draw(index).join() === 'filler,user')!
  expect(seed).toBeDefined()
  setter.sets[0].draft.reliable.push('rain')
  expect(draw(seed)).toEqual(['setter', 'user'])
  team.randomDraft.retain.push('filler')
  expect(draw(seed)).toEqual(['filler', 'user'])
  team.randomDraft.retain.pop()
  user.sets[0].draft.offers.push('sun')
  team.randomDraft.conditions.push({ mark: 'sun', reliable: ['user'], benefitsFrom: ['setter'], mutexGroup: 'weather' })
  expect(draw(seed)).toEqual(['filler', 'user'])
  user.sets[0].draft.offers.pop()
  setter.element = user.element
  expect(draw(seed)).toEqual(['filler', 'user'])
  setter.element = 'setter'
  rules.constraints = [
    { kind: 'ban', id: 'pair', scope: 'team', allOf: ['setter', 'user'].map(id => ({ kind: 'species', ids: [id] })) },
  ]
  expect(draw(seed)).toEqual(['filler', 'user'])
})

it('weights only matching variants of an already selected role and leaves other teams unchanged', () => {
  const user = draftEntry('user')
  const core = draftEntry('core')
  const relay = draftEntry('relay').sets[0]
  relay.role = 'core'
  relay.draft.offers.push('rain')
  core.sets.push(relay)
  const team = draftTeam([user, core], 2)
  team.randomDraft.supportAttemptChance = 0
  const draw = (seed: number) =>
    drawRandomBattleTeams({ schemaVersion: 2, team }, seed)[0].find(pet => pet.species === 'core')!.skills[0]
  const seeds = Array.from({ length: 100 }, (_, index) => index)
  const initial = seeds.map(draw)
  user.sets[0].draft.needs.push('rain')
  const weighted = seeds.map(draw)
  expect(weighted.filter(skill => skill === 'relay').length).toBeGreaterThan(
    initial.filter(skill => skill === 'relay').length,
  )
  expect(weighted).toContain('core')
  expect(initial.every((skill, index) => skill !== 'relay' || weighted[index] === 'relay')).toBe(true)
  relay.role = 'other'
  const differentRoles = seeds.map(draw)
  user.sets[0].draft.needs.pop()
  expect(seeds.map(draw)).toEqual(differentRoles)
})

it('keeps a required lead ahead of attackers and skips further lead-only draws', () => {
  const leads = ['first', 'second'].map(species => ({
    species,
    leadOnly: true,
    sets: [{ nature: 'Hardy', skills: ['test:status'] }],
  }))
  const attacker = { species: 'attacker', sets: [{ nature: 'Hardy', skills: ['test:hit'], physical: true }] }
  const rules = EnvironmentRulesSchema.parse({
    schemaVersion: 2,
    team: { maxSize: 2, randomPool: [...leads, attacker] },
  })
  const seen = new Set<string>()
  for (let seed = 0; seed < 12; seed++) {
    for (const [lead, reserve] of drawRandomBattleTeams(rules, seed)) {
      seen.add(lead.species)
      expect(reserve.species).toBe('attacker')
      expect(lead).not.toHaveProperty('leadOnly')
    }
  }
  expect(seen).toEqual(new Set(['first', 'second']))
  expect(() => drawRandomBattleTeams({ ...rules, team: { maxSize: 2, randomPool: leads } })).toThrow('不足')
})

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
  const configured = { ...rules, team: { ...rules.team, randomDraft: undefined, randomPool: pool } }
  for (const restriction of [{ element: 'Fire' }, { weaknesses: ['Water'] }, { group: 'form' }]) {
    expect(() =>
      drawRandomBattleTeams({
        ...rules,
        team: { ...configured.team, randomPool: pool.map(entry => ({ ...entry, ...restriction })) },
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
