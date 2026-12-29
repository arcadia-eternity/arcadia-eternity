import { individualValueSpread } from '@arcadia-eternity/const'
import { expect, it } from 'vitest'
import {
  archiveJourney,
  checkpointFor,
  collect,
  depart,
  journey,
  marketWindow,
  newProfile,
  prepareExpedition,
  readCheckpoint,
  restore,
} from '../src'
import { auditCampaign, config, data, groups, index } from './base'

const skill = 'skill_shuixingzhen'
const water = { id: 'shuiyite', starter: 'pet_shuiyite', cost: 3, discounts: [], common: [], rare: [], trial: [] }
const pack = { groups, config: { ...config, families: [...config.families, water] } }
function build(revision: string, stats: { power: number; accuracy?: number; rage?: number; priority?: number }) {
  const skills = data.skills.map((s: { id: string }) => (s.id === skill ? { ...s, ...stats } : s))
  return prepareExpedition(pack, { ...data, skills }, revision, index.effectIds)
}
const old = build('old', { power: 60 })
const current = build('current', { power: 80 })
const priorityMove = build('priority', { power: 80, accuracy: 100, rage: 5, priority: 1 })
const owner = { platform: 'lamp', account: 'gems' } as const

function party() {
  const pet = { name: '水伊特', family: water.id, skills: [skill], nature: 'Hardy', ivs: individualValueSpread(15) }
  const profile = collect(old, newProfile('gems'), pet, 'starter')
  return depart(old, { profile, attempts: 0, run: null }, 'water', [pet], {
    stories: ['joseph'],
    budget: 10,
    level: 45,
  })
}

it('keeps socketed reflux on 水星阵 across a power increase in active, parked and archived teams', () => {
  const c = party()
  const gem = old.rewards.item('aim.reflux')
  const target = c.run.team[0].id + '/' + skill
  expect(gem.targets(c.run)).toContain(target)
  expect(current.rewards.item('aim.reflux').targets(c.run)).not.toContain(target)
  const { run } = gem.apply(c, target, old.rewards.benefits(c.run))
  expect(run.team[0].gems.reflux).toEqual([skill])
  const archived = archiveJourney({ ...c, run: { ...run, phase: { kind: 'failed' } } })
  const previous = checkpointFor(old, owner, 1, { ...archived, attempts: 3, run: { ...run, serial: 2 } }, [
    { run: { ...run, serial: 1 } },
  ])
  const { save, losses } = readCheckpoint(current, owner, JSON.parse(JSON.stringify(previous)))
  expect(losses).toEqual([])
  expect(save).toEqual({ ...previous, revision: current.revision })
  expect(current.rewards.item(gem.id).gem!.preview(save.campaign.run!.team[0], skill).power).toBe(80)
  expect(() => restore(current, owner, save, 'audit')).toThrow('Incompatible skill gem: reflux')
  const next = checkpointFor(current, owner, 2, save.campaign, save.parked)
  expect(readCheckpoint(current, owner, next)).toEqual({ save: { ...save, sequence: 2 }, losses: [] })
})

it.each(['calibrate', 'efficient', 'heavy', 'haste', 'overload', 'breakthrough'])(
  'keeps an existing %s binding when accuracy, rage or priority changes',
  key => {
    const c = party()
    const [before, after] = key === 'breakthrough' ? [priorityMove, current] : [current, priorityMove]
    const target = c.run.team[0].id + '/' + skill
    const gem = before.rewards.item('aim.' + key)
    const next = after.rewards.item(gem.id)
    const bound = gem.apply(c, target, before.rewards.benefits(c.run))
    expect(next.targets(c.run)).not.toContain(target)
    const { save, losses } = readCheckpoint(after, owner, checkpointFor(before, owner, 1, bound))
    expect(losses).toEqual([])
    expect(save.campaign.run!.team[0].gems[key]).toEqual([skill])
    expect(() => next.gem!.preview(save.campaign.run!.team[0], skill)).not.toThrow()
    expect(() => restore(after, owner, save, 'audit')).toThrow('Incompatible skill gem: ' + key)
  },
)

it('keeps a pending reward screen playable without allowing a new ineligible socket', () => {
  const c = party()
  const key = 'aim.reflux'
  const target = c.run.team[0].id + '/' + skill
  c.run.wins = 1
  c.run.phase = {
    kind: 'reward',
    round: 0,
    sequence: 0,
    offers: { free: [key], shelf: [], sold: [], bound: {}, choices: { [key]: [target] } },
  }
  const initial = marketWindow(old, c)
  expect(initial.actions.canExecute(initial.take(key, target))).toBe(true)
  const { save, losses } = readCheckpoint(current, owner, checkpointFor(old, owner, 1, c))
  expect(losses).toEqual([])
  expect(() => restore(current, owner, save, 'audit')).toThrow('Invalid reward targets')
  const market = marketWindow(current, journey(save.campaign))
  expect(market.actions.canExecute(market.take(key, target))).toBe(false)
  expect(market.actions.canExecute(market.pass())).toBe(true)
  expect(() => current.rewards.item(key).apply(c, target, current.rewards.benefits(c.run))).toThrow(
    'Ineligible skill gem',
  )
})

it('does not reapply current relic limits to a finished expedition', () => {
  const c = party()
  const relic = current.rewards.relics.find(r => r.limit === 1)!
  const finished = archiveJourney({
    ...c,
    run: { ...c.run, modifiers: { relics: { [relic.id]: 2 } }, phase: { kind: 'failed' } },
  })
  const history = checkpointFor(current, owner, 2, { ...finished, run: null })
  expect(readCheckpoint(current, owner, history).save.campaign.profile.history).toEqual(finished.profile.history)
  expect(() => restore(current, owner, history, 'audit')).toThrow('Invalid relic stack')
  expect(() => auditCampaign(current, finished)).toThrow('Invalid relic stack')
})
