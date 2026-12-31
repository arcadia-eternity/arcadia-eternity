// @vitest-environment node
import { individualValueSpread } from '@arcadia-eternity/const'
import {
  checkpointFor,
  collect,
  createHatchery,
  createMember,
  depart,
  enterBattle,
  newProfile,
  selectExpedition,
  standardCampaign,
  readCheckpoint,
  type Run,
} from '@arcadia-eternity/expedition'
import { expect, it } from 'vitest'
import { content } from '../../../../../expedition/test/base'
import { advancesProgress, cloudCheckpoint, isFresh, mergeProgress, receivingProgress, sameProgress } from '../progress'

function fixture() {
  const owner = { platform: 'toy', account: 'alice' } as const
  const start = { family: 'dilan', name: '迪兰', nature: 'Hardy', skills: ['skill_paida', 'skill_shuipao'] }
  const rules = { budget: 10, level: 20, stories: ['joseph', 'satan'] }
  const profile = collect(content, newProfile('seed'), { ...start, ivs: individualValueSpread(24) }, 'starter')
  const first = depart(content, { attempts: 0, run: null, profile }, 'one', [start], rules)
  const paused = selectExpedition(checkpointFor(content, owner, 0, first), null)
  const second = depart(content, paused.campaign, 'two', [start], rules)
  return checkpointFor(content, owner, 1, second, paused.parked)
}
it('retains the one-time arena invitation across slots and cloud writes', () => {
  const before = fixture()
  const next = cloudCheckpoint(before)
  next.campaign.profile.sandArenaInvited = true
  expect(advancesProgress(before, next)).toBe(true)
  expect(advancesProgress(next, before)).toBe(false)
  expect(selectExpedition(cloudCheckpoint(next), 0).campaign.profile.sandArenaInvited).toBe(true)
})

it('keeps starter counters in the cloud without allowing silent removal or rollback', () => {
  const base = fixture()
  base.campaign.profile.ribbons = ['dilan']
  base.campaign.profile.clears = 4
  const counters = { standard: { count: 3 }, other: { count: 1 } }
  base.campaign.profile.collection.dilan.starterClears = counters
  const next = cloudCheckpoint(base)
  const entry = next.campaign.profile.collection.dilan
  expect(entry.starterClears).toEqual(counters)
  expect(sameProgress(base, next)).toBe(true)
  entry.starterClears!.standard.count++
  expect(advancesProgress(base, next)).toBe(true)
  expect(advancesProgress(next, base)).toBe(false)
  delete entry.starterClears
  expect(advancesProgress(base, next)).toBe(false)
  expect(mergeProgress(content, base, base, next)).toBeUndefined()
})

it('keeps independent battles atomic and rejects a competing edit or deletion', () => {
  const base = fixture(),
    a = structuredClone(base),
    b = structuredClone(base)
  function fight(run: Run, id: string) {
    const enemy = createMember(content, id, {
      name: '休休',
      species: 'pet_xiuxiu',
      level: 5,
      nature: 'Hardy',
      skills: ['skill_lizhua'],
      ivs: individualValueSpread(15),
    })
    return enterBattle({ ...base.campaign, run }, { kind: 'wild', id, enemies: [enemy], capture: { baseChance: 0.05 } })
      .run
  }
  a.campaign.run = fight(a.campaign.run!, 'field')
  b.parked![0].run = fight(b.parked![0].run, 'grove')
  a.campaign.profile.discoveries = [{ species: 'pet_dilan', source: 'a' }]
  b.campaign.profile.discoveries = [{ species: 'pet_xiuxiu', source: 'b' }]
  const result = mergeProgress(content, base, a, b)
  expect(result?.campaign.run).toEqual(a.campaign.run)
  expect(result?.parked).toEqual(b.parked)
  expect(result?.campaign.profile.discoveries).toHaveLength(2)
  b.campaign.run = fight(b.campaign.run!, 'forest')
  expect(mergeProgress(content, base, a, b)).toBeUndefined()
  b.campaign.run = null
  expect(mergeProgress(content, base, a, b)).toBeUndefined()
})
it('does not double spend shared inventory, combine different seeds or erase discoveries', () => {
  const base = fixture()
  base.campaign.profile.tickets.regular = 1
  base.campaign.profile.itemDiscoveries = ['original']
  const a = structuredClone(base),
    b = structuredClone(base)
  a.campaign.profile.tickets.regular = 0
  expect(mergeProgress(content, base, a, b)?.campaign.profile.tickets.regular).toBe(0)
  b.campaign.profile.tickets.regular = 0
  expect(mergeProgress(content, base, a, b)).toBeUndefined()
  b.campaign.profile.tickets.regular = 1
  b.campaign.profile.seed = 'different'
  expect(mergeProgress(content, base, a, b)).toBeUndefined()
  b.campaign.profile.seed = base.campaign.profile.seed
  b.campaign.profile.itemDiscoveries = []
  expect(mergeProgress(content, base, a, b)).toBeUndefined()
})
it('does not treat local-only expedition history as a competing branch', () => {
  const base = fixture()
  const team = base.campaign.run!.team
  base.campaign.run = null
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

  const result = mergeProgress(content, base, local, remote)
  expect(result?.campaign.profile.itemDiscoveries).toEqual(['remote-discovery'])
  expect(result?.campaign.profile.history).toEqual(local.campaign.profile.history)
})

