import { it, expect } from 'vitest'
import { individualValueSpread } from '@arcadia-eternity/const'
import {
  effectiveIvs,
  captureWindow,
  collect,
  createHatchery,
  identity,
  learnable,
  marketWindow,
  readCheckpoint,
  recordCapture,
  depart,
  newProfile,
  registerExpedition,
  registerRewards,
  standardEconomy,
  checkpointFor,
  restore,
  newlyLearnedMoves,
  familyLearning,
  journey,
  skillTrials,
  type Journey,
} from '../src'
import { victoryReport } from '../src/run/report'
import { chipRewards, naturalGrowth } from '../src/standard/chips'
import { winYiteBrawl } from '../src/standard/yiteBrawlTrial'
import { hiddenTiers, installedTrials } from '../src/standard/trials'
import { getRecallChoices, memoryRewards, transferChoices } from '../src/standard/memory'
import { resolveRoster } from '../src/standard/resolveRoster'
import { standardRoster } from '../src/standard/roster'
import { ordinaryMoves } from '../src/world/roster'
import { groups, index, config, relations } from './base'

const branches = index.species.filter(s => s.num && s.num >= 92 && s.num <= 108).map(s => s.id)
const evolution = (relations as { from: string; to: string; kind: string; level: number }[]).filter(
  e => e.kind === 'evolution',
)
const levels = new Map(evolution.map(e => [e.to, e]))
const chips = chipRewards(index, id => id, levels)
const hidden = hiddenTiers(
  index,
  branches.flatMap(id =>
    index
      .getSpecies(id)
      .learnable_skills.filter(s => s.hidden)
      .map(s => s.skill_id),
  ),
)
const selected = resolveRoster({ yite: standardRoster.yite }, index, { groups, relations }, {})
const added = ['nigu', 'lanbo', 'lafa', 'yingfei', 'yite']
const rewards = registerRewards({
  ...standardEconomy,
  weights: { ...standardEconomy.weights, chip: 1, memory: 10 },
  items: [...chips, ...memoryRewards(index)],
})
function register(branchGroups: unknown[]) {
  return registerExpedition(
    index,
    [...groups.filter((g: { id: string }) => g.id !== 'yite' && !branches.includes('pet_' + g.id)), ...branchGroups],
    {
      ...config,
      families: [
        ...config.families,
        ...added.map(id => ({
          ...config.families[1],
          id,
          starter: 'pet_' + id,
          ...(id === 'yite' && { ...hidden, egg: config.families[3].egg }),
        })),
      ],
    },
    rewards,
    undefined,
    undefined,
    [],
    [],
    installedTrials(index),
  )
}
const content = register(selected.groups)
const scope = { platform: 'lamp', account: 'evolution' } as const
function make(family: string, level: number) {
  const species = 'pet_' + family
  const start = {
    family,
    name: family,
    skills: [index.getSpecies(species).learnable_skills[0].skill_id],
    nature: 'Hardy',
    ivs: individualValueSpread(22),
  }
  const profile = collect(content, newProfile('chip'), start, 'starter')
  return depart(content, { profile, attempts: 0, run: null }, 'chips', [start], {
    budget: 10,
    level,
    stories: ['satan'],
  })
}

it('伊特王徽章从两只起入池，计入原形、重复形态及全部进化分支，换队后重新判断', () => {
  const badge = rewards.item('yite-king-badge')
  expect(badge).toMatchObject({ rarity: 'epic', category: 'relic' })
  const c = make('yite', 30)
  const [first] = c.run.team
  expect(badge.targets(c.run)).toEqual([])
  expect(badge.targets(make('dilan', 30).run)).toEqual([])
  for (const species of branches) {
    const team = [first, { ...first, species, id: identity(species) }]
    expect(badge.targets({ ...c.run, team })).toEqual(['party'])
  }
  c.run.team.push({ ...first, id: identity('second') })
  const held = rewards.grantRelic(c.run, badge.id)
  expect(badge.targets(held)).toEqual([])
  expect(() => rewards.grantRelic(held, badge.id)).toThrow('Relic at maximum')
  expect(rewards.benefits(held).leadMarks).toEqual([])
  const third = { ...first, id: identity('third'), species: 'pet_fengyite' }
  const active = { ...held, team: [...held.team, third] }
  expect(rewards.benefits(active).leadMarks).toEqual([{ baseId: 'mark_yitelingyu' }])
  const reduced = { ...active, team: active.team.slice(1) }
  expect(rewards.benefits(reduced).leadMarks).toEqual([])
  expect(reduced.modifiers.relics[badge.id]).toBe(1)
  expect(rewards.benefits({ ...reduced, team: [...reduced.team, first] }).leadMarks).toEqual([
    { baseId: 'mark_yitelingyu' },
  ])
})

