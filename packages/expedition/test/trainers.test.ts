import { standardProgression } from '../src/standard/pack'
import { expect, it } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { createContentCatalog, GameRng } from '@arcadia-eternity/battle/engine'
import { createHostBattle, LocalBattleSystem } from '@arcadia-eternity/battle/host'
import { BattleMessageType, individualValueSpread } from '@arcadia-eternity/const'
import { createEffects, createCatalog } from '@arcadia-eternity/data-pack-base/effects'
import { registerExpedition } from '../src/content'
import { createMember, depart } from '../src/run/party'
import { battleInput, enterBattle, observeBattle } from '../src/run/battle'
import { companionAmbush } from '../src/run/companions'
import { standardCompanions } from '../src/standard/companions'
import { companionEvents } from '../src/standard/companionEvents'
import { collect, newProfile } from '../src/profile/profile'
import { createHatchery } from '../src/profile/hatchery'
import { capacity, hatchWins } from '../src/profile/eggs'
import { habitats, type Site } from '../src/standard/habitats'
import { trainerPolicies, localTrainers, trainerStop } from '../src/standard/trainers'
import { roadWindow } from '../src/world/road'
import { bountyEvents } from '../src/standard/bounties'
import { type RoadEvent, eventBattle, eventActions } from '../src/world/events'
import { schedule, clue } from '../src/world/schedule'
import { encounterFor } from '../src/world/roster'
import { fits } from '../src/world/slots'
import { naturalGrowth } from '../src/standard/chips'
import { compileWorld } from '../src/world/registry'
import { config, data, groups, index, relations } from './base'

const site = ([dex, location]: Site) => ({ species: index.species.find(s => s.num === dex)!.id, location })
const regions = habitats.map(r => ({
  id: r.id,
  name: r.name,
  exits: r.exits ? [...r.exits] : undefined,
  common: r.common.map(site),
  uncommon: r.uncommon.map(site),
  leaders: r.leaders.map(site),
}))
const companionSpecies = standardCompanions.flatMap(c => c.species ?? [])
const included = new Set([
  ...regions.flatMap(r => [...r.common, ...r.uncommon, ...r.leaders].map(s => s.species)),
  ...companionSpecies,
  'pet_shuimofeima',
  'pet_anke',
  'pet_safula',
  'pet_xiongji',
  'pet_ailixisi',
])
const configured = config.families.map(f =>
  f.id === 'sadan' ? { ...f, finale: { required: ['dilan'], roster: ['dilan'], minimum: 1 } } : f,
)
const extra = (groups as { id: string; species: string[] }[])
  .filter(g => !configured.some(f => f.id === g.id) && g.species.some(s => included.has(s)))
  .map(g => ({
    id: g.id,
    starter: g.species.find(s => included.has(s)),
    common: [],
    rare: [],
    trial: [],
    cost: 1,
    discounts: [],
  }))