it.each(['lamp', 'toy'] as const)(
  'merges two independently earned %s wins but never incubates the same egg twice',
  platform => {
    const base = fixture()
    base.owner.platform = platform
    const local = structuredClone(base)
    const remote = structuredClone(base)
    for (const side of [local, remote]) {
      side.campaign.profile.wins++
      const run = side === local ? side.campaign.run! : side.parked![0].run
      run.wins++
      run.coins += 50
    }
    const result = mergeProgress(content, base, local, remote)
    expect(result?.campaign.profile.wins).toBe(2)
    expect(result?.campaign.run).toEqual(local.campaign.run)
    expect(result?.parked).toEqual(remote.parked)
    expect(result?.sequence).toBe(local.sequence + 1)
    expect(base.campaign.profile.wins).toBe(0)
    local.campaign.profile.wins++
    expect(mergeProgress(content, base, local, remote)).toBeUndefined()
    local.campaign.profile.wins--
    for (const save of [base, local, remote]) {
      save.campaign.profile.serial = 1
      save.campaign.profile.eggs = [{ serial: 0, source: 'moves', tier: 'common', remaining: save === base ? 3 : 2 }]
    }
    expect(mergeProgress(content, base, local, remote)).toBeUndefined()
  },
)

it('rejects two different rewards from a discovery shared across expeditions', () => {
  const base = fixture()
  const local = structuredClone(base)
  const remote = structuredClone(base)
  for (const save of [local, remote]) {
    save.campaign.profile.discoveries = [{ species: 'pet_sadan', source: '七日破晓 · 忏悔魔芯照出了冥王失落的记忆。' }]
  }
  local.campaign.profile.tickets.plus++
  local.campaign.run!.seenEvents = ['satan-dawn']
  remote.parked![0].run.modifiers.rally = true
  expect(mergeProgress(content, base, local, remote)).toBeUndefined()
})

it('rejects a run replacement under an existing serial or a previously removed run', () => {
  const base = fixture()
  const local = structuredClone(base)
  const remote = structuredClone(base)
  remote.campaign.profile.itemDiscoveries = ['discovery']
  local.campaign.run!.seed = 'other-run'
  expect(mergeProgress(content, base, local, remote)).toBeUndefined()
  delete base.parked
  delete local.parked
  local.campaign.run!.seed = base.campaign.run!.seed
  expect(mergeProgress(content, base, local, remote)).toBeUndefined()
})

