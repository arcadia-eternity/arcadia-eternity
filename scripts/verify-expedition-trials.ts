import assert from 'node:assert/strict'
import { type ExpeditionContent, type Encounter } from '../packages/expedition/src'
import { installedTrials, hiddenTiers } from '../packages/expedition/src/standard/trials.ts'

// Audit the shipped learnsets, not a hand-maintained list of branch moves.
// The battle schedules supply real opponents for all four king trials.
export function verifyTrialRoutes(content: ExpeditionContent, opponents: ReadonlyMap<string, Encounter>) {
  const { index } = content
  const trials = installedTrials(index)
  let total = 0
  const registered = new Set<string>()
  for (const family of content.families) {
    const skills = index.species
      .filter(s => content.forSpecies(s.id) === family)
      .flatMap(s => s.learnable_skills.filter(m => m.hidden).map(m => m.skill_id))
    const sorted = [...new Set(skills)].sort()
    total += sorted.length
    const actual = { common: family.common, rare: family.rare, trial: family.trial }
    assert.deepEqual(
      [...family.common, ...family.rare, ...family.trial].sort(),
      sorted,
      'Missing hidden source: ' + family.id,
    )
    assert.deepEqual(hiddenTiers(index, skills.reverse()), actual, 'Order-sensitive hidden tier: ' + family.id)
    for (const id of family.trial) assert(content.trial(id)?.exclusive, 'Non-exclusive special move: ' + id)
    for (const id of [...family.common, ...family.rare]) assert(!content.trial(id)?.exclusive, 'Trial bypass: ' + id)
    for (const skill of sorted) if (trials.has(skill)) registered.add(skill)
  }
  assert.deepEqual(registered, new Set(trials.keys()), 'Unlearnable expedition trial')
  const king = index.getSpecies('joseph-community:pet_yuese')
  assert(king.emblem.includes('joseph-community:mark_emblem_wangzhe'))
  const royal = content.forSpecies(king.id)!
  assert.equal(royal.trial.length, 4)
  for (const element of ['Psychic', 'Shadow', 'Wind', 'Light']) {
    assert(opponents.has(element), 'No reachable opponent for royal trial: ' + element)
  }
  console.log(
    'Hidden sources',
    total,
    'family moves,',
    [...trials.values()].filter(rule => rule.hint).length,
    'Expedition trials including four royal targets,',
    [...trials.values()].reduce((total, rule) => total + (rule.original?.size ?? 0), 0),
    'original species/move routes',
  )
}