const ambush: RoadEvent = {
  id: 'patrol',
  offer: () => undefined,
  ambush({ choice, world, stop, rng }) {
    if (choice !== 'go') return
    return {
      name: '伏击',
      location: stop.location,
      roster: rng
        .shuffle([...world.region(stop.region).common])
        .slice(0, 2)
        .map(s => s.species),
    }
  },
}
const route = registerExpedition(
  index,
  groups,
  { ...config, families: [...configured, ...extra] },
  undefined,
  {
    revision: 'trainer-integration',
    regions,
    origins: ['water', 'fire', 'grass'],
    stories: [
      {
        id: 'final',
        title: '终局',
        hint: '线索',
        warning: '预告',
        rare: regions[0].common.slice(0, 2),
        guards: ['pet_qilu'],
        guardCount: 1,
        guardSite: '守关',
        final: { species: 'pet_sadan', location: '终局' },
        moves: ['skill_mingwangmieshi'],
      },
    ],
    training: { north: 2, south: 1, catchUpGap: 4, recovery: 0.3 },
    chapters: Array.from({ length: 6 }, () => ({ first: 60, last: 65, challenge: 67, trainers: [4, 6] })),
    growth: [],
    invitations: [],
    budget: 10,
    startLevel: 80,
    ending: [90, 95, 97, 100],
  },
  undefined,
  [ambush, ...companionEvents],
  standardCompanions,
)
const world = route.world!
function journey() {
  const starter = {
    name: '迪兰',
    family: 'dilan',
    skills: ['skill_tuoli'],
    nature: 'Hardy',
    ivs: individualValueSpread(31),
  }
  const profile = collect(route, newProfile('trainer'), starter, 'starter')
  return depart(route, { profile, attempts: 0, run: null }, 'voyage', [starter], {
    budget: 10,
    level: 80,
    stories: ['final'],
  })
}
function companion(species: string, seed = 'ally') {
  const first = index.getSpecies(species).learnable_skills.find(m => !m.hidden)!
  return createMember(route, seed, {
    species,
    name: species,
    skills: [first.skill_id],
    level: 45,
    nature: 'Hardy',
    ivs: individualValueSpread(20),
  })
}
it('keeps trainer roles off the wild deck, respects announced slots and equips legal local signatures in all 11 areas', () => {
  const { run } = journey()
  run.themedTrainers = 2
  expect(Object.keys(localTrainers).sort()).toEqual(regions.map(r => r.id).sort())
  for (const area of regions) {
    const path = ['fire', 'grass', area.id]
    run.wins = 23
    const [trainer] = schedule(world, run, path)
    const captain = localTrainers[area.id]
    expect(trainer.id).toEqual(captain.name)
    expect(trainer.roster[0]).toBe(captain.partner)
    expect(trainer.trainer).toBe('local')
    expect(trainer.capture).toBeUndefined()
    const e = encounterFor(route, run, trainer)
    expect(e.enemies[0].skills.slice(0, 2)).toEqual(captain.opening)
    expect(e.enemies.every(m => fits(index, m.skills))).toBe(true)
    expect(schedule(world, JSON.parse(JSON.stringify(run)), path)[0]).toEqual(trainer)
    const unthemed = { ...run, themedTrainers: undefined }
    expect(schedule(world, unthemed, path)[0].trainer).toBeUndefined()
    const promise = clue(world, run, path)
    expect(promise).toEqual(clue(world, unthemed, path))
    if (area.uncommon.length) {
      expect(promise).toBeDefined()
      const [next] = schedule(world, { ...run, wins: promise!.battle - 1 }, path)
      expect(next.kind).toBe('wild')
      expect(next.roster).toEqual([promise!.species])
      expect(next.capture).toBeDefined()
    }
  }
  const path = ['grass', 'fire', 'water', 'fly']
  const collector = trainerStop(world, path.slice(0, 3), 2, 6, 55, new GameRng('collector'))
  expect(collector.trainer).toBe('collector')
  expect(path.slice(0, 2).flatMap(key => world.region(key).uncommon.map(s => s.species))).toContain(collector.roster[0])
  expect(trainerStop(world, path, 3, 6, 60, new GameRng('bracket')).trainer).toBe('finalist')
})