it('compares migrated games without depending on field order, defaults, selected slot or storage metadata', () => {
  const local = fixture()
  local.campaign.run!.modifiers = { relics: { a: 1, b: 2 }, rally: true }
  local.campaign.profile.itemDiscoveries = ['one', 'two']
  local.campaign.profile.discoveries = [
    { species: 'pet_dilan', source: 'z' },
    { species: 'pet_dilan', source: 'a' },
  ]
  const raw = structuredClone(local)
  const { modifiers: _modifiers, ...position } = raw.campaign.run!
  const legacy = {
    ...raw,
    revision: '7.15.4',
    campaign: { ...raw.campaign, run: { ...position, relics: { b: 2, a: 1 }, nextRage: 30 } },
  }
  const loaded = readCheckpoint(content, raw.owner, legacy)
  expect(loaded.losses).toEqual([])
  const other = { ...loaded.save, ...selectExpedition(loaded.save, 0), sequence: 42, revision: 'different' }
  other.campaign.profile.itemDiscoveries!.reverse()
  other.campaign.profile.discoveries!.reverse()
  other.campaign.profile.playMs = 0
  other.campaign.profile.yiteBrawlWins = 0
  other.campaign.profile.unlockedFusions = []
  other.campaign.profile.retired = 9
  other.campaign.run!.statistics = { updated: 50, elapsed: 0 }
  expect(sameProgress(local, other)).toBe(true)
  other.campaign.run!.team[0].skills.reverse()
  expect(sameProgress(local, other)).toBe(false)
})

it('restores the selected local run when receiving newer content and parks a deleted active run', () => {
  const remote = fixture()
  const local = { ...remote, ...selectExpedition(remote, 0) }
  const revised = structuredClone(remote)
  revised.parked![0].run.coins++
  const received = receivingProgress(local, revised)
  expect(received.campaign.run).toEqual(revised.parked![0].run)
  expect(received.parked![0].run).toEqual(remote.campaign.run)
  delete revised.parked
  expect(receivingProgress(local, revised).campaign.run).toBeNull()
  expect(receivingProgress({ ...local, ...selectExpedition(local, null) }, remote).campaign.run).toBeNull()
  const empty = checkpointFor(content, local.owner, 0, standardCampaign(content, 'new'))
  expect(receivingProgress(empty, remote).campaign.run).toEqual(remote.campaign.run)
})

it('does not overwrite a populated sequence-zero profile on first sync', () => {
  const owner = fixture().owner
  const standard = checkpointFor(content, owner, 0, standardCampaign(content, 'new'))
  const empty = checkpointFor(content, owner, 0, { attempts: 0, profile: newProfile('new'), run: null })
  expect(isFresh(content, standard)).toBe(true)
  expect(isFresh(content, empty)).toBe(true)
  standard.campaign.profile.collection.dilan.candy++
  empty.campaign.profile.tickets.regular++
  expect(isFresh(content, standard)).toBe(false)
  expect(isFresh(content, empty)).toBe(false)
})

it('applies a one-sided deletion to a different run and keeps local-only history out of equality', () => {
  const base = fixture()
  const local = structuredClone(base)
  const remote = structuredClone(base)
  local.campaign.profile.history.push({
    serial: 0,
    seed: 'past',
    story: 'joseph',
    path: [],
    wins: 0,
    cleared: false,
    team: local.campaign.run!.team,
    starters: ['dilan'],
    relics: {},
  })
  expect(sameProgress(local, remote)).toBe(true)
  local.campaign.run!.coins++
  delete remote.parked
  remote.campaign.profile.abandoned = 1
  const result = mergeProgress(content, base, local, remote)
  expect(result?.campaign.run).toEqual(local.campaign.run)
  expect(result?.parked).toBeUndefined()
  expect(result?.campaign.profile.history).toEqual(local.campaign.profile.history)
  expect(result?.campaign.profile.abandoned).toBe(1)
})

it('never combines an older reward ledger or rewound expedition with another device’s independent changes', () => {
  const base = fixture()
  base.campaign.profile.serial = 4
  base.campaign.profile.defeated = ['trainer-egg/dilan']
  base.campaign.profile.collection.dilan.hidden.push('skill_shuihuajianshe')
  base.campaign.profile.wins = base.parked![0].run.wins = 1
  const local = structuredClone(base)
  const remote = structuredClone(base)
  local.campaign.run!.coins++
  remote.campaign.profile.serial--
  expect(mergeProgress(content, base, local, remote)).toBeUndefined()
  remote.campaign.profile.serial++
  remote.campaign.profile.defeated = []
  expect(mergeProgress(content, base, local, remote)).toBeUndefined()
  remote.campaign.profile.defeated = base.campaign.profile.defeated
  remote.campaign.profile.collection.dilan.hidden = []
  expect(mergeProgress(content, base, local, remote)).toBeUndefined()
  remote.campaign.profile.collection.dilan.hidden = base.campaign.profile.collection.dilan.hidden
  remote.parked![0].run.wins--
  expect(mergeProgress(content, base, local, remote)).toBeUndefined()
})