it('伊特王徽章在同档遗物中按伊特数量加权，每次补给只出现一件', () => {
  const badge = 'yite-king-badge'
  const pool = registerRewards({
    ...standardEconomy,
    items: [],
    relics: standardEconomy.relics.filter(r => r.id === badge || r.id === 'stardust'),
  })
  const game = { ...content, rewards: pool }
  const c = make('yite', 30)
  c.run.wins = 12
  c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
  for (let count = 2; count <= 6; count++) {
    c.run.team.push({ ...c.run.team[0], id: identity('partner', count) })
    expect(pool.item(badge).variantWeight!(c.run)).toBe(count)
    if (count !== 2 && count !== 5) continue
    let first = 0
    for (let i = 0; i < 768; i++) {
      c.run.seed = 'yite-relic-' + i
      const phase = marketWindow(game, c).actions.checkpoint.state.run.phase
      if (phase.kind !== 'reward' || !phase.offers) throw Error('Missing reward board')
      const { free, shelf } = phase.offers
      expect([...free, ...shelf].filter(key => key === badge)).toHaveLength(1)
      if (free[0] === badge) first++
    }
    expect(first / 768).toBeCloseTo(count / (count + 1), 1)
  }
})

function use(c: Journey, form: string) {
  const chip = rewards.item('chip.pet_' + form)
  const m = c.run.team[0]
  expect(chip.targets(c.run)).toEqual([m.id])
  const next = chip.apply(c, m.id, rewards.benefits(c.run))
  expect(next.run.team[0]).toMatchObject({
    species: 'pet_' + form,
    id: m.id,
    hp: m.hp,
    gems: m.gems,
    evs: m.evs,
    ability: index.getSpecies('pet_' + form).ability[0],
  })
  expect(next.profile).toEqual(c.profile)
  const save = checkpointFor(content, scope, 1, next)
  expect(restore(content, scope, JSON.parse(JSON.stringify(save))).campaign).toEqual(next)
  return next
}

it('weights the two epic families 4:1, then samples each final form before its own rarity pool', () => {
  const hatchery = createHatchery(content)
  const { profile } = make('yite', 24)
  const counts = new Map<string, number>()
  let rare = 0
  // Each batch starts with zero duplicate pity and both families collected.
  const base = collect(content, profile, { family: 'buer', ivs: individualValueSpread(22), nature: 'Hardy' }, 'starter')
  for (let batch = 0; batch < 64; batch++) {
    const eggs = Array.from({ length: 64 }, (_, i) => ({
      serial: batch * 64 + i,
      tier: 'epic' as const,
      remaining: 1,
      source: 'moves' as const,
    }))
    for (const pet of hatchery.victory({ ...base, eggs }).hatched) {
      if (pet.family !== 'yite') continue
      const forms = content.hiddenForms('yite', pet.hidden!)!
      if (forms.length !== 1 || hidden.trial.includes(pet.hidden!)) throw Error('Invalid inherited move')
      counts.set(forms[0], (counts.get(forms[0]) ?? 0) + 1)
      if (hidden.rare.includes(pet.hidden!)) rare++
    }
  }
  expect([...counts.keys()].sort()).toEqual([...branches].sort())
  const hits = [...counts.values()]
  expect(hits.reduce((a, b) => a + b, 0) / 4096).toBeCloseTo(0.8, 1)
  expect(Math.min(...hits)).toBeGreaterThan(130)
  expect(Math.max(...hits)).toBeLessThan(260)
  expect(rare).toBeGreaterThan(0)
  expect(rare).toBeLessThan(counts.get('pet_shenyite')!)
})