const catalog = createContentCatalog(data, 'trainer-policy', createCatalog, ({ marks }) => ({
  nativeExports: createEffects({ sdk, marks, id: k => k }),
  policies: trainerPolicies,
}))
it.each(Object.keys(trainerPolicies))('locks %s reinforcements independently of the player switch', async policy => {
  const c = journey()
  c.run.team[0].skills = ['skill_paida']
  const reserve = { ...companion('pet_xiuxiu'), skills: ['skill_qili'] }
  c.run.team.push(reserve)
  const grass = { ...companion('pet_laao', 'grass'), skills: ['skill_zhongzibaodan'] }
  const fire = { ...companion('pet_xiuxiu', 'fire'), skills: ['skill_lizhua'] }
  const lead = { ...companion('pet_dilan', 'lead'), level: 2 }
  const current = enterBattle(c, { kind: 'trainer', id: 'joint', enemies: [lead, fire, grass] })
  const input = battleInput(current.run, route)
  const opponent = Object.keys(input.controllers!)[0]
  for (const allowFaintSwitch of [true, false]) {
    for (const swap of [false, true]) {
      const battle = createHostBattle(catalog, {
        ...input,
        controllers: { [opponent]: policy },
        options: { ...input.options, simultaneousSwitchSkills: true, allowFaintSwitch },
      })
      const host = new LocalBattleSystem(battle, catalog)
      const casts: string[] = []
      battle.registerListener(m => {
        if (m.type === BattleMessageType.SkillUse && m.data.user === grass.id) casts.push(m.data.baseSkill)
      })
      try {
        await host.ready()
        const first = await host.waitForPendingDecision()
        await host.submitAction(first.selections[0].find(a => a.type === 'use-skill')!)
        const pending = await host.waitForPendingDecision()
        const locked = battle.playerB.selection
        expect(locked).toMatchObject({ type: 'switch-skill', pet: grass.id })
        const choice = pending.selections[0].find(a => {
          if (!swap) return a.type === 'switch-skill' && a.pet === c.run.team[0].id
          return a.type === (allowFaintSwitch ? 'switch-skill' : 'switch-pet') && a.pet === reserve.id
        })
        await host.submitAction(choice!)
        await host.waitForPendingDecision()
        expect(casts).toEqual(['skill_zhongzibaodan'])
      } finally {
        await host.cleanup()
      }
    }
  }
})

it('awards the actual novice partner after incubation and reports the new egg only once', async () => {
  const c = journey()
  c.run.team[0].skills = ['skill_paida']
  const enemy = { ...companion('pet_xiuxiu'), level: 2 }
  const current = enterBattle(c, { kind: 'trainer', trainer: 'novice', id: 'novice', enemies: [enemy] })
  const host = new LocalBattleSystem(createHostBattle(catalog, battleInput(current.run, route)), catalog)
  const settlement = observeBattle(route, current.run, host)
  try {
    await host.ready()
    const pending = await host.waitForPendingDecision()
    await host.submitAction(pending.selections[0].find(a => a.type === 'use-skill')!)
    await host.waitForPendingDecision()
    const next = (await settlement.settle(current)).campaign
    expect(next.run.report?.trainerEgg).toBe('xiuxiu')
    expect(next.profile.eggs).toEqual([
      { serial: 0, source: 'trainer', target: 'xiuxiu', tier: 'rare', remaining: hatchWins.rare },
    ])
    expect(next.profile.tickets).toEqual(c.profile.tickets)
    expect(next.profile.misses).toEqual(c.profile.misses)
    await expect(settlement.settle(current)).rejects.toThrow('Stale battle result')
  } finally {
    settlement.dispose()
    await host.cleanup()
  }
})

it('shares the first trainer drop across forms and runs, with independent guarantees and deterministic repeats', () => {
  const h = createHatchery(route)
  const { profile } = journey()
  const fight = (species: string) => ({
    kind: 'trainer' as const,
    id: 'visiting trainer',
    trainer: 'finalist' as const,
    enemies: [companion('pet_qilu'), companion(species, 'partner')],
  })
  const water = fight('pet_dilante')
  const full = {
    ...profile,
    serial: capacity,
    eggs: Array.from({ length: capacity }, (_, serial) => ({
      serial,
      source: 'moves' as const,
      tier: 'common' as const,
      remaining: 1,
    })),
  }
  expect(h.trainerDrop(full, water, 'full')).toBe(full)
  expect(h.trainerDrop(profile, fight('pet_lanmiao'), 'other')).toBe(profile)
  expect(h.trainerDrop(profile, { ...water, trainer: undefined }, 'event')).toBe(profile)
  const first = h.trainerDrop(profile, water, 'water')
  const second = h.trainerDrop(first, fight('pet_xiuyier'), 'fire')
  const third = h.trainerDrop(second, fight('pet_laao'), 'grass')
  expect(third.eggs.map(egg => egg.target)).toEqual(['dilan', 'xiuxiu', 'laao'])
  const hatched = h.victory(third, 100)
  expect(hatched.hatched.map(pet => pet.family)).toEqual(['dilan', 'xiuxiu', 'laao'])
  const repeat = fight('pet_didilan')
  const rolls = Array.from({ length: 1000 }, (_, i) => h.trainerDrop(hatched.profile, repeat, 'run-' + i))
  const hits = rolls.filter(p => p.eggs.length).length
  expect(hits).toBeGreaterThan(150)
  expect(hits).toBeLessThan(250)
  for (const i of [0, 1, 2, 3, 4])
    expect(h.trainerDrop(structuredClone(hatched.profile), repeat, 'run-' + i)).toEqual(rolls[i])
})