it('keeps concurrent changes to elapsed time without choosing combat progress by wall-clock time', () => {
  const base = fixture()
  base.campaign.run!.statistics = { elapsed: 100, updated: 200 }
  const local = structuredClone(base)
  const remote = structuredClone(base)
  local.campaign.run!.statistics = { elapsed: 150, updated: 500 }
  remote.campaign.run!.statistics = { elapsed: 130, updated: 250 }
  remote.campaign.run!.coins++
  const result = mergeProgress(content, base, local, remote)
  expect(result?.campaign.run?.coins).toBe(remote.campaign.run!.coins)
  expect(result?.campaign.run?.statistics?.elapsed).toBe(150)
  expect(remote.campaign.run!.statistics.elapsed).toBe(130)
  expect(sameProgress(result!, mergeProgress(content, base, remote, local)!)).toBe(true)
})

it('allows real progression, including consumed flags, captured allies, replaced teams, and completed trials', () => {
  const base = fixture()
  const profile = base.campaign.profile
  profile.originalTrialProgress = { pet_dilan: { 'skill_yanmo|1': 2 } }
  profile.tickets.regular = 1
  profile.collection.dilan.candy = 2
  profile.misses.rare = 9
  const run = base.campaign.run!
  run.storyFlags = ['uniform']
  run.statistics = { updated: 500, elapsed: 20, captures: 1 }
  run.trialProgress = { [run.team[0].id]: { skill_yanmo: 2 } }
  const next = structuredClone(base)
  const updated = next.campaign.profile
  updated.tickets.regular--
  updated.misses.rare = 0
  updated.collection.dilan.candy = 0
  updated.collection.dilan.hidden.push('skill_yanmo')
  updated.collection.dilan.captured++
  delete updated.originalTrialProgress
  const after = next.campaign.run!
  after.statistics = { updated: 10, elapsed: 30, captures: 2 }
  after.team = structuredClone(next.parked![0].run.team)
  after.storyFlags = []
  delete after.trialProgress
  after.coins--
  expect(advancesProgress(base, base)).toBe(true)
  expect(advancesProgress(base, next)).toBe(true)
  const paused = { ...next, ...selectExpedition(next, null), sequence: 0 }
  expect(advancesProgress(next, paused)).toBe(true)
  expect(advancesProgress(paused, next)).toBe(true)
  expect(advancesProgress(next, base)).toBe(false)
})

it('rejects restoring deleted runs, reused serials, and rewinding a completed run even if played on with more wins', () => {
  const base = fixture()
  const older = structuredClone(base)
  base.parked![0].run.phase = { kind: 'failed' }
  expect(advancesProgress(older, base)).toBe(true)
  older.parked![0].run.wins++
  expect(advancesProgress(base, older)).toBe(false)
  const deleted = structuredClone(base)
  delete deleted.parked
  expect(advancesProgress(base, deleted)).toBe(true)
  expect(advancesProgress(deleted, base)).toBe(false)
  const reused = structuredClone(base)
  reused.campaign.run!.seed = 'unrelated'
  expect(advancesProgress(base, reused)).toBe(false)
  const local = structuredClone(base)
  local.campaign.run!.coins++
  expect(mergeProgress(content, base, local, older)).toBeUndefined()
})