it('offers unlocked branch moves on each evolution and keeps transferred moves independent', () => {
  const c = make('yite', 60)
  const wind = 'skill_fengzhilingyu',
    ice = 'skill_hanbingjia',
    combo = 'skill_yitesanlianxing'
  c.profile.collection.yite.hidden = [wind, ice, combo]
  c.run.wins = 1
  const change = (state: Journey, species: string) =>
    rewards.item('chip.pet_' + species).apply(state, c.run.lead, rewards.benefits(state.run), content)
  const recall = (state: Journey) => getRecallChoices(content, state, c.run.lead).map(row => row.move)
  expect(recall(c)).not.toContain(wind)
  expect(() =>
    depart(
      content,
      { ...c, run: null },
      'invalid',
      [{ family: 'yite', nature: 'Hardy', name: '伊特', skills: [ice] }],
      { budget: 10, level: 24, stories: ['satan'] },
    ),
  ).toThrow('Locked starter selection')
  const young = change({ ...c, run: { ...c.run, team: c.run.team.map(m => ({ ...m, level: 59 })) } }, 'fengyite')
  expect(learnable(content, young, young.run.team[0])).toContain(wind)
  expect(learnable(content, young, young.run.team[0])).not.toContain(combo)
  expect(recall(young)).not.toContain(combo)
  const first = change(c, 'fengyite')
  expect(learnable(content, first, first.run.team[0])).toEqual(expect.arrayContaining([wind, combo]))
  expect(recall(first)).not.toContain(ice)
  const member = first.run.team[0]
  member.skills = ['skill_zhuangji', wind, combo]
  const reset = change(first, 'yite')
  expect(reset.run.team[0].skills).toEqual(['skill_zhuangji'])
  expect(newlyLearnedMoves(reset.run, reset.run.team[0])).not.toContain(wind)
  const second = change(reset, 'bingyite')
  expect(newlyLearnedMoves(second.run, second.run.team[0])).toEqual(expect.arrayContaining([ice, combo]))
  expect(recall(second)).not.toContain(wind)
  const again = change(change(second, 'yite'), 'fengyite')
  expect(learnable(content, again, again.run.team[0])).toContain(wind)
  second.run.team.push({ ...member, id: 'teacher' })
  expect(transferChoices(content, second, c.run.lead).map(row => row.move)).toContain(wind)
  const student = second.run.team[0]
  student.taught = [wind]
  student.forgotten = [wind]
  expect(recall(second)).toContain(wind)
  expect(recall(change(second, 'yite'))).toContain(wind)
})