it.each([
  ['novice', 0],
  ['local', 2],
] as const)('restores the native %s decision at turn two', async (role, chapter) => {
  const c = journey()
  c.run.wins = chapter * 10 + 3
  c.run.themedTrainers = 2
  const path = chapter ? ['fire', 'grass', 'water'] : ['water']
  const stop = schedule(world, c.run, path)[0]
  expect(stop.trainer).toBe(role)
  const e = encounterFor(route, c.run, stop)
  const input = battleInput(enterBattle(c, e).run, route)
  expect(Object.values(input.controllers ?? {})).toEqual(['expedition/tactics/' + role])
  const observed: string[] = []
  const make = () => {
    const host = new LocalBattleSystem(createHostBattle(catalog, input), catalog)
    host.BattleEvent(
      m => {
        if (m.type === BattleMessageType.PetSwitch) observed.push('switch:' + m.data.toPet)
        if (m.type === BattleMessageType.SkillUse && m.data.user === e.enemies[0].id) observed.push(m.data.baseSkill)
      },
      { showAll: true },
    )
    return host
  }
  let host = make()
  const stay = async () => {
    const pending = await host.waitForPendingDecision()
    const pass = pending.selections[0].find(a => a.type === 'use-skill')
    if (!pass) throw Error('Missing support command')
    await host.submitAction(pass)
    await host.waitForPendingDecision()
  }
  try {
    await host.ready()
    await stay()
    if (role === 'local') expect(observed).toEqual(['skill_ruodiangongji'])
    const snapshot = await host.createRuntimeSnapshot()
    const firstTurn = observed.length
    await stay()
    const secondTurn = observed.splice(firstTurn)
    expect(secondTurn).toHaveLength(1)
    await host.cleanup()
    host = make()
    await host.restoreRuntimeSnapshot(snapshot)
    await host.ready()
    await stay()
    expect(observed.slice(firstTurn)).toEqual(secondTurn)
  } finally {
    await host.cleanup()
  }
})

it('reads the eight standard companions from real abilities, checks forms and counts the bench once', () => {
  const { run } = journey()
  for (const species of companionSpecies) {
    const ally = companion(species)
    const grant = standardCompanions.find(d => d.species?.includes(species))!
    expect(ally.ability).toBe(grant.ability)
    expect(route.companions.hint(ally)).toBeTruthy()
    expect(route.companions.benefits({ ...run, team: [...run.team, ally, companion(species, 'two')] })).toMatchObject(
      grant.grant!,
    )
  }
  expect(route.companions.benefits({ ...run, team: [companion('pet_lumu')] }).incubation).toBe(0)
  const c = journey()
  const context = {
    content: route,
    world,
    current: c,
    region: 'fire',
    camp: false,
    chapter: 1,
    rng: new GameRng('events'),
    openSlots: [],
  }
  const [kiln, air] = companionEvents
  expect(air.offer(context)).toBeUndefined()
  expect(kiln.offer(context)!.options[0].apply(c).run.team[0].evs.atk).toBe(10)
  c.run.team.push(companion('pet_dakelaer'), companion('pet_kelipute', 'supply'))
  expect(kiln.offer(context)!.options[0].apply(c).run.team[0].evs.atk).toBe(20)
  c.run.capsules.regular = 98
  expect(air.offer(context)!.options[0].apply(c).run.capsules.regular).toBe(99)
  c.run.capsules.regular = 99
  expect(air.offer(context)).toBeUndefined()
})
it('shows precisely the ambush that will occur without perturbing the encounter stream', () => {
  const { run } = journey()
  run.path = ['grass']
  run.wins = 1
  const [stop] = schedule(world, run, run.path)
  const option = { key: 'go' }
  expect(companionAmbush(route, world, run, ambush.id, option, stop)).toBeUndefined()
  run.team.push(companion('pet_feidetike'))
  expect(companionAmbush(route, world, run, ambush.id, { key: 'skip' }, stop)).toBeUndefined()
  const warning = companionAmbush(route, world, run, ambush.id, option, stop)
  run.visit = { id: ambush.id, wins: run.wins, choice: 'go' }
  const battle = eventBattle(route, world, run)!
  expect(warning).toBe('费德提克预警 · ' + battle.roster.join('、'))
})