it('guards against undoing one-time rewards and cumulative counters even if the local sequence is larger', () => {
  const base = fixture()
  Object.assign(base.campaign.profile, {
    itemDiscoveries: ['aim.burn'],
    abandoned: 1,
    playMs: 200,
    unlockedFusions: ['kaiyi'],
    defeated: ['trainer-egg/dilan'],
    ribbons: ['dilan'],
  })
  const run = base.campaign.run!
  run.spentInvites = ['revival-gift']
  run.seenEvents = ['satan-dawn']
  run.statistics = { elapsed: 50, captures: 1, purchases: 2 }
  for (const key of ['itemDiscoveries', 'abandoned', 'playMs', 'unlockedFusions', 'defeated', 'ribbons'] as const) {
    const next = structuredClone(base)
    next.sequence++
    Object.assign(next.campaign.profile, { [key]: typeof base.campaign.profile[key] === 'number' ? 0 : [] })
    expect(advancesProgress(base, next), key).toBe(false)
  }
  for (const key of ['elapsed', 'captures', 'purchases'] as const) {
    const next = structuredClone(base)
    next.campaign.run!.statistics![key] = 0
    expect(advancesProgress(base, next), key).toBe(false)
  }
  for (const key of ['spentInvites', 'seenEvents'] as const) {
    const next = structuredClone(base)
    delete next.campaign.run![key]
    expect(advancesProgress(base, next), key).toBe(false)
  }
})

it('allows incubation and hatching but refuses to restore a hatched egg or extend its incubation', () => {
  const base = fixture()
  const profile = base.campaign.profile
  profile.serial = 2
  profile.eggs = [{ serial: 1, source: 'moves', tier: 'common', remaining: 2 }]
  const hatchery = createHatchery(content)
  const incubated = structuredClone(base)
  incubated.campaign.profile = hatchery.victory(profile).profile
  expect(advancesProgress(base, incubated)).toBe(true)
  expect(advancesProgress(incubated, base)).toBe(false)
  const hatched = structuredClone(incubated)
  hatched.campaign.profile = hatchery.victory(incubated.campaign.profile).profile
  expect(hatched.campaign.profile.eggs).toHaveLength(0)
  expect(advancesProgress(incubated, hatched)).toBe(true)
  const duplicate = structuredClone(hatched)
  duplicate.campaign.profile.eggs = profile.eggs
  expect(advancesProgress(hatched, duplicate)).toBe(false)
  duplicate.campaign.profile.serial++
  duplicate.campaign.profile.eggs = [0, 1].map(() => ({ ...profile.eggs[0], serial: 2 }))
  expect(advancesProgress(hatched, duplicate)).toBe(false)
})

it('keeps resolved rewards consumed while allowing a separate merchant at the same stop', () => {
  const base = fixture()
  const run = base.campaign.run!
  run.wins = 1
  run.phase = {
    kind: 'reward',
    round: 0,
    sequence: 2,
    offers: { free: [], resolvedFree: [{ key: 'battery', claimed: true }], shelf: ['item'], sold: ['item'], bound: {} },
  }
  const earlier = structuredClone(base)
  earlier.campaign.run!.phase = { kind: 'reward', round: 0, sequence: 0 }
  expect(advancesProgress(base, earlier)).toBe(false)
  const road = structuredClone(base)
  road.campaign.run!.phase = { kind: 'road' }
  expect(advancesProgress(base, road)).toBe(true)
  expect(advancesProgress(road, earlier)).toBe(false)
  const merchant = structuredClone(road)
  merchant.campaign.run!.merchantVisitedAt = run.wins
  merchant.campaign.run!.phase = { kind: 'reward', round: 0, sequence: 0, merchant: true, counter: 'gem' }
  expect(advancesProgress(base, merchant)).toBe(true)
  expect(advancesProgress(merchant, road)).toBe(false)
})

it('keeps egg focus and cumulative friendship across cloud updates', () => {
  const base = fixture()
  const profile = base.campaign.profile
  profile.serial = 1
  profile.eggs = [{ serial: 0, source: 'candy', target: 'dilan', focus: 'spa', tier: 'rare', remaining: 2 }]
  profile.collection.dilan.friendship = 14
  const next = structuredClone(base)
  next.campaign.profile = createHatchery(content).victory(next.campaign.profile).profile
  next.campaign.profile.collection.dilan.friendship = 15
  next.campaign.profile.collection.dilan.candy++
  expect(advancesProgress(base, next)).toBe(true)
  const edited = structuredClone(next)
  edited.campaign.profile.eggs[0].focus = 'atk'
  expect(advancesProgress(base, edited)).toBe(false)
  next.campaign.profile.collection.dilan.friendship = 0
  expect(advancesProgress(base, next)).toBe(false)
})
