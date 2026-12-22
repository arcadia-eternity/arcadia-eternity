import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from 'yaml'
import { PublishedPetPresetSchema } from '@arcadia-eternity/schema'
import { launch, roadWindow } from '../../packages/expedition/src'
import { initialFamilies, standardCampaign, starterOptions } from '../../packages/expedition/src/standard/departure'
import { withExpeditionSolver } from './expedition'
import { bestPreset, equipFromPreset, presetBaseline } from './loadout'

const rows = (
  parse(readFileSync(new URL('../../packs/base/data/presets/recommended.yaml', import.meta.url), 'utf8')) as unknown[]
).map(raw => PublishedPetPresetSchema.parse(raw))
test('uses the published physical set for Xiuluosi without injecting inherited moves', () => {
  const pool = ['skill_qili', 'skill_yanggong', 'skill_fenlitupo', 'skill_lieyanjuexiji', 'skill_liehuofentianshao']
  const choice = bestPreset(
    rows.filter(p => p.species === 'pet_xiuluosi'),
    [],
    new Set(pool),
  )
  assert.deepEqual(new Set(choice?.fields.skills), new Set(pool))
})
test('compares coherent builds and keeps equipped moves on ties', () => {
  const first = { ...rows[0], fields: { skills: ['a', 'b', 'locked'] } }
  const second = { ...rows[0], fields: { skills: ['b', 'c'] } }
  assert.equal(bestPreset([first, second], ['c'], new Set(['a', 'b', 'c'])), second)
  assert.equal(bestPreset([first, second], ['c'], new Set(['a', 'b', 'c', 'locked'])), first)
  assert.equal(bestPreset([first, second], [], new Set()), undefined)
})

test('equips a recommended starter move through the road window', async () => {
  await withExpeditionSolver({}, async ({ content }) => {
    const seed = 'preset-road'
    const campaign = standardCampaign(content, seed)
    const state = launch(
      content,
      campaign,
      seed,
      initialFamilies.map(k => starterOptions(content, campaign.profile, k).choice),
    )
    const member = state.run.team[0]
    const move = member.skills.pop()!
    const preset = { ...rows[0], species: member.species, fields: { skills: [move] } }
    const road = roadWindow(content, state)
    const choice = presetBaseline([preset])(content, state, member, road)
    assert.deepEqual(choice?.fields.skills, [move])
    equipFromPreset(content, road, member, choice, () => ({ strength: 0, rage: 0 }))
    assert.ok(road.actions.checkpoint.state.run.team[0].skills.includes(move))
  })
})