it('activates the scout on route choice without altering the route, and pays the bounty voucher only for surrendering the quarry', () => {
  const c = journey()
  const original = roadWindow(route, c).offers
  c.run.team.push(companion('pet_nuojibo'))
  const options = roadWindow(route, c).offers
  expect(options.map(o => o.stop)).toEqual(original.map(o => o.stop))
  expect(options.every(o => o.scout?.includes(world.region(o.path[0]).common[0].species))).toBe(true)
  c.run.wins = 2
  c.run.path = ['water']
  const [bounty] = bountyEvents
  const event = bounty.offer({
    content: route,
    world,
    current: c,
    region: 'water',
    chapter: 0,
    camp: false,
    openSlots: [2],
    rng: new GameRng('offer'),
  })!
  const claim = event.options.find(o => o.key === 'egg')!.contract!.stages[0]
  const befriend = event.options.find(o => o.key === 'befriend')!.contract!.stages[0]
  const plain = bounty.reward!(c, 0, claim, route)
  c.run.team.push(companion('pet_zhanmusi', 'bounty'))
  const enhanced = bounty.reward!(c, 0, claim, route)
  expect(plain.profile.eggs).toHaveLength(1)
  expect(enhanced.profile.eggs).toEqual(plain.profile.eggs)
  expect(enhanced.profile.tickets.regular).toBe(plain.profile.tickets.regular + 1)
  expect(bounty.reward!(c, 0, befriend, route)).toEqual(c)
})
it('improves the rare encounter draw without making an ineligible contract appear', () => {
  const c = journey()
  c.run.path = ['fire']
  const trip = { ...route, events: [...companionEvents, ...bountyEvents] }
  const hawk = companion('pet_chilunying')
  const draw = () =>
    eventActions(trip, world, c, (state, stop) => enterBattle(state, encounterFor(trip, state.run, stop))).event?.id
  // Evaluate the same finite set of chapter seeds in both conditions.
  const count = () => {
    let n = 0
    for (let i = 0; i < 256; i++) {
      c.run.seed = 'hawk' + i
      for (let j = 2; j <= 5; j++) {
        c.run.wins = j
        const event = draw()
        expect(event).not.toBe('bounty')
        if (event === 'kirin') n++
      }
    }
    return n
  }
  // Both parties qualify for 元蛋传奇 before the hawk joins.
  c.run.team[0].skills.push('skill_shuipao')
  const before = count()
  expect(before).toBeGreaterThan(0)
  c.run.team.push(hawk)
  const after = count()
  expect(after).toBeGreaterThan(before)
  expect(count()).toBe(after)
})
it('combines reserve incubation with the relic once and credits just one actual battle', async () => {
  const c = journey()
  c.run.team[0].skills = ['skill_paida']
  c.run.team.push(companion('pet_lilumu', 'song'), companion('pet_lilumu', 'duet'))
  c.run.modifiers.relics = { incubator: 1 }
  c.profile.serial = 1
  c.profile.eggs = [{ serial: 0, remaining: 10, tier: 'common', source: 'moves' }]
  const weak = createMember(route, 'wild', {
    species: 'pet_qilu',
    name: '奇鲁',
    nature: 'Hardy',
    skills: [index.getSpecies('pet_qilu').learnable_skills[0].skill_id],
    level: 2,
    ivs: individualValueSpread(1),
  })
  const current = enterBattle(c, { kind: 'trainer', id: 'practice', enemies: [weak] })
  const host = new LocalBattleSystem(createHostBattle(catalog, battleInput(current.run, route)), catalog)
  const settlement = observeBattle(route, current.run, host)
  try {
    await host.ready()
    const pending = await host.waitForPendingDecision()
    await host.submitAction(pending.selections[0].find(a => a.type === 'use-skill')!)
    await host.waitForPendingDecision()
    const next = (await settlement.settle(current)).campaign
    expect(next.run.wins).toBe(1)
    expect(next.profile.wins).toBe(1)
    expect(next.profile.eggs[0].remaining).toBe(7)
  } finally {
    settlement.dispose()
    await host.cleanup()
  }
})

