import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from 'yaml'
import { PublishedPetPresetSchema } from '@arcadia-eternity/schema'
import { bestPreset } from './loadout'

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
