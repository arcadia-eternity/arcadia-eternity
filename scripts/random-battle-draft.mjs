import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { drawRandomBattleTeams } from '@arcadia-eternity/battle/engine'
import { requireElementChart, teamConstraintIssues } from '@arcadia-eternity/const'
import { matchesShippedRecipe, prepareShippedEnvironment } from '@arcadia-eternity/pack-loader/node'
import { environmentProjectDocument } from '../packages/content-dev/src/debug-environments.ts'
import { prepareRulesForContent } from '../packages/content-dev/src/environment-rules.ts'

function buildKey(pet) {
  return JSON.stringify([
    pet.species,
    pet.skills,
    pet.nature,
    pet.evs,
    pet.ivs,
    pet.ability,
    pet.emblem,
    pet.inheritedSkill,
    pet.enhancement,
  ])
}

function auditPool(rules, data) {
  const chart = requireElementChart(data, rules.matchups)
  const { randomPool, randomDraft } = rules.team
  const elements = new Set(randomPool.map(entry => entry.element))
  const attacks = Object.keys(chart).filter(type => [...elements].some(element => chart[type][element] <= 1))
  const skills = new Map(
    data.skills
      .filter(skill => ['Physical', 'Special'].includes(skill.category))
      .map(skill => [skill.id, skill.element]),
  )
  const index = new Map()
  for (const entry of randomPool) {
    const weaknesses = attacks.filter(type => chart[type][entry.element] >= 2)
    for (const set of entry.sets) {
      const build = {
        ...set,
        species: entry.species,
        element: entry.element,
        group: entry.group ?? entry.species,
        leadOnly: entry.leadOnly,
        weaknesses,
        attacks: new Set(set.skills.map(id => skills.get(id)).filter(type => attacks.includes(type))),
        retain: randomDraft.retain.includes(set.preset),
        beneficiaries: randomDraft.conditions.flatMap(({ mark, benefitsFrom }) =>
          benefitsFrom.filter(selector => set.skills.includes(selector)).map(skill => [skill, mark]),
        ),
      }
      const key = buildKey(build)
      assert.ok(!index.has(key), set.preset)
      index.set(key, build)
    }
  }
  const restore = pets => {
    assert.equal(pets.length, rules.team.maxSize)
    assert.equal(teamConstraintIssues(rules.constraints, pets, 'team').length, 0)
    const team = pets.map((pet, position) => {
      const build = index.get(buildKey(pet))
      assert.ok(build, pet.species)
      assert.ok(!build.leadOnly || position === 0)
      assert.ok(!('draft' in pet || 'entry' in pet || 'preset' in pet || 'leadOnly' in pet))
      return build
    })
    assert.equal(new Set(team.map(member => member.group)).size, team.length)
    return team
  }
  return { chart, restore, builds: index.size }
}

function defense(team, chart, minDistinctElements) {
  const types = new Map()
  const shared = new Map()
  for (const member of team) {
    types.set(member.element, (types.get(member.element) ?? 0) + 1)
    for (const attack of member.weaknesses) shared.set(attack, (shared.get(attack) ?? 0) + 1)
  }
  const narrow = types.size < minDistinctElements
  let exposed = false
  let mirror = false
  let unanswered = false
  let gap = false
  for (const [attack, count] of shared) {
    if (count < 2) continue
    const resists = member => chart[attack][member.element] < 1
    if (team.some(member => member.element !== attack && resists(member))) continue
    const same = team.some(resists)
    exposed ||= count >= 3 && !same
    mirror ||= same
    const counters = member =>
      !member.weaknesses.includes(attack) && [...member.attacks].some(type => chart[type][attack] >= 2)
    if (team.some(counters)) continue
    gap = true
    unanswered ||= same
  }
  const valid = !narrow && !exposed && !gap && Math.max(...types.values()) <= 2 && Math.max(...shared.values()) <= 3
  return { narrow, exposed, mirror, unanswered, gap, valid }
}