it.each([
  [24, 'wins first'],
  [24, 'form first'],
  [24, 'past form'],
  [60, 'wins first'],
  [60, 'form first'],
  [60, 'past form'],
] as const)('unlocks Yite Brawl at level %i: %s', (level, order) => {
  const skill = 'skill_yitedaluandou'
  const c = make('yite', level)
  c.run.wins = 8
  const evolve = (state: Journey) =>
    rewards.item('chip.pet_zhanyite').apply(state, c.run.lead, rewards.benefits(state.run), content)
  const reload = (state: Journey) =>
    journey(restore(content, scope, JSON.parse(JSON.stringify(checkpointFor(content, scope, 1, state)))).campaign)
  let state = c
  for (let win = 1; win <= 4; win++) state = reload(winYiteBrawl(content, state))
  const guide = familyLearning(content, state.profile, 'pet_zhanyite', id => id).find(move => move.id === skill)!
  expect(guide.hint).toBe('在「伊特大乱斗」事件中累计获胜 5 场，并解锁战伊特 · 4/5')
  expect(guide.conditions).toContain('用skill_zhankuangshankongpo击败对手 · 0/50')
  expect(skillTrials(content, state.profile, state.run.team[0]).find(t => t.skill === skill)?.hint).toContain(
    guide.hint,
  )
  if (order === 'wins first') {
    state = reload(winYiteBrawl(content, state))
    expect(state.profile.collection.yite.hidden).not.toContain(skill)
    state = evolve(state)
  } else {
    if (order === 'past form') state.profile.itemDiscoveries = ['chip.pet_zhanyite']
    else state = evolve(state)
    expect(state.profile.collection.yite.hidden).not.toContain(skill)
    state = winYiteBrawl(content, state)
  }
  const saved = reload(state)
  expect(saved.profile.yiteBrawlWins).toBe(5)
  expect(saved.profile.collection.yite.hidden).toEqual([skill])
  expect(saved.run.unlock).toEqual({ family: 'yite', skill, wins: 8 })
  const member = saved.run.team[0]
  expect(newlyLearnedMoves(saved.run, member).includes(skill)).toBe(level >= 60 && order !== 'past form')
  expect(learnable(content, saved, member).includes(skill)).toBe(level >= 60 && order !== 'past form')
  expect(winYiteBrawl(content, saved)).toEqual(saved)
})

it('keeps a pre-existing loadout intact even when the family cannot now grant it', () => {
  const c = make('yite', 24)
  c.profile.collection.yite.hidden = ['skill_hanbingjia']
  c.run.team[0].skills = ['skill_hanbingjia']
  const old = register(selected.groups.map(({ id, species }) => ({ id, species })))
  const saved = checkpointFor(old, scope, 1, c)
  expect(saved.revision).toBe(content.revision)
  const loaded = readCheckpoint(content, scope, JSON.parse(JSON.stringify(saved)))
  expect(loaded.losses).toEqual([])
  expect(loaded.save.campaign.run?.team).toEqual(c.run.team)
})

it.each(['preview', 'paid'] as const)('keeps a saved mushroom transaction with no moves left (%s)', stage => {
  const c = make('yite', 8)
  c.profile.collection.yite.hidden = ['skill_hanbingjia']
  c.run.team[0].skills = ['skill_zhuangji', 'skill_zhongji']
  c.run.wins = 1
  const key = 'memory-mushroom'
  const paid = stage === 'paid'
  if (paid) {
    c.run.modifiers.relics = { 'memory-spores': 1 }
    c.profile.collection.yite.hidden.push('skill_fengzhilingyu')
    c.run.team[0].skills.push('skill_fengzhilingyu')
    const spent = rewards.price(c.run, rewards.item(key), false)
    c.run.coins = 1000 - spent
    c.run.statistics = { purchases: 1, spent }
  }
  c.run.phase = {
    kind: 'reward',
    round: 0,
    sequence: paid ? 1 : 0,
    offers: { free: paid ? [] : [key], shelf: paid ? [key] : [], sold: paid ? [key] : [], bound: {} },
  }
  expect(getRecallChoices(content, c, c.run.lead)).toEqual([])
  const saved = checkpointFor(content, scope, 1, c)
  saved.campaign.run!.recall = { member: c.run.lead, remaining: 1, pending: paid ? undefined : 'free' }
  expect(() => restore(content, scope, saved, 'audit')).toThrow(/Invalid recall/)
  const loaded = readCheckpoint(content, scope, { ...saved, revision: 'previous' })
  expect(loaded.losses).toEqual([])
  expect(loaded.save.campaign).toEqual(c)
  expect(saved.campaign.run!.recall?.remaining).toBe(1)
  expect(restore(content, scope, loaded.save, 'audit')).toEqual(loaded.save)
})

