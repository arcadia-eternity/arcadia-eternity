import { individualValueSpread } from '@arcadia-eternity/const'
import { expect, it } from 'vitest'
import {
  checkpointFor,
  collect,
  createHatchery,
  depart,
  newProfile,
  readCheckpoint,
  registerExpedition,
  type Journey,
} from '../src'
import { config, content, groups, index } from './base'

// Retire an ordinary family, independently of the standard pack's story and species IDs.
const game = registerExpedition(index, groups, {
  ...config,
  families: config.families.map(f => (f.id === 'xiuxiu' ? { ...f, archived: true } : f)),
})
const owner = { platform: 'toy', account: 'legacy' } as const
function start() {
  const starter = { family: 'xiuxiu', name: '休咻', nature: 'Hardy', skills: ['skill_lizhua'] }
  const profile = collect(content, newProfile('legacy'), { ...starter, ivs: individualValueSpread(24) }, 'starter')
  const c = depart(content, { profile, attempts: 0, run: null }, 'legacy', [starter], {
    budget: 10,
    level: 20,
    stories: ['other'],
  })
  c.run.seenEvents = ['keep', 'retired']
  c.run.spentInvites = ['keep', 'retired']
  c.run.contract = {
    id: 'retired',
    since: 0,
    choice: 'fight',
    digest: 'old',
    stages: [{ at: 0, roster: ['pet_xiuxiu'], recruit: 'pet_xiuxiu', title: 'test', detail: 'test', location: 'test' }],
  }
  return c
}

function resume(c: Journey) {
  const old = checkpointFor(content, owner, 1, c)
  const { save, losses } = readCheckpoint(game, owner, old)
  expect(losses).toEqual([])
  expect(readCheckpoint(game, owner, save).save).toEqual(save)
  return save.campaign.run!
}

it('reopens an unplayed invitation without touching the saved team or other flags', () => {
  const c = start()
  c.run.phase = { kind: 'battle', encounter: { kind: 'leader', id: 'test', enemies: c.run.team } }
  const run = resume(c)
  expect(run.phase.kind).toBe('road')
  expect(run.contract).toBeUndefined()
  expect(run.seenEvents).toEqual(['keep'])
  expect(run.spentInvites).toEqual(['keep'])
  expect(run.team).toEqual(c.run.team)
})

it('cancels a retired reservation without replaying an already completed stage', () => {
  const c = start()
  c.run.wins = 1
  const [stage] = c.run.contract!.stages
  c.run.contract!.stages = [
    { ...stage, roster: ['pet_dilan'], recruit: 'pet_dilan' },
    { ...stage, at: 2 },
  ]
  const run = resume(c)
  expect(run.contract).toBeUndefined()
  expect(run.spentInvites).toEqual(c.run.spentInvites)
  expect(run.wins).toBe(1)
})

it('keeps a victory without offering an unrelated capture or another invitation', () => {
  const c = start()
  c.run.wins = 1
  c.run.phase = { kind: 'capture', attempt: 1, baseChance: 0.2, target: c.run.team[0] }
  const run = resume(c)
  expect(run.phase.kind).toBe('reward')
  expect(run.contract).toBeUndefined()
  expect(run.spentInvites).toEqual(c.run.spentInvites)
  expect(run.wins).toBe(1)
})

it('hatches a retired rare egg from the eligible rare pool', () => {
  const c = start()
  c.profile.eggs = [{ source: 'candy', serial: 0, tier: 'rare', remaining: 1, target: 'xiuxiu' }]
  const result = createHatchery(game).victory(c.profile)
  expect(result.hatched.map(p => p.family)).toEqual(['dilan'])
  expect(result.profile.collection.xiuxiu).toEqual(c.profile.collection.xiuxiu)
})