function stats() {
  return {
    narrow: 0,
    exposed: 0,
    mirror: 0,
    unanswered: 0,
    gap: 0,
    valid: 0,
    species: new Map(),
    presets: new Set(),
    retained: {},
    pairs: {},
  }
}

function record(team, result, checks) {
  for (const [key, value] of Object.entries(checks)) result[key] += Number(value)
  for (const member of team) {
    result.species.set(member.species, (result.species.get(member.species) ?? 0) + 1)
    result.presets.add(member.preset)
    if (member.retain) result.retained[member.preset] = (result.retained[member.preset] ?? 0) + 1
    const { needs, self } = member.draft
    for (const id of needs) {
      const pair = (result.pairs[id] ??= { seen: 0, paired: 0, reliable: 0 })
      pair.seen++
      if (team.some(other => other !== member && other.draft.offers.includes(id))) pair.paired++
      if (team.some(other => other !== member && other.draft.reliable.includes(id))) pair.reliable++
    }
    for (const [skill, id] of member.beneficiaries) {
      const pair = (result.pairs[skill] ??= { seen: 0, paired: 0, self: 0 })
      if (self.includes(id)) pair.self++
      if (!needs.includes(id)) continue
      pair.seen++
      if (team.some(other => other !== member && other.draft.offers.includes(id))) pair.paired++
    }
  }
}

function summarize({ species, presets, ...counts }) {
  const frequencies = [...species.values()]
  return {
    ...counts,
    species: species.size,
    presets: presets.size,
    range: [Math.min(...frequencies), Math.max(...frequencies)],
    frequencies: Object.fromEntries(species),
  }
}

function simulate(rules, data, seeds) {
  const { chart, restore, builds } = auditPool(rules, data)
  const { randomDraft } = rules.team
  const baseline = { ...rules, team: { ...rules.team, randomDraft: undefined } }
  const defenseOnly = { ...rules, team: { ...rules.team, randomDraft: { ...randomDraft, conditions: [] } } }
  const results = { baseline: stats(), balanced: stats(), official: stats() }
  for (let seed = 0; seed < seeds; seed++) {
    const teams = {
      baseline: drawRandomBattleTeams(baseline, seed),
      balanced: drawRandomBattleTeams(defenseOnly, seed),
      official: drawRandomBattleTeams(rules, seed),
    }
    for (const seat of [0, 1]) {
      const balanced = restore(teams.balanced[seat])
      const official = restore(teams.official[seat])
      assert.ok(balanced.every(member => !member.retain || official.some(other => other.species === member.species)))
      for (const [name, team] of Object.entries({ baseline: restore(teams.baseline[seat]), balanced, official })) {
        const checks = defense(team, chart, randomDraft.minDistinctElements)
        if (name !== 'baseline') assert.ok(checks.valid, `${name} seed ${seed} seat ${seat}`)
        record(team, results[name], checks)
      }
    }
  }
  return {
    teams: seeds * 2,
    poolSize: rules.team.randomPool.length,
    builds,
    ...Object.fromEntries(Object.entries(results).map(([name, result]) => [name, summarize(result)])),
  }
}

const seeds = Number(process.argv[2] ?? 50000)
assert.ok(Number.isSafeInteger(seeds) && seeds > 0)
const environment = new URL('../packs/environment-random-battle/', import.meta.url)
const document = environmentProjectDocument(JSON.parse(await readFile(new URL('package.json', environment))))
assert.ok(await matchesShippedRecipe(document))
const prepared = await prepareShippedEnvironment(fileURLToPath(new URL('../base', environment)), document.packages)
try {
  const data = structuredClone(prepared.data)
  const { rules } = prepareRulesForContent(document.rules, data)
  console.log(JSON.stringify(simulate(rules, data, seeds), null, 2))
} finally {
  await prepared.dispose()
}
