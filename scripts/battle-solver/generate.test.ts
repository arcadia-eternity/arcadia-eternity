import assert from 'node:assert/strict'
import { test } from 'node:test'
import { journeyBattleInput } from '../../packages/expedition/src'
import { readJourney, withExpeditionSolver } from './expedition'
import { teamGenerator } from './generate'

test('generates reproducible, restorable final battles for both endings', async () => {
  await withExpeditionSolver({}, async lab => {
    const generate = teamGenerator(lab.content, lab.presets)
    for (const story of ['satan', 'joseph']) {
      const raw = generate('baseline-0', story)
      assert.deepEqual(generate('baseline-0', story), raw)
      const c = readJourney(lab.content, JSON.parse(JSON.stringify(raw)))
      const { run } = c
      assert.equal(run.story, story)
      assert.equal(run.team.length, 6)
      assert.equal(run.modifiers.relics['gold-capsule'], 2)
      assert.equal(run.modifiers.relics.hourglass, 1)
      assert.notEqual(run.lead, run.previousLead)
      assert.equal(run.phase.kind, 'battle')
      assert.equal(run.phase.encounter.kind, 'final')
      assert.ok(run.team.every(m => m.level === 100 && m.hp === 1))
      const input = journeyBattleInput(lab.content, c)
      const player = Object.values(input.options?.opening?.players ?? {}).find(p => p.activePet === run.lead)
      assert.equal(player?.rage, 70 + 15 * (run.modifiers.relics.battery ?? 0))
    }
  })
})