it('delays high-stat wild and trainer picks without rewriting saved encounters or leaders', () => {
  const { run } = journey()
  const growth = (relations as { kind: string; from: string; to: string; level: number }[])
    .filter(r => r.kind === 'evolution' && route.forSpecies(r.from) && route.forSpecies(r.to))
    .map(({ from, to, level }) => ({ from, to, level }))
  const opening = compileWorld(
    index,
    id => route.forSpecies(id),
    { ...world.spec, ...standardProgression, growth: naturalGrowth(growth) },
    world.name,
  )
  const legacy = new Set<string>()
  for (const origin of world.spec.origins) {
    for (let i = 0; i < 24; i++) {
      for (const wins of [3, 7, 8, 9, 12, 17]) {
        const path = wins < 10 ? [origin] : [origin, origin === 'water' ? 'grass' : 'water']
        const old = { ...run, seed: 'opening-' + i, wins, themedTrainers: 2 as const }
        const original = schedule(opening, old, path)[0]
        const current = schedule(opening, { ...old, openingPool: 1 }, path)[0]
        if (wins >= 9) {
          expect(current).toEqual(original)
          continue
        }
        for (const species of original.roster) if (world.baseStatTotal(species) >= 950) legacy.add(original.kind)
        expect(current.roster).toHaveLength(wins === 3 ? 2 : 1)
        expect(current.roster.every(id => world.baseStatTotal(id) < 950)).toBe(true)
      }
    }
  }
  expect(legacy).toEqual(new Set(['wild', 'trainer']))
})

it('scales standard trainer teams by chapter without repeating species', () => {
  const { run } = journey()
  const path = ['grass', 'water', 'fire', 'ground', 'bug', 'wind']
  const expanded = { ...world, spec: { ...world.spec, chapters: standardProgression.chapters } }
  for (const [wave, count] of [
    [4, 2],
    [13, 3],
    [17, 3],
    [24, 3],
    [28, 4],
    [33, 4],
    [37, 5],
    [44, 5],
    [52, 6],
  ]) {
    const position = { ...run, wins: wave - 1, themedTrainers: 2 as const }
    const [stop] = schedule(expanded, position, path)
    expect(stop.roster, String(wave)).toHaveLength(count)
    expect(new Set(stop.roster).size).toBe(count)
    if (wave === 52 || wave === 37) expect(stop.trainer).toBe('finalist')
    const e = encounterFor(route, position, stop)
    expect(e.enemies.every(m => fits(index, m.skills))).toBe(true)
    expect(encounterFor(route, JSON.parse(JSON.stringify(position)), stop)).toEqual(e)
  }
})
it('fills the standard gate with two distinct reserves and keeps custom guards unchanged', () => {
  const { run } = journey()
  const guards = ['pet_dilante', 'pet_xiuluosi', 'pet_laaoye', 'pet_qingfeng']
  const finale = { ...world, story: (id: string) => ({ ...world.story(id), guards, guardCount: 4 }) }
  const [stop] = schedule(finale, { ...run, wins: 58, themedTrainers: 2 }, [])
  expect(stop.roster).toHaveLength(6)
  expect(new Set(stop.roster.slice(0, 4))).toEqual(new Set(guards))
  expect(new Set(stop.roster).size).toBe(6)
  expect(new Set(schedule(finale, { ...run, wins: 58 }, [])[0].roster)).toEqual(new Set(guards))
})
it('equips a cheap bee mark source with consumers even after learning the climax', () => {
  const { run } = journey()
  for (const level of [35, 40, 45, 50, 55, 60, 100]) {
    const stop = {
      kind: 'wild' as const,
      id: 'bee',
      region: 'bug',
      location: 'garden',
      roster: ['pet_qingfeng'],
      level,
    }
    const [bee] = encounterFor(route, { ...run, themedTrainers: 2 }, stop).enemies
    expect(bee.skills).toContain('skill_fengwenzhike')
    expect(
      bee.skills.some(id =>
        ['skill_judafengci', 'skill_mabifengzhen', 'skill_fengwenfushi', 'skill_qunfengjijie'].includes(id),
      ),
    ).toBe(true)
    if (level >= 60) expect(bee.skills).toContain('skill_qingfengduomingci')
  }
})