it.each(['shop', 'free'] as const)('saves a shop evolution after reloading a full team swap for Yite (%s)', source => {
  let c = make('dilan', 24)
  const partner = (family: string) => ({ ...make(family, 24).run.team[0], id: identity('captured', family) })
  for (const family of ['xiuxiu', 'laao', 'buer', 'lanmiao', 'maoguai']) {
    const capture = captureWindow(content, recordCapture(content, c, partner(family), 1))
    capture.actions.execute(capture.recruit('append'))
    c = capture.actions.checkpoint.state
  }
  const run = { ...c.run, wins: 12, coins: 5000, team: c.run.team.map(m => ({ ...m, level: 25 })) }
  run.report = victoryReport(content, c, run, c.profile, [], [])
  expect(run.report.growth).toHaveLength(6)
  const yite = partner('yite')
  const capture = captureWindow(content, recordCapture(content, { ...c, run }, yite, 1))
  capture.actions.execute(capture.recruit(run.team[2].id))

  const before = capture.actions.checkpoint.state
  const chip = 'chip.pet_bingyite'
  if (before.run.phase.kind !== 'reward') throw Error('Missing shop')
  before.run.phase.offers = {
    free: source === 'free' ? [chip] : [],
    shelf: source === 'shop' ? [chip] : [],
    sold: [],
    bound: {},
  }
  const reload = (state: Journey, sequence: number) => {
    const saved = checkpointFor(content, scope, sequence, state)
    return journey(restore(content, scope, JSON.parse(JSON.stringify(saved))).campaign)
  }
  const market = marketWindow(content, reload(before, 1))
  market.actions.execute(source === 'shop' ? market.buy(chip, yite.id, source) : market.take(chip, yite.id))

  const after = reload(market.actions.checkpoint.state, 2)
  expect(after.run.coins < run.coins).toBe(source === 'shop')
  const species = 'pet_bingyite'
  expect(after.run.team[2]).toMatchObject({ id: yite.id, species })
  const growth = after.run.report!.growth
  expect(growth).toHaveLength(6)
  expect(growth.filter(row => row.member !== yite.id)).toEqual(
    run.report.growth.filter(row => row.member !== run.team[2].id),
  )
  expect(growth.find(row => row.member === yite.id)).toMatchObject({ from: 'pet_yite', species })
  const resumed = marketWindow(content, after)
  resumed.actions.execute(resumed.pass())
  expect(reload(resumed.actions.checkpoint.state, 3).run.phase.kind).toBe('road')
})

it.each(['觉醒·永恒之主', '创世之帝·觉醒'])('伊特换形和还原只替换实验名中的物种名，保留 %s', suffix => {
  let c = make('yite', 100)
  const m = c.run.team[0]
  const name = (form: string) => '冥化·星魂·圣灵·神迹·圣甲·星耀·魔化·王·星光·完全体·远古' + form + '·' + suffix + '·超'
  m.name = name('伊特')
  m.evolutionLimit = true
  const forms = new Map([
    ['pet_bingyite', '冰伊特'],
    ['pet_yite', '伊特'],
    ['pet_fengyite', '风伊特'],
  ])
  const items = chipRewards(index, id => forms.get(id) ?? id, levels)
  for (const [species, form] of forms) {
    const chip = items.find(item => item.id === 'chip.' + species)!
    const next = chip.apply(c, m.id, rewards.benefits(c.run), content)
    const save = checkpointFor(content, scope, 1, next)
    c = journey(restore(content, scope, JSON.parse(JSON.stringify(save))).campaign)
    expect(c.run.team[0]).toMatchObject({ id: m.id, species, name: name(form), evolutionLimit: true })
    expect(effectiveIvs(c.run.team[0])).toEqual(individualValueSpread(23))
  }
})

it('makes chip evolution moves immediately learnable in the current run', () => {
  const c = make('yite', 100)
  c.run.team[0].level = 100
  const chip = chips.find(item => {
    const destination = item.id.slice('chip.'.length)
    return (
      item.targets(c.run).length > 0 &&
      ordinaryMoves(index, destination, 100).some(
        move => !ordinaryMoves(index, c.run.team[0].species, 100).includes(move),
      )
    )
  })!
  const evolved = chip.apply(c, c.run.team[0].id, rewards.benefits(c.run), content)
  const moves = newlyLearnedMoves(evolved.run, evolved.run.team[0])
  expect(moves.length).toBeGreaterThan(0)
  expect(evolved.run.report?.growth.find(row => row.member === evolved.run.team[0].id)?.moves).toEqual(moves)
})

