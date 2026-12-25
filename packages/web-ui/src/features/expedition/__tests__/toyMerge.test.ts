// @vitest-environment node
import { individualValueSpread } from '@arcadia-eternity/const'
import {
  checkpointFor,
  collect,
  createMember,
  depart,
  enterBattle,
  newProfile,
  selectExpedition,
} from '@arcadia-eternity/expedition'
import { expect, it } from 'vitest'
import { content } from '../../../../../expedition/test/base'
import { mergeToy } from '../toyMerge'

function fixture() {
  const owner = { platform: 'toy', account: 'alice' } as const
  const start = { family: 'dilan', name: '迪兰', nature: 'Hardy', skills: ['skill_paida', 'skill_shuipao'] }
  const rules = { budget: 10, level: 20, stories: ['joseph', 'satan'] }
  const profile = collect(content, newProfile('seed'), { ...start, ivs: individualValueSpread(24) }, 'starter')
  const enemy = createMember(content, 'wild', {
    name: '休休',
    species: 'pet_xiuxiu',
    level: 5,
    nature: 'Hardy',
    skills: ['skill_lizhua'],
    ivs: individualValueSpread(15),
  })
  const fight = (c: ReturnType<typeof depart>) =>
    enterBattle(c, { kind: 'wild', id: 'field', enemies: [enemy], capture: { baseChance: 0.05 } })
  const first = fight(depart(content, { attempts: 0, run: null, profile }, 'one', [start], rules))
  const battle = { format: 'runtime', version: 1, payload: 'one' }
  const paused = selectExpedition(checkpointFor(content, owner, 0, first, battle), null)
  const second = fight(depart(content, paused.campaign, 'two', [start], rules))
  return checkpointFor(content, owner, 1, second, { ...battle, payload: 'two' }, paused.parked)
}
it('keeps independent battles atomic and rejects a competing edit or deletion', () => {
  const base = fixture(),
    a = structuredClone(base),
    b = structuredClone(base)
  a.battle!.payload = 'next two'
  b.parked![0].battle!.payload = 'next one'
  a.campaign.profile.discoveries = [{ species: 'pet_dilan', source: 'a' }]
  b.campaign.profile.discoveries = [{ species: 'pet_xiuxiu', source: 'b' }]
  const result = mergeToy(content, base, a, b)
  expect(result?.battle).toEqual(a.battle)
  expect(result?.parked).toEqual(b.parked)
  expect(result?.campaign.profile.discoveries).toHaveLength(2)
  b.battle!.payload = 'competing'
  expect(mergeToy(content, base, a, b)).toBeUndefined()
  delete b.battle
  b.campaign.run = null
  expect(mergeToy(content, base, a, b)).toBeUndefined()
})
it('does not double spend shared inventory, combine different seeds or erase discoveries', () => {
  const base = fixture()
  base.campaign.profile.tickets.regular = 1
  base.campaign.profile.itemDiscoveries = ['original']
  const a = structuredClone(base),
    b = structuredClone(base)
  a.campaign.profile.tickets.regular = 0
  expect(mergeToy(content, base, a, b)?.campaign.profile.tickets.regular).toBe(0)
  b.campaign.profile.tickets.regular = 0
  expect(mergeToy(content, base, a, b)).toBeUndefined()
  b.campaign.profile.tickets.regular = 1
  b.campaign.profile.seed = 'different'
  expect(mergeToy(content, base, a, b)).toBeUndefined()
  b.campaign.profile.seed = base.campaign.profile.seed
  b.campaign.profile.itemDiscoveries = []
  expect(mergeToy(content, base, a, b)).toBeUndefined()
})
it('does not treat local-only expedition history as a competing Toy branch', () => {
  const base = fixture()
  const team = base.campaign.run!.team
  base.campaign.run = null
  delete base.battle
  delete base.parked
  base.campaign.profile.history = []
  const local = structuredClone(base)
  const remote = structuredClone(base)
  local.campaign.profile.history = [
    {
      serial: 0,
      seed: 'local-history',
      story: 'joseph',
      path: [],
      wins: 0,
      cleared: false,
      team,
      starters: ['dilan'],
      relics: {},
    },
  ]
  remote.campaign.profile.itemDiscoveries = ['remote-discovery']

  const result = mergeToy(content, base, local, remote)
  expect(result?.campaign.profile.itemDiscoveries).toEqual(['remote-discovery'])
  expect(result?.campaign.profile.history).toEqual(local.campaign.profile.history)
})