it('sets up a bee mark then spends it in a native battle', async () => {
  const c = journey()
  c.run.themedTrainers = 2
  const bee = companion('pet_qingfeng')
  bee.skills = ['skill_judafengci', 'skill_fengwenzhike']
  const e = { kind: 'trainer' as const, trainer: 'finalist' as const, id: 'bee', enemies: [bee] }
  const input = battleInput(enterBattle(c, e).run, route)
  const host = new LocalBattleSystem(createHostBattle(catalog, input), catalog)
  const skills: string[] = []
  host.BattleEvent(
    m => {
      if (m.type === BattleMessageType.SkillUse && m.data.user === bee.id) skills.push(m.data.baseSkill)
    },
    { showAll: true },
  )
  try {
    await host.ready()
    for (let i = 0; i < 2; i++) {
      const pending = await host.waitForPendingDecision()
      await host.submitAction(pending.selections[0].find(a => a.type === 'use-skill')!)
      await host.waitForPendingDecision()
    }
    expect(skills).toEqual(['skill_fengwenzhike', 'skill_judafengci'])
  } finally {
    await host.cleanup()
  }
})

it.each([false, true])(
  'prefers a healthy grass reserve against water unless it can finish (finisher %s)',
  async finisher => {
    const c = journey()
    c.run.themedTrainers = 2
    if (finisher) c.run.team[0].hp = 0.001
    const lead = companion('pet_xiuluosi', 'fire')
    lead.hp = 0.1
    const reserve = companion('pet_laaoye', 'grass')
    const e = {
      kind: 'trainer' as const,
      trainer: 'finalist' as const,
      id: 'matchup',
      enemies: [lead, companion('pet_dilante', 'water'), reserve],
    }
    const input = battleInput(enterBattle(c, e).run, route)
    const host = new LocalBattleSystem(createHostBattle(catalog, input), catalog)
    const observed: string[] = []
    host.BattleEvent(
      m => {
        if (m.type === BattleMessageType.PetSwitch) observed.push(m.data.toPet)
        if (m.type === BattleMessageType.SkillUse && m.data.user === lead.id) observed.push('finish')
      },
      { showAll: true },
    )
    try {
      await host.ready()
      const pending = await host.waitForPendingDecision()
      await host.submitAction(pending.selections[0].find(a => a.type === 'use-skill')!)
      await host.waitForPendingDecision()
      expect(observed[0]).toBe(finisher ? 'finish' : reserve.id)
    } finally {
      await host.cleanup()
    }
  },
)