it('covers the seventeen explicit branches, respects level 24 and clears fork-only moves on reset', () => {
  const c = make('yite', 23)
  expect(chips.flatMap(x => x.targets(c.run))).toEqual([])
  const root = c.run.team[0]
  root.level = 24
  const local = { ...c.run, path: ['sand'] }
  expect(rewards.item('chip.pet_shayite').variantWeight!(local)).toBe(2)
  expect(rewards.item('chip.pet_dianyite').variantWeight!(local)).toBe(1)
  root.evs.spe = 31
  root.hp = 0.35
  expect(
    chips
      .filter(x => x.targets(c.run).length)
      .map(x => x.id)
      .sort(),
  ).toEqual(branches.map(id => 'chip.' + id).sort())
  expect(branches).toHaveLength(17)
  for (const form of branches) {
    const evolved = use(c, form.slice(4))
    expect(evolved.run.team[0].skills).toEqual(root.skills)
    expect(use(evolved, 'yite').run.team[0].skills).toEqual(root.skills)
  }
  const sand = use(c, 'shayite')
  const m = sand.run.team[0]
  m.skills = ['skill_shuimaibo', 'skill_shabaozhen']
  m.unequipped = ['skill_shaxuanwo']
  m.forgotten = ['skill_shalieshe']
  m.emblem = 'mark_emblem_shazhen'
  const reset = use(sand, 'yite')
  expect(reset.run.team[0]).toMatchObject({ skills: ['skill_zhuangji'], unequipped: [], forgotten: [] })
  expect(reset.run.team[0].emblem).toBeUndefined()
  expect(use(reset, 'bingyite').run.team[0].skills).toEqual(['skill_zhuangji'])
})

it('requires two successive chips for each racing dragon and only the first for Yingfei', () => {
  const edges: { from: string; to: string; level: number }[] = []
  for (const [base, next, last] of [
    ['lanbo', 'lanboni', 'lanbojini'],
    ['lafa', 'lali', 'falali'],
    ['yingfei', 'yingfeidi', 'yingfeinidi'],
  ]) {
    for (const to of [next, last]) {
      const edge = levels.get('pet_' + to)!
      edges.push({ from: edge.from, to: edge.to, level: edge.level })
    }
    const c = make(base, 20)
    expect(chips.flatMap(x => x.targets(c.run))).toEqual([])
    expect(() => rewards.item('chip.pet_' + next).apply(c, c.run.lead, rewards.benefits(c.run))).toThrow(/Unavailable/)
    c.run.team[0].level = 21
    const once = use(c, next)
    once.run.team[0].level = 40
    expect(chips.flatMap(x => x.targets(once.run))).toEqual([])
    once.run.team[0].level = 41
    if (base !== 'yingfei') use(once, last)
    else expect(chips.flatMap(x => x.targets(once.run))).toEqual([])
  }
  expect(naturalGrowth(edges)).toEqual([{ from: 'pet_yingfeidi', to: 'pet_yingfeinidi', level: 41 }])
})

it('uses original levels for both stages and preserves custom growth', () => {
  const edges = ['pet_duomosang', 'pet_didilan', 'pet_dilante'].map(to => levels.get(to)!)
  expect(
    naturalGrowth([...edges, { from: 'pet_duomo', to: 'custom:other', level: 23 }]).map(edge => edge.level),
  ).toEqual([28, 20, 40, 23])
})

it('requires the Nigu chip for the second level 28 evolution', () => {
  const c = make('nigu', 28)
  const chip = rewards.item('chip.pet_nigulasi')
  expect(chip.targets(c.run)).toEqual([])
  c.run.team[0].species = 'pet_nilu'
  c.run.team[0].level = 27
  expect(chip.targets(c.run)).toEqual([])
  c.run.team[0].level = 28
  use(c, 'nigulasi')
})