it.each([
  ['pet_temiti', 'skill_yuhua', 'skill_wuyixuan'],
  ['pet_fanerni', 'skill_wujinzhiyuan', 'skill_nianfeng'],
  ['pet_salaier', 'skill_shijianwane', 'skill_xiaomodunxie'],
])('prefers the signature opener for %s against a healthy opponent', async (species, first, other) => {
  const c = journey()
  c.run.themedTrainers = 2
  const leader = companion(species)
  leader.skills = [other, first]
  const encounter = { kind: 'leader' as const, id: species, enemies: [leader] }
  const input = battleInput(enterBattle(c, encounter).run, route)
  const host = new LocalBattleSystem(createHostBattle(catalog, input), catalog)
  const moves: string[] = []
  host.BattleEvent(
    m => {
      if (m.type === BattleMessageType.SkillUse && m.data.user === leader.id) moves.push(m.data.baseSkill)
    },
    { showAll: true },
  )
  try {
    await host.ready()
    const pending = await host.waitForPendingDecision()
    await host.submitAction(pending.selections[0].find(a => a.type === 'use-skill')!)
    await host.waitForPendingDecision()
    expect(moves).toEqual([first])
  } finally {
    await host.cleanup()
  }
})

it('keeps a usable opener across standard habitat forms and level breakpoints', () => {
  const { run } = journey()
  const pool = new Set(regions.flatMap(r => [...r.common, ...r.uncommon, ...r.leaders].map(s => s.species)))
  for (const species of pool) {
    const known = index.getSpecies(species).learnable_skills.filter(s => !s.hidden)
    for (const level of new Set([...known.map(s => s.level), 100])) {
      if (level < 1 || level > 100) continue
      const options = known.filter(s => s.level <= level).map(s => s.skill_id)
      const attack = (id: string) => {
        const skill = index.getSkill(id)
        return skill.power > 0 && skill.rage <= 20 && skill.target !== 'self'
      }
      if (!options.some(attack)) continue
      const stop = { kind: 'wild' as const, id: 'test', region: 'test', location: 'test', roster: [species], level }
      const [pet] = encounterFor(route, { ...run, themedTrainers: 2 }, stop).enemies
      expect(pet.skills.some(attack), species + ' ' + level).toBe(true)
      expect(fits(index, pet.skills) && pet.skills.every(id => options.includes(id))).toBe(true)
    }
  }
})

it.each([
  ['pet_safula', 'skill_huoyanpucong', 'skill_rongyanchongji'],
  ['pet_juchuimogu', 'skill_pofangyiji', 'skill_suishituji'],
  ['pet_xiaoemo', 'skill_emoqiyue', 'skill_diyuzhiyu'],
  ['pet_xiongji', 'skill_yuanqipaoxiao', 'skill_xiongdouquan'],
  ['pet_ailixisi', 'skill_guangwushentong', 'skill_guangyuandan'],
])('uses a setup and payoff from the ordinary event loadout for %s', async (species, opening, followup) => {
  const c = journey()
  c.run.themedTrainers = 2
  // A fully evolved defender lets both turns resolve without an early knockout.
  c.run.team[0].species = 'pet_dilante'
  const fight = encounterFor(route, c.run, {
    kind: 'trainer',
    id: 'event',
    region: 'sand',
    location: 'event',
    roster: [species],
    level: 60,
  })
  const foe = fight.enemies[0]
  expect(fits(index, foe.skills)).toBe(true)
  const host = new LocalBattleSystem(createHostBattle(catalog, battleInput(enterBattle(c, fight).run, route)), catalog)
  const skills: string[] = []
  const hits: (number | undefined)[] = []
  host.BattleEvent(
    m => {
      if (m.type === BattleMessageType.SkillUse && m.data.user === foe.id) skills.push(m.data.baseSkill)
      if (m.type === BattleMessageType.SkillUseEnd && m.data.user === foe.id) hits.push(m.data.landedHitCount)
    },
    { showAll: true },
  )
  try {
    await host.ready()
    for (let turn = 0; turn < 2; turn++) {
      const pending = await host.waitForPendingDecision()
      await host.submitAction(pending.selections[0].find(a => a.type === 'use-skill')!)
      await host.waitForPendingDecision()
    }
    expect(skills).toEqual([opening, followup])
    if (species === 'pet_xiaoemo') expect(hits[1]).toBe(4)
    if (species === 'pet_safula') expect(hits[1]).toBe(2)
  } finally {
    await host.cleanup()
  }
})
