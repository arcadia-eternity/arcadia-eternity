import { standardFusions } from '@arcadia-eternity/expedition-assets/battle/standard/fusions'
import { probabilityGems, resonanceGem } from '../src/standard/probability'
import { breaks, compileWorld } from '../src/world/registry'
import { expect, it, vi } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import {
  AddMarkContext,
  addMark,
  BattleStartPhase,
  changeRage,
  DamageContext,
  DamageType,
  dealDamage,
  EffectContext,
  EffectTrigger,
  RageContext,
  SwitchPetContext,
  SwitchPetPhase,
  TurnContext,
  UseSkillContext,
  SkillPhase,
  battlePolicies,
  chooseAction,
  createContentCatalog,
  GameRng,
} from '@arcadia-eternity/battle/engine'
import { createHostBattle, LocalBattleSystem } from '@arcadia-eternity/battle/host'
import {
  BattleMessageType,
  BattleStatus,
  trainingLimits,
  individualValueSpread,
  type baseMarkId,
} from '@arcadia-eternity/const'
import { createCatalog, createEffects } from '@arcadia-eternity/data-pack-base/effects'
import {
  createMember,
  effectiveIvs,
  experienceAt,
  fusionOptions,
  expeditionTeam,
  expeditionDisplay,
  internalPetMarks,
  addCapsules,
  canThrowCapsule,
  captureActionId,
  checkpointFor,
  collect,
  createHatchery,
  expeditionExtension as ext,
  journey,
  encounterRules,
  journeyBattleInput,
  launch,
  marketWindow,
  captureWindow,
  observeBattle,
  prepareExpedition,
  readCheckpoint,
  recordCapture,
  recallWindow,
  restore,
  roadWindow,
  selectExpedition,
  standardCampaign,
  starterOptions,
  type EventContext,
  type EventOption,
  type Family,
  type Journey,
  type WorldDefinition,
} from '../src'
import { discoverHeldItems } from '../src/profile/itemDiscoveries'
import { visitingMerchant } from '../src/rewards/counters'
import { guestReply } from '../src/standard/guestGifts'
import { revivalEmblem } from '../src/standard/growthEvents'
import { fishingLesson, guestStories } from '../src/standard/guestStories'
import { grantThunderGem } from '../src/standard/thunderDuel'
import { page as storyPage } from '../src/standard/series'
import { standardEvents } from '../src/standard/events'
import { identity } from '../src/run/party'
import { routeExits, exits } from '../src/world/schedule'
import { memberMaxHp } from '../src/run/member'
import { advanceMember, loadout } from '../src/world/roster'
import { adjustMoves } from '../src/world/slots'
import { openSlots, promisedMember, reserve } from '../src/world/contracts'
import { auditCampaign, config, data, groups, index } from './base'

const regions = ['grass', 'water', 'fire', 'ground', 'bug', 'wind']
const site = (species: string) => ({ species, location: species })
const world: WorldDefinition = {
  revision: 'stories',
  origins: ['grass'],
  regions: regions.map((id, i) => ({
    id,
    name: id,
    exits: i < 4 ? [regions[(i + 1) % 4]] : undefined,
    common: [site('pet_qilu')],
    uncommon: [site('pet_lanmiao')],
    leaders: [site('pet_buer')],
  })),
  invitations: [],
  growth: [],
  budget: 10,
  startLevel: 8,
  stories: [
    {
      id: 'satan',
      title: '七宗炼狱',
      hint: '裂隙',
      warning: '冥变',
      rare: [site('pet_leiyi'), site('pet_kaisa')],
      guards: ['pet_qilu'],
      guardCount: 1,
      guardSite: '回廊',
      final: site('pet_sadan'),
      moves: ['skill_mingwangmieshi'],
    },
  ],
  chapters: regions.map(() => ({ first: 10, last: 16, trainers: [6], challenge: 20 })),
  ending: [92, 94, 97, 100],
  training: { north: 2, south: 1, catchUpGap: 4, recovery: 0.3 },
}
const owner = { platform: 'lamp', account: 'stories' } as const
const catalog = createContentCatalog(ext.extend(data), ext.revision, ext.effects(createCatalog), ({ marks }) => ({
  nativeExports: createEffects({ sdk, marks, id: k => k }),
  actions: ext.actions,
  policies: ext.policies,
}))
const families: Family[] = config.families.map(f =>
  f.id === 'sadan' ? { ...f, finale: { required: ['dilan'], roster: ['xiuxiu'], minimum: 1 } } : f,
)
const content = prepareExpedition(
  expeditionIndex => {
    for (const { id, species } of groups as { id: string; species: string[] }[]) {
      if (families.some(f => f.id === id) || expeditionIndex.getSpecies(species[0]).battleOnly) continue
      const moves = [
        ...new Set(
          species.flatMap(k =>
            expeditionIndex
              .getSpecies(k)
              .learnable_skills.filter(s => s.hidden)
              .map(s => s.skill_id),
          ),
        ),
      ]
      families.push({
        id,
        starter: species[0],
        cost: 2,
        discounts: [],
        common: moves.slice(0, 2),
        rare: moves.slice(2, 3),
        trial: moves.slice(3),
        ...(['leiyi', 'kaisa'].includes(id) && { recruitFirst: true }),
      })
    }
    return {
      world,
      config: { ...config, families },
      groups,
      events: standardEvents(new Map()),
      fusions: standardFusions,
    }
  },
  data,
  index.revision,
  index.effectIds,
)
function event(id: string) {
  const e = content.events.find(e => e.id === id)
  if (!e) throw Error('Unknown event ' + id)
  return e
}
function sample(
  id: string,
  region: string,
  find: (s: Journey) => boolean = () => true,
  definition = event(id),
  prepare?: (c: Journey) => void,
) {
  const game = { ...content, events: [definition] }
  const campaign = standardCampaign(game, 'profile')
  const choice = starterOptions(game, campaign.profile, 'dilan').choice
  for (let i = 0; i < 160; i++) {
    const c = launch(game, campaign, 'events-' + i, [choice])
    c.run.path = regions.slice(0, regions.indexOf(region) + 1)
    c.run.team[0].level = 100
    c.run.modifiers.relics = { baton: 1 }
    c.profile = discoverHeldItems(c.profile, c.run)
    prepare?.(c)
    for (let offset = 2; offset <= 6; offset++) {
      c.run.wins = breaks[c.run.path.length - 1] + offset
      const window = roadWindow(game, c)
      if (!window.event) continue
      if (!find(c)) continue
      const reload = (j: Journey) =>
        journey(restore(game, owner, JSON.parse(JSON.stringify(checkpointFor(game, owner, 3, j)))).campaign)
      function choose(j: Journey, key: string, ids?: string[]) {
        const road = roadWindow(game, j)
        road.actions.execute(ids ? road.choose(key, ids) : road.choose(key))
        return reload(road.actions.checkpoint.state)
      }
      async function win(current: Journey, moves: string[] = []) {
        const battle = createHostBattle(catalog, journeyBattleInput(game, current))
        const system = new LocalBattleSystem(battle, catalog)
        const observer = observeBattle(game, current.run, system)
        try {
          await system.ready()
          for (let n = 0; n < 64; n++) {
            const actions = await system.waitForPendingDecision()
            if (battle.status === BattleStatus.Ended) break
            const action = moves[n]
              ? actions.selections[0].find(
                  a => a.type === 'use-skill' && battle.getSkillByID(a.skill).baseId === moves[n],
                )
              : chooseAction(battle.playerA, battlePolicies.offensive)
            if (!action) throw Error('Missing skill ' + moves[n])
            await system.submitAction(action)
          }
          expect(battle.status).toBe(BattleStatus.Ended)
          const won = reload((await observer.settle(current)).campaign)
          expect(won.run.wins).toBe(current.run.wins + 1)
          return won
        } finally {
          observer.dispose()
          await system.cleanup()
        }
      }
      async function travel(j: Journey) {
        const road = roadWindow(game, j)
        expect(road.event).toBeUndefined()
        road.actions.execute(road.proceed(road.offers[0].key))
        let result = await win(reload(road.actions.checkpoint.state))
        if (result.run.phase.kind === 'capture') {
          const capture = captureWindow(game, result)
          capture.actions.execute(capture.pass())
          result = reload(capture.actions.checkpoint.state)
        }
        const market = marketWindow(game, result)
        market.actions.execute(market.pass())
        return reload(market.actions.checkpoint.state)
      }
      return { c, game, choose, win, reload, travel }
    }
  }
  throw Error('No encounter in ' + id)
}

it('plays and restores 32 nested choices and rejects a 33rd branch', () => {
  const id = 'deep-story'
  function story(depth: number) {
    let option: EventOption = { key: 'end', label: '结束', apply: state => state }
    for (let n = depth; n > 0; n--) option = storyPage('next', '继续', String(n), [option])
    return { id, offer: () => ({ title: '旅途', text: '出发', options: [option] }) }
  }
  const { c, game, choose, reload } = sample(id, 'grass', undefined, story(32))
  let current = c
  for (let n = 0; n < 32; n++) current = choose(current, 'next')
  auditCampaign(game, current)
  expect(roadWindow(game, reload(current)).event?.text).toBe('32')
  expect(choose(current, 'end').run.eventPage).toBeUndefined()
  const page = current.run.eventPage!
  expect(() =>
    reload({ ...current, run: { ...current.run, eventPage: { ...page, path: [...page.path, 'next'] } } }),
  ).toThrow()
  expect(() => roadWindow({ ...game, events: [story(33)] }, c, id)).toThrow('Invalid event branch')
})

const limit = 'evolution-limit'

it('gates the experiment independently per stop, allows a forced preview and records a refusal once', () => {
  const { game, c, choose, reload } = sample(limit, 'grass')
  expect(roadWindow(game, reload(c)).event?.id).toBe(limit)
  const ordinary = { ...game, events: [{ ...event(limit), oneIn: undefined }] }
  const missed = Array.from({ length: 60 }, (_, i) => ({ ...c, run: { ...c.run, seed: 'skip-' + i } })).find(
    j => roadWindow(ordinary, j).event && !roadWindow(game, j).event,
  )!
  expect(roadWindow(game, missed, limit).event?.id).toBe(limit)
  expect(roadWindow(game, { ...c, run: { ...c.run, wins: breaks[1] } }, limit).event).toBeUndefined()
  const end = choose(c, 'decline')
  expect(end.run.team).toEqual(c.run.team)
  expect(end.run.seenEvents).toContain(limit)
  expect(roadWindow(game, { ...end, run: { ...end.run, wins: 5, visit: undefined } }, limit).event).toBeUndefined()
})

function runExperiment(
  { game, choose, reload }: ReturnType<typeof sample>,
  initial: Journey,
  i: number,
  path: string,
  title: string,
  power: string,
  ask: boolean,
) {
  const m = initial.run.team[i]
  let current = choose(initial, m.id)
  let name = m.name
  const prefixes: Record<string, string> = {
    light: '星光',
    shine: '星耀',
    star: '星魂',
    armor: '圣甲',
    complete: '完全体',
    king: '王',
    spirit: '圣灵',
    [path]: path,
    [power]: power,
    圣化: '圣化',
    冥化: '冥化',
  }
  const order: string[] = []
  for (;;) {
    const event = roadWindow(game, current).event!
    expect(event.cast).toEqual([m.species])
    expect(event.text).toContain(name)
    const keys = event.options.map(o => o.key)
    if (keys.includes('thanks')) break
    const key =
      (ask && keys.find(k => k === 'question' || k === 'finished')) ||
      keys.find(k => [path, title, power, 'continue'].includes(k)) ||
      keys[0]
    current = choose(current, key)
    if (key === 'question' || key === 'finished') {
      expect(roadWindow(game, current).event?.text).toContain(
        key === 'question' ? '那是普通的觉醒。' : '完全体只是这一进化阶段的完全体。',
      )
      continue
    }
    if (key === 'continue') continue
    order.push(key)
    if (key === 'evolve') name = '远古' + name
    else if (key === title) name += '·' + title
    else if (key === 'awaken') name += '·觉醒'
    else if (key === 'again') name += '·超'
    else name = prefixes[key] + '·' + name
  }
  expect(order[0]).toBe('evolve')
  expect(order.at(-1)).toBe('again')
  expect(order).toHaveLength(14)
  for (const chain of [
    [path, path === '神化' ? '圣化' : '冥化'],
    ['light', 'shine', 'star'],
    ['awaken', power],
    ['complete', 'king'],
  ])
    expect(order.filter(k => chain.includes(k))).toEqual(chain)
  expect(roadWindow(game, reload(current)).event?.text).toMatch(/至少有两周的时间不会被淘汰了！」$/)
  expect(current.run.team).toEqual(initial.run.team)
  return { result: current, order, name }
}

it('interleaves experiment steps by seed and keeps the same plan through questions and reloads', () => {
  const scenario = sample(limit, 'grass')
  const { c, game } = scenario
  const orders = new Set<string>()
  const suffixes = new Set<string>()
  for (let i = 0; i < 8; i++) {
    const start = { ...c, run: { ...c.run, seed: 'experiment-' + i } }
    const road = roadWindow(game, start, limit)
    road.actions.execute(road.choose('team'))
    const play = (ask: boolean) =>
      runExperiment(scenario, road.actions.checkpoint.state, 0, '魔化', '创世之帝', '神迹', ask)
    const { order, name } = play(true)
    expect(play(false)).toMatchObject({ order, name })
    orders.add(order.join('/'))
    suffixes.add(name.split('·').slice(-3).join('·'))
  }
  expect(orders.size).toBeGreaterThan(1)
  expect(suffixes.size).toBe(2)
})

it('replays the selected member and every experiment branch without applying intermediate rewards', () => {
  const scenario = sample(limit, 'grass')
  const { game, c, choose, reload } = scenario
  const campaign = standardCampaign(game, 'profile')
  const team = launch(
    game,
    campaign,
    'selection',
    ['dilan', 'xiuxiu'].map(id => starterOptions(game, campaign.profile, id).choice),
  ).run.team
  const start = reload({ ...c, run: { ...c.run, team } })
  expect(start.run.team[0].evolutionLimit).toBeUndefined()
  const select = choose(start, 'team')
  for (const [i, path] of ['神化', '魔化'].entries()) {
    for (const title of ['创世之帝', '混沌之皇', '万劫之尊', '永恒之主']) {
      for (const power of ['神迹', '神遁']) {
        const { result, name } = runExperiment(scenario, select, i, path, title, power, power === '神遁')
        const done = choose(result, 'thanks')
        expect(done.run.team[i]).toEqual({ ...start.run.team[i], name, evolutionLimit: true })
        expect(done.run.team[1 - i]).toEqual(start.run.team[1 - i])
        expect(done.profile.collection).toEqual(start.profile.collection)
        expect(done.run.eventPage).toBeUndefined()
        const after = roadWindow(game, done, limit)
        expect(after.actions.canExecute(after.choose('thanks'))).toBe(false)
      }
    }
  }
})

it('keeps the experiment through growth, host stat calculation, settlement and checkpoint audits', async () => {
  const scenario = sample(limit, 'grass')
  const { game, c, choose, reload, win } = scenario
  const m = c.run.team[0]
  m.ivs = { ...individualValueSpread(31), atk: 18 }
  m.name = '树·'.repeat(128)
  const { result } = runExperiment(scenario, choose(c, 'team'), 0, '魔化', '万劫之尊', '神迹', true)
  auditCampaign(game, result)
  const done = choose(result, 'thanks')
  const member = done.run.team[0]
  expect(member.name).toContain(m.name)
  const expected = { ...individualValueSpread(32), atk: 19 }
  expect(effectiveIvs(member)).toEqual(expected)
  const fruit = game.rewards.item('training.iv.supreme')
  const trained = fruit.apply(done, member.id + '/atk', game.rewards.benefits(done.run), game)
  expect(effectiveIvs(trained.run.team[0]).atk).toBe(32)
  expect(trained.profile.collection.dilan.best.atk).toBe(31)
  expect(fruit.targets(trained.run)).not.toContain(member.id + '/atk')
  const growth = {
    ...game,
    world: compileWorld(
      game.index,
      game.forSpecies,
      { ...world, growth: [{ from: 'pet_dilan', to: 'pet_didilan', level: 16 }] },
      game.world!.name,
    ),
  }
  const evolved = advanceMember(growth, { ...member, level: 15 }, experienceAt(16))
  const evolvedName = member.name.replace(m.name, growth.world.name('pet_didilan'))
  expect(evolvedName).not.toBe(member.name)
  expect(evolved).toMatchObject({ name: evolvedName, species: 'pet_didilan', level: 16, evolutionLimit: true })
  expect(effectiveIvs(evolved)).toEqual(expected)
  expect(advanceMember(growth, evolved, experienceAt(17)).name).toBe(evolvedName)
  const next = roadWindow(game, done)
  next.actions.execute(next.proceed(next.offers[0].key))
  const entered = reload(next.actions.checkpoint.state)
  const pet = createHostBattle(catalog, journeyBattleInput(game, entered)).playerA.team[0]
  expect(pet.name).toBe(member.name)
  expect(pet.ivs).toEqual(expected)
  expect(pet.stat.maxHp).toBe(memberMaxHp(game.index, member))
  expect(pet.stat.maxHp).toBe(memberMaxHp(game.index, m) + 1)
  const won = reload(await win(entered))
  expect(won.run.team[0]).toMatchObject({ name: member.name, evolutionLimit: true, ivs: m.ivs })
  expect(won.profile.collection.dilan.best).toEqual(c.profile.collection.dilan.best)
  auditCampaign(game, won)
  const fresh = launch(game, { ...won, run: null }, 'next-trip', [starterOptions(game, won.profile, 'dilan').choice])
  expect(fresh.run.team[0].name).not.toBe(member.name)
  expect(effectiveIvs(fresh.run.team[0])).toEqual(won.profile.collection.dilan.best)
})

it('varies the pursuit gap across seeds and repeats the same booking on reload', () => {
  const { c } = sample('grass-defense', 'grass')
  const draw = (seed: string) =>
    event('grass-defense')
      .offer({
        current: c,
        content,
        world: content.world!,
        region: 'grass',
        chapter: 0,
        camp: false,
        openSlots: [2, 3, 4, 6, 8],
        rng: new GameRng(seed),
      })!
      .options[0].contract!.stages.map(s => s.at)
  const gaps = new Set<number>()
  for (let i = 0; i < 64; i++) {
    const stages = draw(String(i))
    expect(draw(String(i))).toEqual(stages)
    expect(stages[0]).toBe(2)
    gaps.add(stages[1] - stages[0] - 1)
  }
  expect(gaps).toEqual(new Set([1, 3, 5]))
})

it('releases pursuit after saving the rescued partner and keeps a separately earned captain reward', async () => {
  const { c, game, choose, win, reload, travel } = sample(
    'grass-defense',
    'grass',
    c => openSlots(content.world!, c.run)[2] === c.run.wins + 2,
  )
  const start = choose(c, 'rescue')
  expect(start.run.contract?.stages.map(s => s.roster)).toEqual([['pet_zhongjiadujiao'], ['pet_qingfeng']])
  const saved = await win(start)
  expect(saved.run.phase).toMatchObject({ kind: 'recruit', target: { species: 'pet_fengyong' } })
  expect(saved.profile.collection.fengyong.captured).toBe(1)
  const join = captureWindow(game, saved)
  join.actions.execute(join.recruit('append'))
  const post = marketWindow(game, reload(join.actions.checkpoint.state))
  post.actions.execute(post.pass())
  let choice = reload(post.actions.checkpoint.state)
  const destination = start.run.contract!.stages[1].at
  expect(destination).toBeGreaterThan(c.run.wins + 1)
  while (choice.run.wins < destination) choice = await travel(choice)
  const decline = choose(choice, 'decline')
  expect(decline.run.contract).toBeUndefined()
  expect(decline.profile.collection.fengyong.captured).toBe(1)
  expect(decline.run.team.at(-1)?.species).toBe('pet_fengyong')
  const pursuit = await win(choose(choice, 'accept'))
  expect(pursuit.run.phase).toMatchObject({ kind: 'recruit', target: { species: 'pet_qingfeng' } })
  expect(pursuit.profile.collection.fengyong.captured).toBe(2)
  expect(pursuit.run.recruited).toEqual(['fengyong'])
  expect(reload(pursuit)).toEqual(pursuit)
})

it.each([
  ['water-source', 'water', 'mouth', 'pet_batu', 'pet_xiaoba'],
  ['water-source', 'water', 'upstream', 'pet_zidian', 'pet_azi'],
  ['thunder-rescue', 'bug', 'escape', 'pet_zhongjiadujiao', 'pet_dayandujiao'],
  ['ray', 'water', 'duel', 'pet_leiyi', 'pet_leiyi'],
  ['kaiser', 'fire', 'duel', 'pet_kaisa', 'pet_kaisa'],
  ['melody', 'fire', 'follow', 'pet_xiaoemo', 'pet_lilumu'],
])('replays %s in %s, branch %s, with the right opponent and reward', async (id, area, key, foe, recruit) => {
  const { c, choose, win } = sample(id, area)
  const start = choose(c, key)
  expect(start.run.phase).toMatchObject({
    kind: 'battle',
    encounter: { enemies: expect.arrayContaining([expect.objectContaining({ species: foe })]) },
  })
  const done = await win(start)
  expect(done.run.phase).toMatchObject({ kind: 'recruit', attempt: 0, target: { species: recruit } })
})

it.each([
  ['ray', 'water', 'pet_leiyi'],
  ['kaiser', 'fire', 'pet_kaisa'],
] as const)('requires winning the %s event before a finale recapture', async (id, area, species) => {
  const { c, game, choose, win, reload } = sample(id, area)
  const family = game.forSpecies(species)!
  function encounter(profile: Journey['profile']) {
    for (const wins of [56, 57]) {
      const end = addCapsules({ profile, attempts: c.attempts, run: { ...c.run, path: regions, wins } }, 'master')
      const road = roadWindow(game, end)
      if (road.offers[0].stop.roster[0] !== species) continue
      road.actions.execute(road.proceed(road.offers[0].key))
      return reload(road.actions.checkpoint.state)
    }
    throw Error('Missing finale opponent')
  }

  const first = encounter(c.profile)
  expect(first.run.phase.kind).toBe('battle')
  if (first.run.phase.kind !== 'battle') throw Error('Missing battle')
  const {
    enemies: [target],
    capture,
  } = first.run.phase.encounter
  if (!capture) throw Error('Missing finale capture parameters')
  expect(canThrowCapsule(game, first)).toBe(false)
  expect(journeyBattleInput(game, first).actions).toBeUndefined()
  expect(() => recordCapture(game, first, target, 1)).toThrow('Unknown partner')
  expect(() => recordCapture(game, first, target, 0)).toThrow('Missing event recruitment')
  const forged: Journey = {
    ...first,
    run: {
      ...first.run,
      wins: first.run.wins + 1,
      phase: { kind: 'capture', target, attempt: 0, ...capture },
    },
  }
  expect(() => auditCampaign(game, forged)).toThrow('Unavailable capture')

  expect(choose(c, 'pass').profile).toEqual(c.profile)
  const invited = choose(c, 'duel')
  expect(canThrowCapsule(game, invited)).toBe(false)
  expect(invited.profile.collection[family.id]).toBeUndefined()
  const won = await win(invited)
  expect(won.run.phase).toMatchObject({ kind: 'recruit', attempt: 0, target: { species } })
  expect(won.profile.collection[family.id].captured).toBe(1)

  const postBattle = captureWindow(game, reload({ ...forged, profile: won.profile }))
  postBattle.actions.execute(postBattle.throwBall('master'))
  expect(reload(postBattle.actions.checkpoint.state).profile.collection[family.id].captured).toBe(2)

  const repeat = encounter(won.profile)
  expect(repeat.run.phase).toEqual(first.run.phase)
  expect(canThrowCapsule(game, repeat)).toBe(true)
  const host = new LocalBattleSystem(createHostBattle(catalog, journeyBattleInput(game, repeat)), catalog)
  const observer = observeBattle(game, repeat.run, host)
  try {
    await host.ready()
    const decision = await host.waitForPendingDecision()
    const ball = decision.selections[0].find(
      action => action.type === 'action' && action.action === captureActionId && action.option === 'master',
    )
    if (!ball) throw Error('Missing master capsule')
    await host.submitAction(ball)
    const caught = reload((await observer.settle(repeat)).campaign)
    expect(caught.run.phase).toMatchObject({ kind: 'recruit', attempt: 1, target: { species } })
    expect(caught.run.capsules.master).toBe(0)
    expect(caught.profile.collection[family.id].captured).toBe(2)
  } finally {
    observer.dispose()
    await host.cleanup()
  }
})

it('keeps the event recruits out of raw, featured, and candy eggs', () => {
  const { c, game, reload } = sample('ray', 'water')
  const hatchery = createHatchery(game)
  const featured = Array.from({ length: 8 }, (_, day) => hatchery.banner(day))
  expect(new Set(featured)).toEqual(new Set(['lanmiao', 'maoguai']))
  const p = {
    ...c.profile,
    serial: 2,
    eggs: [
      { serial: 0, tier: 'legendary', source: 'moves', remaining: 1 },
      { serial: 1, tier: 'legendary', source: 'legendary', target: featured[0], remaining: 1 },
    ] satisfies Journey['profile']['eggs'],
  }
  const ready = reload({ ...c, profile: p }).profile
  const hatched = hatchery.victory(ready).hatched.map(pet => pet.family)
  expect(hatched).toHaveLength(2)
  expect(hatched.every(id => featured.includes(id))).toBe(true)
  for (const family of ['leiyi', 'kaisa']) {
    const pet = { family, nature: 'Hardy', ivs: c.run.team[0].ivs }
    expect(() => collect(game, p, pet, 'hatch')).toThrow('Family outside egg pools')
    const owned = collect(game, p, pet, 'capture')
    const funded = {
      ...owned,
      collection: { ...owned.collection, [family]: { ...owned.collection[family], candy: 10 } },
    }
    expect(() => hatchery.exchange.execute(funded, [family])).toThrow()
    for (const source of ['legendary', 'candy'] as const) {
      const wrong = { ...funded, eggs: [{ ...ready.eggs[1], target: family, source }] }
      expect(() => auditCampaign(game, { ...c, profile: wrong })).toThrow('Invalid egg target')
      expect(hatchery.victory(wrong)).toEqual({ profile: { ...wrong, wins: wrong.wins + 1 }, hatched: [] })
    }
  }
})

it('exchanges only a common relic for a pre-disclosed eligible move and restores once', () => {
  const { game, c, choose, reload } = sample('bazaar', 'ground')
  const offer = roadWindow(game, c).event!.options.find(o => o.key === 'swap-0')!
  expect(offer.skill).toBeTruthy()
  const paid = choose(c, offer.key)
  expect(paid.run.modifiers.relics).toEqual({})
  expect(Object.values(paid.run.team[0].gems).flat()).toEqual([offer.skill])
  expect(roadWindow(game, reload(paid)).event).toBeUndefined()
  expect(() => choose(paid, offer.key)).toThrow()
  expect(c.run.modifiers.relics).toEqual({ baton: 1 })
  c.run.modifiers.relics = { 'treasure-bowl': 1 }
  expect(roadWindow(game, c).event).toBeUndefined()
})

it('keeps the Phoenix Cup prize after declining the final and offers the promised recruit after victory', async () => {
  const { c, game, choose, win } = sample('garden', 'bug', s => {
    const road = roadWindow({ ...content, events: [event('garden')] }, s)
    road.actions.execute(road.choose('fruit'))
    return !!road.actions.checkpoint.state.run.contract
  })
  const prize = choose(c, 'fruit')
  expect(prize.run.wins).toBe(c.run.wins)
  expect(prize.run.team.at(-1)?.species).toBe('pet_bifu')
  expect(roadWindow(game, prize).event?.title).toBe('凤凰杯决赛')
  expect(choose(prize, 'decline').profile).toEqual(prize.profile)
  const final = await win(choose(prize, 'accept'))
  expect(final.run.phase).toMatchObject({ kind: 'recruit', target: { species: 'pet_fenni' } })
})

it('offers either a bounty egg or a recruit with a hidden move', async () => {
  const { c, choose, win } = sample('bounty', 'water')
  const hunt = choose(c, 'egg')
  const egg = await win(hunt)
  expect(egg.profile.eggs).toHaveLength(1)
  expect(egg.run.phase.kind).toBe('reward')
  const promise = choose(c, 'befriend')
  const recruit = await win(promise)
  const target = promise.run.contract!.stages[0]
  expect(target.roster).toEqual(hunt.run.contract!.stages[0].roster)
  expect(target.recruitHidden).toBeTruthy()
  expect(recruit.profile.eggs).toEqual([])
  expect(recruit.run.phase).toMatchObject({
    kind: 'recruit',
    target: { skills: expect.arrayContaining([target.recruitHidden]) },
  })
  const f = content.forSpecies(target.recruit!)!
  expect(recruit.profile.collection[f.id].hidden).toContain(target.recruitHidden)
})

it('offers one Twin Gate on a single open slot, only with two healthy members', () => {
  const { c } = sample('ingvar', 'grass')
  const gate = event('ingvar')
  const team = [c.run.team[0], healthyReserve(content, c), { ...c.run.team[0], id: identity('third') }]
  const seen = new Set<string>()
  for (const count of [1, 2, 3]) {
    c.run.team = team.map((m, i) => ({ ...m, hp: Number(i < count) }))
    for (let i = 0; i < 60; i++) {
      const ctx: EventContext = {
        current: c,
        content,
        region: 'grass',
        chapter: 0,
        camp: false,
        rng: new GameRng('gate' + i),
        openSlots: [c.run.wins],
        world: content.world!,
      }
      const gates = gate.offer(ctx)!.options.slice(0, 2)
      expect(gates[0].label).not.toBe(gates[1].label)
      expect(gates.filter(o => o.key === 'twins' || o.label === '竞技之门')).toHaveLength(count > 1 ? 1 : 0)
      expect(gates.some(o => o.key === 'twins')).toBe(
        count === 2 || (count === 3 && !gates.some(o => o.label === '竞技之门')),
      )
      for (const option of gates) {
        seen.add(option.label)
        if (option.key === 'twins') {
          const fight = option.next!.options.find(o => o.lineup)!
          expect(fight.lineup).toEqual({ limit: 2, starters: 2 })
          const living = c.run.team.filter(m => m.hp > 0)
          for (const first of living)
            for (const second of living) {
              if (first === second) continue
              const pair = [first.id, second.id]
              expect(fight.bookLineup!(pair).stages).toMatchObject([
                {
                  at: c.run.wins,
                  form: 'fixed',
                  roster: ['pet_kaluote', 'pet_kateluo'],
                  recruit: 'pet_kaluo',
                  twinGate: { pair, secondRecruit: 'pet_kate' },
                },
              ])
            }
        } else expect(option.contract!.stages).toHaveLength(1)
      }
    }
  }
  expect(seen).toEqual(new Set(['试炼之门', '勇士之门', '竞技之门', '英雄之门', '双子之门']))
})

// A one-shot, potion and nectar advance on different kinds of battle results.
const pendingEffects = { rally: true, fatigue: true, tailwind: true, 'potion.rage': 2, 'nectar.honey': 2 } as const
function withBattleEffects(c: Journey): Journey {
  const run = { ...c.run, modifiers: { ...c.run.modifiers, ...pendingEffects } }
  return { ...c, run, profile: discoverHeldItems(c.profile, run) }
}

function twinGate(full = false) {
  const game = { ...content, events: [event('ingvar')] }
  const sampleGate = sample('ingvar', 'grass', c => {
    const team = launch(
      game,
      standardCampaign(game, 'profile'),
      c.run.seed,
      ['dilan', 'xiuxiu', 'laao'].map(k => starterOptions(game, c.profile, k).choice),
    ).run.team
    c.run.team = team.map(m => ({ ...m, level: 100 }))
    c.run.lead = team[0].id
    c.run.team.push({ ...c.run.team[0], id: identity('fainted'), hp: 0 })
    if (full)
      while (c.run.team.length < 6) c.run.team.push({ ...c.run.team[0], id: identity('extra', c.run.team.length) })
    return !!roadWindow(game, c).event?.options.some(o => o.key === 'twins')
  })
  const { c, choose } = sampleGate
  const page = choose(c, 'twins')
  const road = roadWindow(game, page)
  const pair = [c.run.team[2].id, c.run.team[1].id]
  const option = road.event!.options.find(o => o.lineup)!
  return { ...sampleGate, page, road, pair, option }
}

it('binds both doubles slots to the selected members and rejects incomplete or tampered pairs', () => {
  const { c, game, page, road, pair, choose, option, reload } = twinGate()
  expect(road.event!.cast).toEqual(['pet_kaluote', 'pet_kateluo'])
  expect(choose(page, 'back')).toEqual(c)
  expect(road.actions.canExecute(road.proceed(road.offers[0].key))).toBe(false)
  for (const ids of [[pair[0]], [pair[0], pair[0]], [pair[1], c.run.team[3].id], [...pair, c.run.team[0].id]])
    expect(road.actions.canExecute(road.choose(option.key, ids))).toBe(false)
  const start = choose(page, option.key, pair)
  const input = journeyBattleInput(game, start)
  expect(input.options?.format).toBe('doubles')
  expect(input.alliedPet).toBeUndefined()
  expect(input.players[0]).toMatchObject({ team: pair.map(id => ({ id })) })
  expect(input.players[1]).toMatchObject({ team: [{ species: 'pet_kaluote' }, { species: 'pet_kateluo' }] })
  expect(Object.values(input.options?.opening?.players ?? {})).toMatchObject([{ activePet: pair[0] }])
  expect(canThrowCapsule(game, start)).toBe(false)
  expect(start.run.team).toEqual(c.run.team)
  expect(journeyBattleInput(game, reload(start))).toEqual(input)
  const unavailable = structuredClone(start)
  unavailable.run.team[2].hp = 0
  expect(() => auditCampaign(game, unavailable)).toThrow('Invalid Twin Gate challenge')
  start.run.contract!.stages[0].twinGate!.pair.reverse()
  expect(() => auditCampaign(game, start)).toThrow('Invalid event contract')
})

it.each([false, true])('wins a single Twin Gate match and resumes both recruitment decisions (full %s)', async full => {
  const { c, game, choose, reload, win, page, pair, option } = twinGate(full)
  const start = choose(withBattleEffects(page), option.key, pair)
  const won = await win(start)
  expect(won.run.modifiers).toEqual({ relics: page.run.modifiers.relics, 'potion.rage': 1, 'nectar.honey': 1 })
  expect(start.run.modifiers).toMatchObject(pendingEffects)
  expect(won.run.previousLead).toBe(pair[0])
  expect(Object.keys(won.run.statistics!.fighters!).sort()).toEqual([...pair].sort())
  expect(won.run.team.map(m => m.id)).toEqual(c.run.team.map(m => m.id))
  expect(won.run.phase).toMatchObject({ kind: 'recruit', target: { species: 'pet_kaluo' } })
  const first = captureWindow(game, won)
  const action = first.recruit(full ? 'keep' : 'append')
  first.actions.execute(action)
  const next = reload(first.actions.checkpoint.state)
  expect(next.run.phase).toMatchObject({ kind: 'recruit', target: { species: 'pet_kate' } })
  const second = captureWindow(game, next)
  expect(first.actions.canExecute(action)).toBe(false)
  expect(() => second.actions.replay(first.actions.records[0])).toThrow('Unexpected action window or sequence')
  second.actions.execute(second.recruit(full ? c.run.team[3].id : 'append'))
  const result = reload(second.actions.checkpoint.state)
  expect(result.run.phase.kind).toBe('reward')
  expect(result.run.wins).toBe(c.run.wins + 1)
  expect(result.run.modifiers).toEqual(won.run.modifiers)
  expect(result.profile.collection.kaluo.captured).toBe(1)
  expect(result.profile.collection.kate.captured).toBe(1)
  if (full) {
    expect(result.run.team[3].species).toBe('pet_kate')
    expect(result.run.team.some(m => m.species === 'pet_kaluo')).toBe(false)
  } else expect(result.run.team.slice(-2).map(m => m.species)).toEqual(['pet_kaluo', 'pet_kate'])
})

it('returns to the same route when the selected pair falls, even with a healthy reserve', async () => {
  const { game, page: selection, choose, option, reload, pair } = twinGate()
  const page = withBattleEffects(selection)
  for (const m of page.run.team)
    if (pair.includes(m.id)) {
      m.hp = 0.001
      m.level = 5
      m.skills = ['skill_jiasu']
    }
  const stop = roadWindow(game, page).offers[0].stop
  const start = choose(page, option.key, pair)
  const input = journeyBattleInput(game, start)
  expect(Object.values(input.options!.opening!.players!)[0].rage).toBe(65)
  expect(input.options!.opening!.pets![pair[0]].marks).toContainEqual({ baseId: 'expedition/tailwind' })
  const battle = createHostBattle(catalog, input)
  const system = new LocalBattleSystem(battle, catalog)
  const observer = observeBattle(game, start.run, system)
  try {
    await system.ready()
    for (let n = 0; n < 32; n++) {
      await system.waitForPendingDecision()
      if (battle.status === BattleStatus.Ended) break
      await system.submitAction(chooseAction(battle.playerA, battlePolicies.offensive))
    }
    expect(battle.playerA.team.map(m => m.currentHp)).toEqual([0, 0])
    const lost = reload((await observer.settle(start)).campaign)
    expect(lost.profile).toEqual(page.profile)
    expect(lost.run).toMatchObject({
      wins: page.run.wins,
      team: page.run.team,
      modifiers: pendingEffects,
      phase: { kind: 'road' },
    })
    expect(lost.run.previousLead).toBe(page.run.previousLead)
    expect(lost.run.contract).toBeUndefined()
    const next = roadWindow(game, lost)
    expect(next.event).toBeUndefined()
    expect(next.offers[0].stop).toEqual(stop)
    next.actions.execute(next.proceed(next.offers[0].key))
    expect(reload(next.actions.checkpoint.state).run.phase).toMatchObject({
      kind: 'battle',
      encounter: { kind: 'wild' },
    })
  } finally {
    observer.dispose()
    await system.cleanup()
  }
})

it('honors the second single invitation already booked in an old Twin Gate save', async () => {
  const { c, game, choose, reload, win } = sample('ingvar', 'grass', s => openSlots(content.world!, s.run).length >= 2)
  const [first, second] = openSlots(game.world!, c.run)
  const contract = reserve(c.run, 'ingvar', 'enter', {
    stages: [
      {
        at: first,
        title: '西贡 · 双子之门上',
        location: '双子之门上',
        roster: ['pet_kateluo'],
        recruit: 'pet_kate',
        detail: '卡特罗',
      },
      {
        at: second,
        title: '西贡 · 双子之门下',
        location: '双子之门下',
        roster: ['pet_kaluote'],
        recruit: 'pet_kaluo',
        detail: '卡罗特',
        optional: true,
      },
    ],
  })
  const saved = reload({
    ...c,
    run: { ...c.run, wins: second, contract, seenEvents: ['ingvar'], spentInvites: ['ingvar'] },
  })
  expect(choose(saved, 'decline').run.contract).toBeUndefined()
  const start = choose(saved, 'accept')
  expect(journeyBattleInput(game, start).options?.format).not.toBe('doubles')
  const won = await win(start)
  expect(won.run.phase).toMatchObject({ kind: 'recruit', target: { species: 'pet_kaluo' } })
  const capture = captureWindow(game, won)
  capture.actions.execute(capture.recruit('append'))
  expect(reload(capture.actions.checkpoint.state).run.phase.kind).toBe('reward')
})

it('checks actual skill use for the two-element egg challenge', async () => {
  const { c, choose, win } = sample('kirin', 'grass', s => {
    s.run.team[0].skills = ['skill_sashui', 'skill_paida']
    return true
  })
  const start = choose(c, 'awaken')
  const ordinary = await win(start, ['skill_paida'])
  expect(ordinary.run.phase.kind).toBe('reward')
  const matched = await win(start, ['skill_sashui', 'skill_paida'])
  expect(matched.run.phase).toMatchObject({ kind: 'recruit', target: { species: 'pet_yuandan' } })
})

it.each([
  ['phoenix-kitchen', 'fire', 'pet_loulan'],
  ['phoenix-fishing', 'water', 'pet_ruike'],
])('awards %s without a final', (id, region, guest) => {
  const { c, choose } = sample(id, region, s => {
    const road = roadWindow({ ...content, events: [event(id)] }, s)
    road.actions.execute(road.choose('fruit'))
    return !road.actions.checkpoint.state.run.contract
  })
  const after = choose(c, 'fruit')
  expect(after.run.team.at(-1)?.species).toBe(guest)
  expect(after.run.wins).toBe(c.run.wins + 1)
})

it('delivers the airfield letter directly or receives the forwarded postcard once after restore', () => {
  const regions = [...world.regions, { ...world.regions[0], id: 'fly' }]
  const game = prepareExpedition(
    {
      world: { ...world, origins: ['fly'], regions },
      config: { ...config, families },
      groups,
      events: [event('post'), event('postcard')],
    },
    data,
    index.revision,
    index.effectIds,
  )
  const campaign = standardCampaign(game, 'letter')
  const s = launch(game, campaign, 'airfield', [starterOptions(game, campaign.profile, 'dilan').choice])
  s.run.path = ['fly']
  const checkpoint = (c: Journey) =>
    journey(restore(game, owner, JSON.parse(JSON.stringify(checkpointFor(game, owner, 1, c)))).campaign)
  function choose(c: Journey, key: string) {
    const road = roadWindow(game, c)
    road.actions.execute(road.choose(key))
    return checkpoint(road.actions.checkpoint.state)
  }
  for (const wins of openSlots(game.world!, s.run, 1)) {
    s.run.wins = wins
    if (roadWindow(game, s).event?.id === 'post') break
  }
  expect(roadWindow(game, s).event?.id).toBe('post')
  expect(choose(s, 'clock').run.modifiers.scout).toBe(20)
  const sent = choose(s, 'post')
  expect(sent.run.wins).toBe(s.run.wins + 1)
  expect(sent.profile).toEqual(s.profile)
  const camp = checkpoint({ ...sent, run: { ...sent.run, wins: 10 } })
  expect(roadWindow(game, camp).event?.id).toBe('postcard')
  const booth = choose(camp, 'knock')
  expect(booth.run.wins).toBe(10)
  expect(booth.run.seenEvents).not.toContain('postcard')
  const ticket = choose(booth, 'letter-ticket')
  expect(ticket.profile.tickets.regular).toBe(camp.profile.tickets.regular + 1)
  expect(choose(booth, 'wind').run.modifiers.tailwind).toBe(true)
  expect(roadWindow(game, ticket).event).toBeUndefined()
  const read = choose(camp, 'read')
  expect(read.run.spentInvites).toContain('postcard')
  expect(roadWindow(game, read).event).toBeUndefined()
})

it('keeps the marked teammate across a save and grants the reply once without consuming a battle', () => {
  const { c } = sample('friendship', 'grass')
  const marked = { ...c, run: { ...c.run, friendship: { at: c.run.wins + 2, member: c.run.lead } } }
  expect(marked.run.friendship).toEqual({ at: c.run.wins + 2, member: c.run.lead })
  const game = { ...content, events: [event('friendship'), event('friendship-response')] }
  const checkpoint = (s: Journey) =>
    journey(restore(game, owner, JSON.parse(JSON.stringify(checkpointFor(game, owner, 1, s)))).campaign)
  const arrive = (wins: number) => roadWindow(game, checkpoint({ ...marked, run: { ...marked.run, wins } }))
  expect(arrive(c.run.wins + 1).event).toBeUndefined()
  const road = arrive(c.run.wins + 2)
  expect(road.event?.id).toBe('friendship-response')
  expect(road.event!.options.find(o => o.key === 'read')?.effort).toEqual({ member: c.run.lead, gains: { hp: 10 } })
  road.actions.execute(road.choose('read'))
  const complete = checkpoint(road.actions.checkpoint.state)
  expect(complete.run.wins).toBe(c.run.wins + 2)
  expect(complete.run.friendship).toBeUndefined()
  expect(complete.run.team[0].evs.hp).toBe(c.run.team[0].evs.hp + 10)
  expect(roadWindow(game, complete).event).toBeUndefined()
})

it('adds water to a grass fork without replacing either other destination', () => {
  const { c, choose, game } = sample('friendship', 'grass')
  const marked = choose(choose(c, 'green'), c.run.lead)
  const fork = {
    ...game.world!,
    region: () => ({ ...game.world!.region('grass'), exits: ['fire', 'ground', 'water'] }),
    viable: () => true,
  }
  const seed = Array.from({ length: 50 }, (_, i) => String(i)).find(
    seed => !exits(fork, seed, ['grass']).includes('water'),
  )!
  expect(seed).toBeDefined()
  const before = routeExits(fork, { ...c.run, seed }, ['grass'], false)
  expect(routeExits(fork, { ...marked.run, seed }, ['grass'], false)).toEqual([...before, 'water'])
})

it.each(['orange', 'green'])('carries %s pollen to the border and settles the reunion once', color => {
  const { c, choose, game } = sample('friendship', 'grass')
  const reserve = healthyReserve(game, c)
  c.run.team.push(reserve)
  const stat = color === 'green' ? 'spe' : 'hp'
  reserve.evs[stat] = trainingLimits.effort - 3
  const painting = choose(c, color)
  expect(roadWindow(game, painting).event!.options.find(o => o.key === reserve.id)?.effort).toEqual({
    member: reserve.id,
    gains: { [stat]: 3 },
  })
  const marked = choose(painting, reserve.id)
  expect(marked.run.team[1].evs[stat]).toBe(trainingLimits.effort)
  expect(marked.run.team[0].evs).toEqual(c.run.team[0].evs)
  expect(marked.run.friendship).toBeUndefined()
  const both = { ...game, events: [event('friendship'), event('friendship-reunion')] }
  marked.run.wins = 11
  expect(event('friendship-reunion').milestone!({ ...marked.run, path: ['grass', 'fire'] }, marked.profile)).toBe(false)
  marked.run.path = ['grass', 'water']
  const road = roadWindow(both, marked)
  expect(road.event?.text).toContain(color === 'green' ? '绿色' : '橙色')
  road.actions.execute(road.choose(color === 'green' ? 'secret' : 'meet'))
  const reload = (j: Journey) =>
    journey(restore(both, owner, JSON.parse(JSON.stringify(checkpointFor(both, owner, 1, j)))).campaign)
  const scene = reload(road.actions.checkpoint.state)
  for (const key of ['sunflower', 'cactus', 'pollen']) {
    const ending = roadWindow(both, scene)
    ending.actions.execute(ending.choose(key))
    const saved = reload(ending.actions.checkpoint.state)
    if (key === 'pollen') expect(saved.run.modifiers.relics['pollen-mark']).toBe(1)
    else expect(saved.run.team.at(-1)?.species).toBe(key === 'sunflower' ? 'pet_daidaokui' : 'pet_maimaidi')
    expect(roadWindow(both, saved).event).toBeUndefined()
  }
})

function healthyReserve(game: typeof content, state: Journey) {
  const campaign = standardCampaign(game, 'profile')
  return launch(game, campaign, `${state.run.seed}-reserve`, [starterOptions(game, campaign.profile, 'xiuxiu').choice])
    .run.team[0]
}

it.each([0, 0.25])('offers flower nectar at the chapter exit after reload with starting HP %s', hp => {
  const { c, choose } = sample('starlight', 'bug')
  c.run.team[0].hp = hp
  if (hp === 0) c.run.team.push(healthyReserve(content, c))
  const scene = choose(c, 'escort')
  expect(scene.profile.discoveries).toMatchObject([{ species: 'pet_xingxiaopiao' }])
  expect(scene.run.wins).toBe(c.run.wins + 1)
  const pollinated = choose(c, 'pollen')
  const game = { ...content, events: [event('starlight'), event('starlight-bloom')] }
  const checkpoint = (s: Journey) =>
    journey(restore(game, owner, JSON.parse(JSON.stringify(checkpointFor(game, owner, 1, s)))).campaign)
  expect(pollinated.profile).toEqual(c.profile)
  const camp = checkpoint({ ...pollinated, run: { ...pollinated.run, wins: 48 } })
  const road = roadWindow(game, camp)
  expect(road.event?.id).toBe('starlight-bloom')
  road.actions.execute(road.choose(c.run.lead))
  const healed = checkpoint(road.actions.checkpoint.state)
  expect(healed.run.team[0].hp).toBe(hp + 0.5)
  expect(healed.run.wins).toBe(48)
  expect(roadWindow(game, healed).event).toBeUndefined()
})

it.each([
  ['ice-mail', 'rescue', 'ice', 'ice-mail-arrival', 'ice'],
  ['traveller', 'travel', 'grass', 'traveller-arrival', 'traveller'],
] as const)('carries %s through a saved route choice and settles at most once', (id, key, target, arrival, kind) => {
  const areas = [
    { ...world.regions[0], id: 'water', exits: ['grass', 'ice', 'fire'] },
    { ...world.regions[0], id: 'grass', exits: ['ground'] },
    { ...world.regions[0], id: 'ice', exits: ['ground'] },
    { ...world.regions[0], id: 'fire', exits: ['ground'] },
    { ...world.regions[0], id: 'ground', exits: ['fire', 'grass'] },
    ...world.regions.slice(4),
  ]
  const game = prepareExpedition(
    {
      world: { ...world, origins: ['water'], regions: areas },
      config: { ...config, families },
      groups,
      events: [event(id), event(arrival)],
    },
    data,
    index.revision,
    index.effectIds,
  )
  const campaign = standardCampaign(game, 'route-errand')
  const c = launch(game, campaign, id, [starterOptions(game, campaign.profile, 'dilan').choice])
  c.run.path = ['water']
  c.run.team[0].hp = 0.5
  const reload = (state: Journey) =>
    journey(restore(game, owner, JSON.parse(JSON.stringify(checkpointFor(game, owner, 1, state)))).campaign)
  for (const at of openSlots(game.world!, c.run, 1)) {
    c.run.wins = at
    if (roadWindow(game, c).event?.id === id) break
  }
  const offer = roadWindow(game, c)
  expect(offer.event?.id).toBe(id)
  function choose(state: Journey, key: string) {
    const road = roadWindow(game, state)
    road.actions.execute(road.choose(key))
    return reload(road.actions.checkpoint.state)
  }
  function arrive(state: Journey, destination: string) {
    const road = roadWindow(game, reload({ ...state, run: { ...state.run, wins: 10 } }))
    road.actions.execute(road.proceed(road.offers.find(o => o.path.at(-1) === destination)!.key))
    const start = reload(road.actions.checkpoint.state)
    return reload({ ...start, run: { ...start.run, wins: 11, phase: { kind: 'road' } } })
  }
  if (id === 'ice-mail') {
    const pearl = choose(c, 'pearl')
    expect(pearl.run.routeErrand).toBeUndefined()
    expect(pearl.run.team[0].hp).toBe(0.5)
    const warm = choose(pearl, 'warm-' + c.run.lead)
    expect(warm.run.team[0].hp).toBe(1)
    expect(warm.run.routeErrand).toEqual({ kind: 'ice', chapter: 1 })
    const north = arrive(warm, 'ice')
    north.run.team[0].hp = 0.25
    expect(roadWindow(game, north).event?.id).not.toBe(arrival)
    const kept = arrive(choose(pearl, 'rescue'), 'ice')
    expect(choose(kept, 'guide').run.storyFlags).toContain('ice-guide')
  }
  if (id === 'traveller') {
    const inspect = roadWindow(game, c)
    inspect.actions.execute(inspect.choose('chart'))
    const page = reload(inspect.actions.checkpoint.state)
    expect(page.run.wins).toBe(c.run.wins)
    const chart = roadWindow(game, page)
    chart.actions.execute(chart.choose('copy'))
    const mapped = reload(chart.actions.checkpoint.state)
    expect(mapped.run.modifiers.scout).toBe(10)
    expect(mapped.run.routeErrand).toBeUndefined()
    expect(mapped.run.wins).toBe(c.run.wins + 1)
  }
  offer.actions.execute(offer.choose(key))
  const pending = reload(offer.actions.checkpoint.state)
  expect(pending.run.routeErrand).toEqual({ kind, chapter: 1 })
  const branch = roadWindow(game, reload({ ...pending, run: { ...pending.run, wins: 10 } }))
  expect(branch.offers.some(o => o.path.at(-1) !== target)).toBe(true)
  const chosen = branch.offers.find(o => o.path.at(-1) === target)!
  branch.actions.execute(branch.proceed(chosen.key))
  const battle = reload(branch.actions.checkpoint.state)
  const arrived = reload({ ...battle, run: { ...battle.run, wins: 11, phase: { kind: 'road' } } })
  if (kind === 'ice') {
    arrived.run.team[0].hp = 0
    arrived.run.team.push(healthyReserve(content, arrived))
  }
  if (kind === 'traveller') {
    const stall = choose(arrived, 'peddle')
    expect(stall.run.wins).toBe(arrived.run.wins)
    const sold = choose(stall, 'sell')
    expect(sold.run.coins).toBe(arrived.run.coins + 300)
    expect(sold.run.team).toEqual(arrived.run.team)
    expect(sold.profile.discoveries).toEqual(arrived.profile.discoveries)
    expect(roadWindow(game, sold).event).toBeUndefined()
    const gift = choose(stall, 'gift')
    expect(gift.profile.discoveries?.some(d => d.source.includes('阿宝亲手做的挂件'))).toBe(true)
    expect(gift.run.coins).toBe(arrived.run.coins)
    const detour = arrive(pending, branch.offers.find(o => o.path.at(-1) !== 'grass')!.path.at(-1)!)
    expect(roadWindow(game, detour).event?.options.map(o => o.key)).toEqual(['sell', 'ferry'])
    expect(choose(detour, 'sell').run.coins).toBe(detour.run.coins + 150)
    const ferry = choose(detour, 'ferry')
    expect(ferry.run.modifiers.tailwind).toBe(true)
    expect(ferry.run.coins).toBe(detour.run.coins)
  }
  const result = roadWindow(game, arrived)
  expect(result.event?.id).toBe(arrival)
  result.actions.execute(result.choose(kind === 'ice' ? arrived.run.lead : 'join'))
  const settled = reload(result.actions.checkpoint.state)
  if (kind === 'ice') expect(settled.run.team[0].hp).toBe(0.25)
  else expect(settled.run.team.at(-1)?.species).toBe('pet_abao')
  expect(roadWindow(game, settled).event).toBeUndefined()
})

it('opens the penitence memory once and preserves its story and reward across saves', () => {
  const { c, game, choose } = sample('satan-dawn', 'ground')
  const read = choose(c, 'read')
  expect(read.profile.tickets.plus).toBe(c.profile.tickets.plus + 1)
  expect(read.profile.discoveries).toEqual([{ species: 'pet_sadan', source: expect.stringContaining('忏悔魔芯') }])
  expect(read.run.wins).toBe(c.run.wins + 1)
  expect(roadWindow(game, read).event).toBeUndefined()
})

it('allows following the gems to recruit an Yite in place of a wild encounter', () => {
  const { c, choose } = sample('yite-trail', 'ground')
  const adopted = choose(c, 'adopt')
  expect(adopted.run.wins).toBe(c.run.wins + 1)
  expect(adopted.run.team.at(-1)?.species).toBe('pet_yite')
  expect(adopted.profile.collection.yite.captured).toBe(1)
})

it('offers the laboratory on the first visit without a flame contest record', () => {
  const { c, choose } = sample('yite-research', 'ground')
  expect(choose(c, 'adopt').run.team.at(-1)?.species).toBe('pet_yite')
})

it('offers only the selected directed families and stages gem rewards by chapter', () => {
  const { rewards } = content
  const gems = rewards.items.filter(d => d.gem)
  expect(new Set(gems.map(d => d.gem!.family))).toEqual(
    new Set([
      'force',
      'calibrate',
      'efficient',
      'reflux',
      'heavy',
      'haste',
      'steady',
      'salvo',
      'overload',
      'echo',
      'breakthrough',
      'spark',
      'starlight',
      'retry',
      'substitute',
      'imprint',
      'mark-retain',
    ]),
  )
  expect(gems.every(d => d.bind?.mode === 'choice')).toBe(true)
  expect(
    rewards.items
      .filter(d => d.partnerGem)
      .map(d => d.partnerGem!.id)
      .sort(),
  ).toEqual(['barrage', 'berserk', 'resolve', 'resonance', 'survival'])
  expect(rewards.items.some(d => d.id === 'resonator')).toBe(false)
  const { c } = sample('bazaar', 'ground')
  c.run.modifiers.relics.extension = 2
  c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
  const counts = Array.from({ length: 6 }, () => [0, 0, 0, 0])
  for (let i = 0; i < 12; i++) {
    c.run.seed = 'gem-roll-' + i
    for (let wins = 1; wins <= 56; wins++) {
      c.run.wins = wins
      const phase = marketWindow(content, c).actions.checkpoint.state.run.phase
      if (phase.kind !== 'reward' || !phase.offers) throw Error('missing offers')
      const board = phase.offers
      const stats = counts[[10, 20, 30, 40, 48, 56].findIndex(end => wins <= end)]
      for (const id of [...board.free, ...board.shelf]) {
        const item = rewards.item(id)
        if (item.category !== 'gem') continue
        expect(wins).toBeGreaterThan(item.partnerGem ? 30 : 20)
        if (item.gem) expect(board.choices?.[id]?.length).toBeGreaterThan(0)
        stats[(board.free.includes(id) ? 0 : 2) + Number(!!item.partnerGem)]++
      }
    }
  }
  expect(counts.slice(0, 2)).toEqual([
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ])
  expect(counts[2][2]).toBeGreaterThan(0)
  expect(counts[3][3]).toBeGreaterThan(0)
  expect(counts[2][0]).toBeGreaterThan(0)
  expect(counts[3][1]).toBeGreaterThan(0)
})

it('preserves the woven wreath until both teams accept the prize and books one final', () => {
  const { c, game, choose } = sample('garden', 'bug')
  const middle = choose(c, 'weave')
  expect(middle.run.wins).toBe(c.run.wins)
  expect(middle.run.seenEvents).toEqual(c.run.seenEvents)
  expect(middle.run.contract).toBeUndefined()
  const window = roadWindow(game, middle)
  expect(window.event?.text).toContain('站近点')
  expect(window.actions.canExecute(window.choose('fruit'))).toBe(false)
  const prize = choose(middle, 'share')
  expect(prize.run.eventPage).toBeUndefined()
  expect(prize.run.storyFlags).toContain('medal-garden')
  expect(prize.run.seenEvents).toEqual(['garden'])
  expect(roadWindow(game, prize).event?.title).toBe('凤凰杯决赛')
})

it('fixes the net result on reload and audits made-up page paths', () => {
  const { c, game, choose, reload } = sample('phoenix-fishing', 'water')
  const net = choose(c, 'net')
  expect(roadWindow(game, reload(net)).event).toEqual(roadWindow(game, net).event)
  expect(net.run.wins).toBe(c.run.wins)
  expect(() =>
    auditCampaign(game, { ...net, run: { ...net.run, eventPage: { ...net.run.eventPage!, path: ['rope'] } } }),
  ).toThrow()
  const key = roadWindow(game, net).event!.options[0].key
  const done = choose(net, key)
  expect(done.run.eventPage).toBeUndefined()
  expect(done.run.seenEvents).toEqual(['phoenix-fishing'])
  if (key === 'ticket') expect(done.profile.tickets.regular).toBe(c.profile.tickets.regular + 1)
  else expect(done.run.contract?.stages[0].recruit).toBe('pet_fenni')
})

it('splits the stone door loot only once across two restored pages and permits a wild challenge', () => {
  const { c, game, choose } = sample('stone-door', 'ground')
  const split = choose(c, 'align')
  const last = choose(split, 'pick-0')
  expect(last.run.modifiers.relics).toEqual(c.run.modifiers.relics)
  expect(last.run.wins).toBe(c.run.wins)
  const total = (j: Journey) => Object.values(j.run.modifiers.relics).reduce((a, b) => a + b, 0)
  const greedy = choose(last, 'greed-0')
  expect(total(greedy)).toBe(total(c) + 2)
  expect(greedy.run.modifiers.fatigue).toBe(true)
  expect(greedy.run.wins).toBe(c.run.wins + 1)
  expect(greedy.run.seenEvents).toEqual(['stone-door'])
  const returned = choose(withBattleEffects(last), 'return-0')
  expect(total(returned)).toBe(total(c) + 1)
  expect(returned.run.modifiers.fatigue).toBeUndefined()
  expect(returned.run.modifiers).toMatchObject({ rally: true, tailwind: true, 'potion.rage': 2, 'nectar.honey': 2 })
  const guide = choose(last, 'guide-0')
  expect(total(guide)).toBe(total(c) + 1)
  expect(guide.run.storyFlags).toContain('guide-favor')
  expect(roadWindow(game, guide).event).toBeUndefined()
  expect(choose(c, 'duel').run.phase).toMatchObject({
    kind: 'battle',
    encounter: { enemies: [{ species: 'pet_shajita' }] },
  })
})

it('uses the uniform to release the captive without repeating a fight', () => {
  const { c, choose } = sample('grass-defense', 'grass')
  const page = choose({ ...c, run: { ...c.run, storyFlags: ['uniform'] } }, 'free')
  expect(page.run.storyFlags).toContain('uniform')
  expect(page.run.wins).toBe(c.run.wins)
  const free = choose(page, 'free')
  expect(free.run.team.at(-1)?.species).toBe('pet_fengyong')
  expect(free.run.storyFlags).not.toContain('uniform')
  expect(free.run.phase.kind).toBe('road')
  expect(free.run.wins).toBe(c.run.wins + 1)
})

it('links a rescued bottle to the next ordinary water stop without spending a free extra turn', () => {
  const { c, game, choose } = sample('bottle', 'water', s => openSlots(content.world!, s.run)[1] === s.run.wins + 1)
  const after = choose(c, 'buoy')
  const linked = { ...game, events: [event('bottle'), event('phoenix-fishing')] }
  const road = roadWindow(linked, after)
  expect(road.event?.id).toBe('phoenix-fishing')
  expect(road.actions.canExecute(road.proceed(road.offers[0].key))).toBe(false)
  road.actions.execute(road.choose('rope'))
  expect(road.actions.checkpoint.state.run.storyFlags).toContain('medal-phoenix-fishing')
  expect(road.actions.checkpoint.state.run.contract?.stages[0].optional).toBe(true)
})

it('trades a real common relic for a legal kitchen upgrade and keeps it through the invitation', () => {
  const { c, game, choose } = sample(
    'phoenix-kitchen',
    'fire',
    s => !!roadWindow({ ...content, events: [event('phoenix-kitchen')] }, s).event?.options.some(o => o.key === 'cook'),
  )
  const choice = roadWindow(game, c).event!.options.find(o => o.key === 'cook')!
  expect(choice.skill).toBeTruthy()
  const next = choose(c, 'cook')
  expect(next.run.modifiers.relics.baton).toBeUndefined()
  expect(next.run.team[0].gems).not.toEqual(c.run.team[0].gems)
  expect(next.run.storyFlags).toContain('medal-phoenix-kitchen')
})

it.each([
  [0, 0, 0, 60, 60],
  [1, 0, 0, 90, 90],
  [1, 248, 210, 7, 45],
  [0, 247, 255, 8, 0],
])(
  'previews both garden fruits for the chosen teammate with %i amplifiers, %i attack and %i defense',
  (boost, atk, def, physical, special) => {
    const { c, game, choose, reload } = sample('garden', 'bug')
    if (boost) c.run.modifiers.relics['effort-amplifier'] = boost
    const lead = c.run.team[0]
    const reserve = { ...lead, id: identity('second'), evs: { ...lead.evs, atk, def } }
    c.run.team.push(reserve)
    const choices = roadWindow(game, reload(c)).event!.options.filter(o => o.effort)
    expect(choices.map(o => o.effort!.member)).toEqual([lead.id, reserve.id])
    expect(choices[1].effort!.gains).toEqual({ atk: physical, spa: special })
    const next = choose(c, choices[1].key)
    expect(next.run.team[0]).toEqual(lead)
    expect(next.run.team[1].evs).toEqual({ ...reserve.evs, atk: atk + physical, spa: special })
    expect(next.run.contract).toBeUndefined()
    expect(next.run.wins).toBe(c.run.wins + 1)
    expect(() => choose(next, choices[1].key)).toThrow()
  },
)

it('offers one capped furnace choice per available teammate and stat even with duplicate names', () => {
  const { c, game, choose } = sample('fire-kiln', 'fire')
  const lead = c.run.team[0]
  const reserve = { ...lead, id: identity('second'), evs: { ...lead.evs, atk: 255, spa: 252 } }
  c.run.team.push(reserve)
  const road = roadWindow(game, c)
  const choices = road.event!.options.filter(o => o.effort)
  expect(choices.map(o => o.effort)).toEqual([
    { member: lead.id, gains: { atk: 10 } },
    { member: lead.id, gains: { spa: 10 } },
    { member: reserve.id, gains: { spa: 3 } },
  ])
  expect(road.actions.canExecute(road.choose(reserve.id + '-atk'))).toBe(false)
  const next = choose(c, choices[2].key)
  expect(next.run.team[0]).toEqual(lead)
  expect(next.run.team[1].evs).toEqual({ ...reserve.evs, spa: 255 })
})

it.each([
  ['friendship', 'green'],
  ['friendship', 'orange'],
  ['wooden-bridge', 'race'],
])('returns from %s %s after a save without spending the encounter or granting effort', (id, branch) => {
  const { c, game, choose, reload } = sample(id, 'grass')
  const root = reload(c)
  const page = choose(root, branch)
  const options = roadWindow(game, page).event!.options
  expect(options.find(o => o.returnToRoot)).toBeDefined()
  const back = choose(page, options.find(o => o.returnToRoot)!.key)
  expect(back).toEqual(root)
  expect(roadWindow(game, back).event).toEqual(roadWindow(game, root).event)
  expect(choose(back, branch)).toEqual(page)
})

it('reveals the actual first enemy move on both convoy routes', () => {
  const { c, game, choose } = sample('water-source', 'water')
  const scouted = { ...c, run: { ...c.run, storyFlags: ['convoy'] } }
  const options = roadWindow(game, scouted).event!.options
  for (const key of ['mouth', 'upstream']) {
    const phase = choose(scouted, key).run.phase
    if (phase.kind !== 'battle') throw Error('Missing convoy fight')
    expect(options.find(o => o.key === key)?.skill).toBe(phase.encounter.enemies[0].skills[0])
  }
})

it('offers a laboratory scan without granting the guest or rerolling after restore', () => {
  const { c, choose } = sample('yite-research', 'ground')
  const chips = choose(c, 'chips')
  expect(chips.run.wins).toBe(c.run.wins)
  const end = choose(chips, 'log')
  expect(end.run.modifiers.scout).toBe(40)
  expect(end.run.team).toHaveLength(c.run.team.length)
  expect(end.run.wins).toBe(c.run.wins + 1)
})

it.each([
  ['fire-kiln', 'fire', undefined],
  ['forge', 'fire', undefined],
  ['friendship', 'grass', 'green'],
  ['friendship', 'grass', 'orange'],
  ['wooden-bridge', 'grass', 'race'],
])('can walk away from %s before applying a reward', (id, region, branch) => {
  const { c, choose } = sample(id, region)
  for (const start of branch ? [c, choose(c, branch)] : [c]) {
    const done = choose(start, 'pass')
    expect(done.run.team).toEqual(c.run.team)
    expect(done.profile).toEqual(c.profile)
    expect(done.run.storyFlags).toEqual(c.run.storyFlags)
    expect(done.run.eventPage).toBeUndefined()
    expect(done.run.seenEvents).toContain(id)
    expect(done.run.wins).toBe(c.run.wins + 1)
  }
})

it.each([
  ['fire-kiln', 'fire'],
  ['friendship', 'grass'],
  ['wooden-bridge', 'grass'],
  ['garden', 'bug'],
])('filters training at the total effort cap in %s', (id, region) => {
  const { c, game } = sample(id, region)
  const { effort, effortTotal } = trainingLimits
  c.run.team[0].evs = { hp: 0, atk: 0, def: effort, spa: 0, spd: effortTotal - effort, spe: 0 }
  const offer = roadWindow(game, c).event
  if (id === 'wooden-bridge') expect(offer?.options.map(o => o.key)).toEqual(['jog', 'pass'])
  else if (id === 'garden') expect(offer?.options.map(o => o.key)).toEqual(['weave', 'fruit'])
  else expect(offer).toBeUndefined()
})

it('lets a runner train instead of taking the bridge recruit', () => {
  const { c, choose, game } = sample('wooden-bridge', 'grass')
  c.run.team.push({ ...c.run.team[0], id: identity('fainted'), hp: 0 })
  const race = choose(c, 'race')
  const runner = c.run.team[0]
  expect(roadWindow(game, race).event!.options.flatMap(o => o.effort ?? [])).toEqual([
    { member: runner.id, gains: { spe: 20 } },
  ])
  const trained = choose(race, 'race-' + runner.id)
  expect(trained.run.team[0].evs.spe).toBe(runner.evs.spe + 20)
  expect(trained.run.team.slice(1)).toEqual(c.run.team.slice(1))
  expect(choose(c, 'jog').run.team.at(-1)?.species).toBe('pet_kadunjiujiu_171')
})

it('offers fire fishing only after learning to bait and keeps the souvenir route separate', () => {
  const { c } = sample('wooden-bridge', 'grass')
  const game = prepareExpedition(
    {
      config: { ...config, families },
      groups,
      world: {
        ...world,
        regions: world.regions.map(area =>
          area.id === 'fire' ? { ...area, common: [{ species: 'pet_qilu', location: '赤链山脉' }] } : area,
        ),
      },
      events: [fishingLesson, event('fire-bait'), event('fire-fishing')],
    },
    data,
    index.revision,
    index.effectIds,
  )
  const choose = (state: Journey, key: string) => {
    const road = roadWindow(game, state)
    road.actions.execute(road.choose(key))
    return journey(
      restore(game, owner, JSON.parse(JSON.stringify(checkpointFor(game, owner, 1, road.actions.checkpoint.state))))
        .campaign,
    )
  }
  const trained = choose(c, 'complete')
  const released = choose(c, 'release')
  expect(released.profile.discoveries).toEqual(c.profile.discoveries)
  function fire(j: Journey) {
    const state = {
      ...j,
      run: { ...j.run, path: ['grass', 'water', 'fire'], eventPace: { ...j.run.eventPace!, gap: 6 } },
    }
    for (let i = 22; i <= 26; i++) {
      state.run.wins = i
      if (roadWindow(game, state).event?.id === 'fire-bait') return state
    }
    throw Error('Missing fire bait')
  }
  expect(roadWindow(game, fire(released)).event?.options.some(o => o.key === 'pet_huohuazai')).toBe(false)
  const encounter = choose(fire(trained), 'pet_huohuazai')
  expect(encounter.run.phase).toMatchObject({ kind: 'battle', encounter: { enemies: [{ species: 'pet_huohuazai' }] } })
  expect(encounter.run.spentInvites).not.toContain('fire-fishing-bait')
  const bait = choose(fire(trained), 'take')
  const sent = choose(bait, 'send')
  expect(sent.profile.tickets.regular).toBe(bait.profile.tickets.regular + 1)
  expect(sent.profile.discoveries).toEqual(bait.profile.discoveries)
  expect(choose(bait, 'record').profile.discoveries?.some(d => d.species === 'pet_mika')).toBe(true)
})

it.each([
  ['psychic', '我画你猜', 'redraw'],
  ['shadow', '月下的骰子', 'roll'],
  ['ground', '爱上捉迷藏', 'wait'],
])('replays the %s guest choice on restore', (region, title, choice) => {
  const game = {
    ...content,
    events: [{ ...guestStories, offer: (ctx: EventContext) => guestStories.offer({ ...ctx, region }) }],
  }
  const campaign = standardCampaign(game, 'guests')
  const pick = starterOptions(game, campaign.profile, 'dilan').choice
  const results = new Set<string>()
  for (let i = 0; i < 160; i++) {
    const c = launch(game, campaign, 'guest-dialogue-' + i, [pick])
    c.run.path = ['grass']
    c.run.wins = openSlots(game.world!, c.run, 2)[0]
    const start = roadWindow(game, c, 'guest-stories')
    if (start.event?.title !== title) continue
    if (choice === 'redraw') {
      // Neither answer should hint at which one starts another dialogue.
      for (const answer of start.event.options.slice(0, 2)) expect(answer.detail).toBeUndefined()
    }
    start.actions.execute(start.choose(choice))
    const middle = start.actions.checkpoint.state
    const restored = journey(
      restore(game, owner, JSON.parse(JSON.stringify(checkpointFor(game, owner, 1, middle)))).campaign,
    )
    const next = roadWindow(game, restored)
    expect(next.event).toEqual(roadWindow(game, middle).event)
    expect(restored.run.wins).toBe(c.run.wins)
    const key = next.event!.options[0].key
    next.actions.execute(next.choose(key))
    const end = next.actions.checkpoint.state
    expect(end.run.seenEvents).toEqual([
      'guest/' + (choice === 'roll' ? 'pet_anyuetu' : choice === 'wait' ? 'pet_dudu' : 'pet_xiaoma'),
    ])
    if (choice === 'roll') {
      if (key === 'ticket') expect(end.profile.tickets.regular).toBe(c.profile.tickets.regular + 1)
      else expect(end.run).toMatchObject({ modifiers: { tailwind: true }, phase: { kind: 'battle' } })
    } else expect(end.run.team.at(-1)?.species).toBe(choice === 'wait' ? 'pet_dudu' : 'pet_xiaoma')
    results.add(key)
    if (choice !== 'roll' || results.size === 2) break
  }
  expect(results.size).toBe(choice === 'roll' ? 2 : 1)
})

it.each(['current', '7.14.3'])('keeps the %s guest dice when a different slot catches that guest', version => {
  const { game, c, choose } = guestVisit('shadow', '月下的骰子')
  const open = choose(c, 'roll')
  const expected = roadWindow(game, open).event
  const input = checkpointFor(game, owner, 1, open)
  if (version === '7.14.3') {
    input.revision = version
    input.campaign.run!.eventPage = {
      id: 'guest-stories',
      weightedGuests: true,
      campDreams: true,
      wins: open.run.wins,
      path: ['roll'],
    }
  }
  const original = structuredClone(input)
  const loaded = readCheckpoint(game, owner, input)
  expect(loaded.losses).toEqual([])
  expect(input).toEqual(original)
  const { campaign, parked } = selectExpedition(loaded.save, null)
  const other = launch(game, campaign, 'other', [starterOptions(game, campaign.profile, 'dilan').choice])
  const profile = collect(
    game,
    other.profile,
    { family: game.forSpecies('pet_anyuetu')!.id, nature: 'Hardy', ivs: individualValueSpread(12) },
    'capture',
  )
  const both = checkpointFor(game, owner, 2, { ...other, profile }, parked)
  const { save, losses } = readCheckpoint(game, owner, JSON.parse(JSON.stringify(both)))
  expect(losses).toEqual([])
  const selected = selectExpedition(save, open.run.serial)
  const resumed = journey(checkpointFor(game, owner, 3, selected.campaign, selected.parked).campaign)
  expect(roadWindow(game, resumed).event).toEqual(expected)
  expect(roadWindow(game, choose(resumed, 'again')).event).toEqual(roadWindow(game, choose(open, 'again')).event)
})

it('stakes the first die result only when rerolling and settles each pair once after restore', () => {
  const game = {
    ...content,
    events: [{ ...guestStories, offer: (ctx: EventContext) => guestStories.offer({ ...ctx, region: 'shadow' }) }],
  }
  const campaign = standardCampaign(game, 'dice')
  const pick = starterOptions(game, campaign.profile, 'dilan').choice
  const outcomes = new Set<string>()
  for (let i = 0; i < 160 && outcomes.size < 4; i++) {
    const c = launch(game, campaign, 'moon-dice-' + i, [pick])
    c.run.path = ['grass']
    c.run.wins = openSlots(game.world!, c.run, 2)[0]
    const start = roadWindow(game, c, 'guest-stories')
    if (start.event?.location !== '暗黑骰子星') continue
    expect(start.event.options.map(o => o.key)).toEqual(['pet_anyuetu', 'roll', 'pass'])
    start.actions.execute(start.choose('roll'))
    const first = roadWindow(game, start.actions.checkpoint.state)
    const stake = first.event!.options[0].key
    first.actions.execute(first.choose('again'))
    const pending = first.actions.checkpoint.state
    expect(pending.profile.tickets).toEqual(c.profile.tickets)
    expect(pending.run.wins).toBe(c.run.wins)
    const restored = journey(
      restore(game, owner, JSON.parse(JSON.stringify(checkpointFor(game, owner, 1, pending)))).campaign,
    )
    const second = roadWindow(game, restored)
    expect(second.event).toEqual(roadWindow(game, pending).event)
    const [result] = second.event!.options
    expect(second.event!.options).toHaveLength(1)
    second.actions.execute(second.choose(result.key))
    const end = second.actions.checkpoint.state
    expect(end.run.seenEvents).toEqual(['guest/pet_anyuetu'])
    expect(end.run.eventPage).toBeUndefined()
    if (result.key === 'pass') {
      expect(end.profile.tickets).toEqual(c.profile.tickets)
      expect(end.run.wins).toBe(c.run.wins + 1)
      expect(end.run.modifiers.tailwind).toBeFalsy()
    } else {
      expect(end.profile.tickets.regular).toBe(c.profile.tickets.regular + 1)
      expect(end.run).toMatchObject({ modifiers: { tailwind: true }, phase: { kind: 'battle' } })
    }
    outcomes.add(stake + '/' + result.key)
  }
  expect(outcomes).toEqual(
    new Set(['ticket/pass', 'ticket/pet_anyuetu', 'pet_anyuetu/pass', 'pet_anyuetu/pet_anyuetu']),
  )
})

async function observeDuel(game: typeof content, start: Journey, turns: number, survival = false) {
  const input = journeyBattleInput(game, start)
  const player = input.players[0] as { team: { id: string }[] }
  const lead = player.team[0]
  const battle = createHostBattle(catalog, {
    ...input,
    players: [
      {
        ...player,
        team: [{ ...lead, skills: ['skill_jiasu'], ...(!survival && { maxHp: 500000 }) }, ...player.team.slice(1)],
      },
      input.players[1],
    ],
  })
  const system = new LocalBattleSystem(battle, catalog)
  const moves: { turn: number; skill: string }[] = []
  const hits: number[] = []
  system.BattleEvent(
    m => {
      if (m.type === BattleMessageType.SkillUse && m.data.user === battle.playerB.activePet.id)
        moves.push({ turn: battle.currentTurn, skill: m.data.baseSkill })
      if (m.type === BattleMessageType.Damage && m.data.target === lead.id) hits.push(m.data.damage)
    },
    { showAll: true },
  )
  try {
    await system.ready()
    const opening = battle.playerB.currentRage
    for (let turn = 0; turn < turns; turn++) {
      const pending = await system.waitForPendingDecision()
      await system.submitAction(pending.selections[0].find(o => o.type === 'use-skill')!)
      await system.waitForPendingDecision()
    }
    return { opening, moves, hits, hp: battle.playerA.activePet.currentHp }
  } finally {
    await system.cleanup()
  }
}

async function observeRay(game: typeof content, start: Journey, turns: number, survival = false) {
  const { opening, moves, ...result } = await observeDuel(game, start, turns, survival)
  expect(opening).toBe(0)
  return { ...result, casts: moves.flatMap(({ turn, skill }) => (skill === 'skill_leishentianmingshan' ? [turn] : [])) }
}

it('builds rage for Kaiser’s finisher and follows up on the burn', async () => {
  const { c, choose, game } = sample('kaiser', 'fire')
  const moves = (await observeDuel(game, choose(c, 'duel'), 10)).moves.map(m => m.skill)
  expect(moves).toContain('skill_yandidezizun')
  expect(moves).toContain('skill_yandihuangyanshan')
  expect(moves[moves.indexOf('skill_yandihuangyanshan') + 1]).toBe('skill_feihongjiaoyanzhen')
})

it('binds the duel to the event definition independently of its id', async () => {
  const renamed = { ...event('ray'), id: 'custom-duel' }
  const { c, choose, game } = sample(renamed.id, 'water', undefined, renamed)
  const start = choose(c, 'duel')
  expect((await observeRay(game, start, 4)).casts).toEqual([1, 4])
  expect(encounterRules(game, start.run)?.overlay?.skill).toBe('skill_leishentianmingshan')
  const ordinary = sample('ray', 'water', undefined, { ...event('ray'), battle: undefined })
  const plain = ordinary.choose(ordinary.c, 'duel')
  expect(encounterRules(ordinary.game, plain.run)).toEqual({ policy: 'offensive' })
  expect(Object.values(journeyBattleInput(ordinary.game, plain).controllers ?? {})).toEqual(['offensive'])
})

it('casts on turns one and four in the challenge and leaves ordinary Ray unchanged', async () => {
  const { c, choose, game } = sample('ray', 'water')
  const start = choose(c, 'duel')
  const { casts, hits } = await observeRay(game, start, 4)
  expect(casts).toEqual([1, 4])
  expect(hits.filter(d => d === 99999)).toHaveLength(2)
  const normal = journeyBattleInput(game, { ...start, run: { ...start.run, contract: undefined } })
  expect(Object.values(normal.controllers ?? {})).toEqual(['offensive'])
  expect(normal.options?.opening?.players?.[(normal.players[1] as { id: string }).id]?.rage).toBeUndefined()
})
it.each([1, 3])('respects the %i-turn flash interval when committing against a replacement', async interval => {
  const { c, choose, game } = sample('ray', 'water')
  c.run.team.push(healthyReserve(game, c))
  const start = choose(c, 'duel')
  const input = journeyBattleInput(game, start)
  if (start.run.phase.kind !== 'battle') throw Error('Missing duel')
  const ray = start.run.phase.encounter.enemies[0]
  const marks = input.options!.opening!.pets![ray.id].marks!
  marks.find(m => m.baseId === 'expedition/thunder-duel')!.stack = interval
  const battle = createHostBattle(catalog, { ...input, options: { ...input.options, simultaneousSwitchSkills: true } })
  const system = new LocalBattleSystem(battle, catalog)
  const moves: string[] = []
  system.BattleEvent(m => {
    if (m.type === BattleMessageType.SkillUse && m.data.user === ray.id) moves.push(m.data.baseSkill)
  })
  try {
    await system.ready()
    const opening = await system.waitForPendingDecision()
    await system.submitAction(opening.selections[0].find(a => a.type === 'use-skill')!)
    const pending = await system.waitForPendingDecision()
    const locked = battle.playerB.selection
    if (locked?.type !== 'switch-skill' || !locked.skill) throw Error('Missing joint decision')
    const move = battle.getSkillByID(locked.skill).baseId
    expect(move === 'skill_leishentianmingshan').toBe(interval === 1)
    await system.submitAction(pending.selections[0].find(a => a.type === 'switch-skill')!)
    await system.waitForPendingDecision()
    expect(moves).toEqual(['skill_leishentianmingshan', move])
  } finally {
    await system.cleanup()
  }
})

it('hits Ground for 99999 with the scripted flash while still allowing survival', async () => {
  const { c, choose, game } = sample('ray', 'water')
  const start = choose(c, 'duel')
  const lead = start.run.team[0]
  lead.emblem = undefined
  for (const [species, damage] of [
    ['pet_aika', 99999],
    ['pet_niuniu', 49999],
    ['pet_gexike', 89999],
  ] as const) {
    const pet = index.getSpecies(species)
    expect(pet.element).toBe('Ground')
    lead.species = species
    lead.ability = pet.ability[0]
    expect((await observeRay(game, start, 1)).hits).toEqual([damage])
  }
  lead.partnerGems = { survival: 1 }
  expect((await observeRay(game, start, 1, true)).hp).toBe(1)
})

it('lets survival intercept the opening thunder flash', async () => {
  const { c, choose, game } = sample('ray', 'water')
  const start = choose(c, 'duel')
  start.run.team[0].partnerGems = { survival: 1 }
  expect(await observeRay(game, start, 1, true)).toMatchObject({ casts: [1], hp: 1 })
})

it.each([
  ['ray', 'water', 'duel'],
  ['ray', 'water', 'rush'],
  ['kaiser', 'fire', 'duel'],
  ['kaiser', 'fire', 'lead'],
])('returns to the same road slot after losing %s via %s (%s)', async (id, region, choice) => {
  const { c, game, choose, reload } = sample(id, region)
  c.run.team[0].hp = 0.5
  c.run.modifiers.rally = true
  if (choice === 'lead') c.run.team.push(healthyReserve(game, c))
  const start = choose(c, choice === 'lead' ? 'lead-' + c.run.team[1].id : choice)
  const battle = createHostBattle(catalog, journeyBattleInput(game, start))
  const system = new LocalBattleSystem(battle, catalog)
  const observer = observeBattle(game, start.run, system)
  try {
    await system.ready()
    const pending = await system.waitForPendingDecision()
    if (id === 'ray') await system.submitAction(pending.selections[0].find(a => a.type === 'use-skill')!)
    else await system.submitAction({ type: 'surrender', player: battle.playerA.id })
    const lost = reload((await observer.settle(start)).campaign)
    expect(lost.profile).toEqual(start.profile)
    expect(lost.run.team).toEqual(start.run.team)
    expect(lost.run.modifiers).toEqual(c.run.modifiers)
    expect(lost.run.wins).toBe(c.run.wins)
    expect(lost.run.phase.kind).toBe('road')
    expect(lost.run.contract).toBeUndefined()
    const road = roadWindow(game, lost)
    expect(road.event).toBeUndefined()
    expect(road.offers.length).toBeGreaterThan(0)
  } finally {
    observer.dispose()
    await system.cleanup()
  }
})

it('trades opening rage for one battle of speed against Ray', async () => {
  const { c, choose, win } = sample('ray', 'water')
  const rush = choose(c, 'rush')
  expect(rush.run.modifiers).toMatchObject({ tailwind: true, fatigue: true })
  const done = await win(rush)
  expect(done.run.modifiers.tailwind).toBeUndefined()
  expect(done.run.modifiers.fatigue).toBeUndefined()
})

it('pays Kaiser’s extra ticket only for the named opener', async () => {
  const { c, choose, win, game } = sample('kaiser', 'fire')
  const campaign = standardCampaign(game, 'profile')
  const team = launch(
    game,
    campaign,
    c.run.seed,
    ['xiuxiu', 'dilan'].map(k => starterOptions(game, campaign.profile, k).choice),
  ).run.team
  c.run.team = team.map(m => ({ ...m, level: 100 }))
  c.run.lead = team[0].id
  c.profile = discoverHeldItems(c.profile, c.run)
  const start = choose(c, 'lead-' + team[1].id)
  expect(start.run.lead).toBe(team[1].id)
  const done = await win(start)
  expect(done.profile.tickets.regular).toBe(c.profile.tickets.regular + 1)
  expect((await win(choose(c, 'duel'))).profile.tickets.regular).toBe(c.profile.tickets.regular)
})

it('takes the shadow route instead of a premium ticket', () => {
  const { c, choose } = sample('satan-dawn', 'ground')
  const result = choose(c, 'shadow')
  expect(result.run.modifiers).toMatchObject({ scout: 40, rally: true })
  expect(result.profile.tickets.plus).toBe(c.profile.tickets.plus)
  expect(result.profile.discoveries?.[0].species).toBe('pet_sadan')
})

it('spends the ore on exactly one immediate modification or keeps it for the second forge', () => {
  const { c, choose, game } = sample('imperial-blade', 'fire')
  const rough = roadWindow(game, c).event!.options.find(o => o.key === 'rough')!
  const made = choose(c, 'rough')
  expect(made.run.team).not.toEqual(c.run.team)
  expect(rough.skill).toBeTruthy()
  expect(made.run.spentInvites).not.toContain('imperial-blade-ore/ground')
  const saved = choose(c, 'take')
  expect(saved.run.team).toEqual(c.run.team)
  expect(saved.run.spentInvites).toContain('imperial-blade-ore/ground')
})

function clueContext(region: string): EventContext {
  const { c } = sample('kaiser', 'fire')
  c.run.contracts = 1
  c.run.team[0].hp = 0.25
  return {
    current: c,
    content,
    region,
    chapter: 2,
    camp: false,
    rng: new GameRng('trace-' + region),
    openSlots: [0, 1, 2, 4].map(n => c.run.wins + n),
    world: {
      ...content.world!,
      region: () => ({ ...content.world!.region('fire'), id: region, trial: site('pet_buer') }),
    },
  }
}

it('uses the fire move of a conscious teammate or the rescued guide to spare the heat source', () => {
  const ctx = clueContext('ice')
  const { current } = ctx
  const member = current.run.team[0]
  const thaw = () => event('trace-ice').offer(ctx)!.options[0].apply(current).run.team[0].hp
  expect(thaw()).toBe(0.25)
  const moves = member.skills
  member.skills = ['skill_huohai']
  expect(thaw()).toBe(0.5)
  member.hp = 0
  expect(thaw()).toBe(0)
  member.skills = moves
  current.run.routeErrand = { kind: 'ice', chapter: 2 }
  current.run.wins = 21
  const arrival = event('ice-mail-arrival')
  expect(arrival.offer({ ...ctx, region: 'fire' })!.options.some(o => o.key === 'guide')).toBe(false)
  ctx.current = arrival
    .offer(ctx)!
    .options.find(o => o.key === 'guide')!
    .apply(current)
  expect(ctx.current.run.modifiers.scout).toBe(30)
  expect(event('trace-ice').offer(ctx)!.options[0].apply(ctx.current).run.team[0].hp).toBe(0.25)
})

it('offers a partial fruit with an opening cost and a distinct spring invitation', () => {
  const ctx = clueContext('water')
  const { options, speaker } = event('trace-water').offer(ctx)!
  expect(speaker).toBeUndefined()
  const wade = options.find(o => o.key === 'wade')!
  expect(wade.apply(ctx.current).run).toMatchObject({ modifiers: { fatigue: true }, team: [{ hp: 0.5 }] })
  expect(wade.contract!.stages[0].detail).toContain('水还没退')
  expect(options[0].apply(ctx.current).run.team[0].hp).toBe(0.25)
  expect(options[1].apply(ctx.current).run.team[0].hp).toBe(0.75)
})

it.each(['bug', 'sand'])('only delays the %s trial to an available later battle', region => {
  const ctx = clueContext(region)
  function delayed(slots: number[]) {
    const options = event('trace-' + region).offer({ ...ctx, openSlots: slots })!.options
    return region === 'bug'
      ? options.find(o => o.key === 'reflect')
      : options.find(o => o.key === 'diary')?.next?.options.find(o => o.key === 'late')
  }
  const choice = delayed(ctx.openSlots)!
  expect(choice.contract!.stages[0]).toMatchObject({
    at: ctx.openSlots[region === 'bug' ? 3 : 2],
    optional: true,
    challenge: true,
  })
  expect(choice.detail).toContain('全队倒下则结束远征')
  expect(delayed(ctx.openSlots.slice(0, region === 'bug' ? 3 : 2))).toBeUndefined()
  if (region === 'bug') expect(choice.apply(ctx.current).run.modifiers.tailwind).toBe(true)
})

it('lets the guide combine scouting with the moon map instead of copying the tracks', () => {
  const ctx = clueContext('ground')
  const offer = () => event('trace-ground').offer(ctx)!.options
  const copy = offer().find(o => o.key === 'copy')!
  expect(copy.contract).toBeUndefined()
  expect(copy.apply(ctx.current).run.modifiers.scout).toBe(30)
  ctx.current.run.storyFlags = ['guide-favor']
  expect(offer().some(o => o.key === 'copy')).toBe(false)
  expect(offer()[0].apply(ctx.current).run.modifiers.scout).toBe(30)
})

it('can spend the reply on the injured writer instead of earning effort', () => {
  const { c } = sample('friendship', 'grass')
  const marked = { ...c, run: { ...c.run, friendship: { at: c.run.wins + 2, member: c.run.lead } } }
  marked.run.wins = marked.run.friendship!.at
  marked.run.team[0].hp = 0.2
  const game = { ...content, events: [event('friendship'), event('friendship-response')] }
  const road = roadWindow(game, marked)
  road.actions.execute(road.choose('pollen'))
  const result = road.actions.checkpoint.state
  expect(result.run.team[0].hp).toBe(0.7)
  expect(result.run.team[0].evs).toEqual(c.run.team[0].evs)
  expect(result.run.friendship).toBeUndefined()
})

function guestVisit(region: string, title: string, pair = false, base = content) {
  const game = {
    ...base,
    events: [guestReply, { ...guestStories, offer: (ctx: EventContext) => guestStories.offer({ ...ctx, region }) }],
  }
  const campaign = standardCampaign(game, 'guests')
  const picks = (pair ? ['dilan', 'xiuxiu'] : ['dilan']).map(k => starterOptions(game, campaign.profile, k).choice)
  for (let i = 0; i < 160; i++) {
    const c = launch(game, campaign, 'guest-route-' + i, picks)
    c.run.path = ['grass']
    c.run.wins = openSlots(game.world!, c.run, 2)[0]
    if (openSlots(game.world!, c.run).length < 4) continue
    if (roadWindow(game, c, 'guest-stories').event?.title !== title) continue
    function choose(state: Journey, key: string) {
      const road = roadWindow(game, state, state === c ? 'guest-stories' : undefined)
      road.actions.execute(road.choose(key))
      return journey(
        restore(game, owner, JSON.parse(JSON.stringify(checkpointFor(game, owner, 1, road.actions.checkpoint.state))))
          .campaign,
      )
    }
    return { game, c, choose }
  }
  throw Error('Missing guest: ' + title)
}

it.each(['shelter', 'kitchen'])('keeps %s in the same draw and offers a ticket only at full health', id => {
  const { game, c, choose } = sample(id, 'grass')
  c.run.team.push(healthyReserve(game, c))
  const full = roadWindow(game, c).event!
  expect(full.id).toBe(id)
  expect(full.options.map(o => o.key)).toEqual(id === 'kitchen' ? ['salad', 'cake', 'ticket'] : ['ticket'])
  const paid = choose(c, 'ticket')
  expect(paid.profile.tickets.regular).toBe(c.profile.tickets.regular + 1)
  expect(paid.run.coins).toBe(c.run.coins)
  expect(paid.run.team).toEqual(c.run.team)
  expect(paid.run.wins).toBe(c.run.wins + 1)
  expect(paid.run.seenEvents).toContain(id)
  for (const hp of [0.5, 0]) {
    const hurt = structuredClone(c)
    hurt.run.team[0].hp = hp
    const road = roadWindow(game, hurt)
    expect(road.event?.id).toBe(id)
    expect(road.actions.canExecute(road.choose('ticket'))).toBe(false)
    const healed = choose(hurt, 'heal-' + hurt.run.team[0].id)
    expect(healed.run.team[0].hp).toBe(1)
    expect(healed.profile.tickets).toEqual(hurt.profile.tickets)
  }
})

it('records the individual guest after passing, then offers another story from the same region', () => {
  const { game, c, choose } = guestVisit('ground', '大胃王复出')
  const after = choose(c, 'pass')
  expect(after.run.seenEvents).toEqual(['guest/pet_mimi'])
  expect(after.run.eventPace).toEqual({ gap: 0, history: ['guest'] })
  const [next] = openSlots(game.world!, after.run)
  const at = { ...after, run: { ...after.run, wins: next } }
  const cooling = roadWindow(game, at)
  expect(cooling.event).toBeUndefined()
  const other = roadWindow(game, at, 'guest-stories').event
  expect(other?.id).toBe('guest-stories')
  expect(other?.title).not.toBe('大胃王复出')
  cooling.actions.execute(cooling.proceed(cooling.offers[0].key))
  expect(cooling.actions.checkpoint.state.run.eventPace).toEqual({ gap: 1, history: ['guest'] })
})

it('offers capsule practice without a guaranteed recruit', () => {
  const { c, choose } = guestVisit('ground', '精灵胶囊')
  const practice = choose(c, 'practice')
  expect(practice.run.capsules.regular).toBe(c.run.capsules.regular + 2)
  expect(practice.run.contract!.stages[0].wild).toBe(true)
  expect(practice.run.phase).toMatchObject({ kind: 'battle', encounter: { enemies: [{ species: 'pet_jiujiu' }] } })
  expect(choose(c, 'pet_jiujiu').run.contract!.stages[0].wild).toBeUndefined()
})

it.each([27, 28, 80])('uses the battle level for barrier defense at level %i across restore', level => {
  const route = {
    ...world,
    growth: [
      { from: 'pet_haixiaokui', to: 'pet_haikui', level: 28 },
      { from: 'pet_jiujiu', to: 'pet_weiniqiujiu', level: 18 },
      { from: 'pet_pangpang', to: 'pet_pangpangtuo', level: 29 },
      { from: 'pet_lulu', to: 'pet_luboli', level: 21 },
      { from: 'pet_luboli', to: 'pet_lubohali', level: 41 },
    ],
    chapters: world.chapters.map(c => ({ ...c, first: level, last: level, challenge: level })),
  }
  const game = prepareExpedition(
    { world: route, config: { ...config, families }, groups, events: standardEvents(new Map()) },
    data,
    index.revision,
    index.effectIds,
  )
  const defense = guestVisit('water', '水脉守卫战', false, game)
  const { run } = defense.choose(defense.c, 'guard')
  expect(run.phase).toMatchObject({
    kind: 'battle',
    encounter: {
      ally: { species: 'pet_naiputulong', level },
      enemies: [
        { species: 'pet_haikui', level },
        { species: level < 28 ? 'pet_haixiaokui' : 'pet_haikui', level },
      ],
      escortTurns: 3,
    },
  })
  expect(run.contract).toBeUndefined()
  expect(game.world!.grow('pet_lulu', level)).toBe(level >= 41 ? 'pet_lubohali' : 'pet_luboli')
  const hunt = guestVisit('ground', '酒鬼胖胖', false, game)
  const caught = hunt.choose(hunt.c, 'pet_pangpang').run
  const species = level >= 29 ? 'pet_pangpangtuo' : 'pet_pangpang'
  const skills = loadout(game.index, species, level)
  expect(caught.phase).toMatchObject({ encounter: { enemies: [{ species, skills }] } })
  expect(promisedMember(game, caught)).toMatchObject({ species, skills })
  const tutorial = guestVisit('ground', '精灵胶囊', false, game)
  expect(tutorial.choose(tutorial.c, 'practice').run.phase).toMatchObject({
    encounter: { enemies: [{ species: 'pet_jiujiu' }] },
  })
})

it.each(['guard', 'pet_naipu'])('resumes a previously booked barrier battle for %s', choice => {
  const { game, c } = guestVisit('water', '水脉守卫战')
  const id = 'guest-stories'
  const guard = choice === 'guard'
  c.run.seenEvents = ['guest/pet_naipu']
  c.run.visit = { id, choice, wins: c.run.wins }
  c.run.contract = reserve(c.run, id, choice, {
    stages: [
      {
        at: c.run.wins,
        title: '水脉守卫战',
        location: '脉流之瀑',
        detail: '招募耐普',
        roster: guard ? ['pet_haikui', 'pet_haixiaokui'] : ['pet_naiputulong'],
        recruit: 'pet_naipu',
        ...(guard && { objective: { kind: 'retreat', turns: 3 } }),
      },
    ],
  })
  const road = roadWindow(game, c)
  road.actions.execute(road.proceed(road.offers[0].key))
  const saved = checkpointFor(game, owner, 1, road.actions.checkpoint.state)
  const loaded = journey(restore(game, owner, JSON.parse(JSON.stringify(saved))).campaign)
  expect(journeyBattleInput(game, loaded).alliedPet).toBeUndefined()
  expect(promisedMember(game, loaded.run)?.species).toBe('pet_naipu')
})

it.each(['hold', 'early', 'knockout'] as const)('settles the allied barrier defense after %s', async outcome => {
  const { game, c, choose } = guestVisit('water', '水脉守卫战', true)
  const road = roadWindow(game, c, 'guest-stories')
  expect(road.event?.speaker).toBe('pet_naiputulong')
  expect(road.event?.cast).toBeUndefined()
  expect(road.event?.options.map(o => o.key)).toEqual(['guard', 'pass'])
  expect(road.event?.options[0].lineup).toEqual({ limit: 6, starters: 1 })
  expect(road.actions.canExecute(road.choose('pet_naipu'))).toBe(false)
  const skipped = choose(c, 'pass')
  expect(skipped.run.wins).toBe(c.run.wins)
  expect(skipped.run.seenEvents).toEqual(['guest/pet_naipu'])
  const entered = choose(c, 'guard')
  const input = journeyBattleInput(game, entered)
  expect(input.options?.format).toBe('doubles')
  const opening = input.options!.opening!
  if (outcome === 'knockout') {
    opening.pets![input.alliedPet!] = { hp: 1 }
    Object.values(opening.players!)[0].activePet = input.alliedPet!
  }
  if (outcome === 'early') {
    if (entered.run.phase.kind !== 'battle') throw Error('Missing barrier defense')
    for (const foe of entered.run.phase.encounter.enemies) opening.pets![foe.id] = { hp: 1 }
  }
  const battle = createHostBattle(catalog, input)
  const player = battle.playerA
  const system = new LocalBattleSystem(battle, catalog)
  const observer = observeBattle(game, entered.run, system)
  try {
    await system.ready()
    for (let turn = 1; turn <= 3; turn++) {
      const { selections } = await system.waitForPendingDecision()
      if ((await system.getState()).status === BattleStatus.Ended) break
      expect(player.activePets.map(p => p.id)).toContain(input.alliedPet)
      const action = selections[0].find(a => a.type === (outcome === 'early' ? 'use-skill' : 'switch-pet'))
      if (!action || !('actor' in action)) throw Error('Missing player action')
      expect(action.actor).not.toBe(input.alliedPet)
      await system.submitAction(action)
    }
    const settled = (await observer.settle(entered)).campaign
    const end = await system.getState(undefined, true)
    expect(settled.run.team).toEqual(c.run.team)
    expect(settled.run.wins).toBe(c.run.wins)
    if (outcome === 'knockout') {
      expect(end.players[0].team!.find(m => m.id === input.alliedPet)?.currentHp).toBe(0)
      expect(settled.run.visit?.choice).toBe('lost')
      expect(roadWindow(game, settled).event).toBeUndefined()
      expect(settled.profile).toEqual(c.profile)
      return
    }
    if (outcome === 'early') expect(end.currentTurn).toBeLessThan(3)
    else expect(end.currentTurn).toBe(3)
    expect(end.players[1].team!.some(m => m.currentHp > 0)).toBe(outcome === 'hold')
    expect(settled.run.visit?.result).toBe('won')
    const victory = journey(
      restore(game, owner, JSON.parse(JSON.stringify(checkpointFor(game, owner, 2, settled)))).campaign,
    )
    expect(roadWindow(game, victory).event?.cast).toEqual(['pet_naiputulong', 'pet_naipu'])
    expect(roadWindow(game, victory).event?.options.map(o => o.key)).toEqual(['join', 'pass'])
    const joined = choose(victory, 'join')
    expect(joined.run.team.at(-1)?.species).toBe('pet_naipu')
    expect(joined.run.seenEvents).toEqual(['guest/pet_naipu'])
    expect(joined.run.wins).toBe(c.run.wins)
    expect(roadWindow(game, joined).offers[0].stop).toEqual(road.offers[0].stop)
    expect(roadWindow(game, joined).event).toBeUndefined()
  } finally {
    observer.dispose()
    await system.cleanup()
  }
})

it.each([
  ['三八双雄表演赛', 'pet_qiuding', 'pet_badu'],
  ['精灵王争霸赛', 'pet_kala', 'pet_pala'],
])('keeps either order and a skippable rematch in %s', (title, a, b) => {
  const { game, c, choose } = guestVisit('fly', title)
  expect(roadWindow(game, c, 'guest-stories').event?.cast).toEqual([a, b])
  const page = choose(c, 'double')
  expect(roadWindow(game, page).event?.cast).toEqual([a, b])
  expect(page.run.wins).toBe(c.run.wins)
  expect(page.run.seenEvents).toBeUndefined()
  for (const [key, first, last] of [
    ['double-0', a, b],
    ['double-1', b, a],
  ]) {
    const start = choose(page, key)
    const stages = start.run.contract!.stages
    expect(stages.map(s => s.recruit)).toEqual([first, last])
    expect(stages[1].optional).toBe(true)
    expect(stages[1].at).toBeGreaterThan(c.run.wins + 1)
    expect(start.run.seenEvents).toEqual(['guest/' + a])
  }
})

it.each([
  ['ground', '酒鬼胖胖'],
  ['shadow', '万圣夜的脚步'],
])('can decline the delayed catch for %s', (region, title) => {
  const { c, game, choose } = guestVisit(region, title)
  const wait = choose(c, 'wait')
  const stage = wait.run.contract!.stages[0]
  expect(stage).toMatchObject({ wild: true, optional: true })
  expect(stage.at).toBeGreaterThan(c.run.wins + 1)
  const arrived = { ...wait, run: { ...wait.run, wins: stage.at } }
  expect(roadWindow(game, arrived).event?.id).toBe('guest-stories')
  expect(choose(arrived, 'decline').run.contract).toBeUndefined()
  expect(choose(arrived, 'accept').run.phase.kind).toBe('battle')
})

it('keeps the rival opening when a wild event also enables capsules', () => {
  const { c, game, choose } = guestVisit('ground', '酒鬼胖胖')
  const wait = choose(c, 'wait')
  const wins = wait.run.contract!.stages[0].at
  const fight = choose({ ...wait, run: { ...wait.run, wins } }, 'accept')
  const events = game.events.map(event => ({ ...event, battle: () => ({ openingRage: 7 }) }))
  const input = journeyBattleInput({ ...game, events }, fight)
  const rival = Object.keys(input.controllers!)[0]
  expect(input.actions).toBeDefined()
  expect(input.options?.opening?.players?.[rival]?.rage).toBe(7)
})

it('keeps the angry monkey’s promise and grants only the chosen training effect', () => {
  const { c, choose } = guestVisit('bug', '愤怒的小猴')
  const promise = choose(c, 'promise')
  expect(promise.run.team).toEqual(c.run.team)
  const laps = choose(promise, 'laps')
  const bag = choose(promise, 'pet_bajiaohou')
  expect(laps.run.modifiers.tailwind).toBe(true)
  expect(laps.run.modifiers.rally).toBeUndefined()
  expect(bag.run.modifiers.rally).toBe(true)
  expect(bag.run.modifiers.tailwind).toBeUndefined()
  for (const result of [laps, bag])
    expect(result.run.team.map(m => m.species)).toEqual([c.run.team[0].species, 'pet_bajiaohou'])
})

it('lets the player cut the fishing line without receiving the catch', () => {
  const { c, choose } = guestVisit('water', '钓鱼大赛')
  const bag = choose(choose(c, 'circle'), 'bag')
  expect(bag.run.contract).toBeUndefined()
  expect(bag.run.team).toEqual(c.run.team)
  expect(bag.run.capsules.regular).toBe(c.run.capsules.regular + 5)
})

it.each([
  ['葛雷芬兵团', 'pet_geleifen', 'pet_fenfen'],
  ['萨伯尔兵团', 'pet_saber', 'pet_sasa'],
])('defeats the full %s in one battle and recruits just the rookie', async (title, captain, rookie) => {
  const branch = { ...guestStories, offer: (ctx: EventContext) => guestStories.offer({ ...ctx, region: 'fly' }) }
  const { c, game, choose, win, reload } = sample(
    branch.id,
    'grass',
    state => roadWindow({ ...content, events: [branch] }, state).event?.title === title,
    branch,
  )
  expect(roadWindow(game, c).event!.options.map(o => o.key)).toEqual([rookie, 'pass'])
  const battle = choose(c, rookie)
  expect(battle.run.contract!.stages).toHaveLength(1)
  expect(battle.run.contract!.stages[0].objective).toBeUndefined()
  if (battle.run.phase.kind !== 'battle') throw Error('Expected a squad battle')
  const enemies = battle.run.phase.encounter.enemies.map(m => m.species)
  expect(enemies).toEqual(Array(6).fill(captain))
  expect(new Set(battle.run.phase.encounter.enemies.map(m => m.id)).size).toBe(6)
  const won = await win(battle)
  expect(won.run.phase).toMatchObject({ kind: 'recruit', target: { species: rookie } })
  expect(won.profile.tickets.regular).toBe(c.profile.tickets.regular)
  const capture = captureWindow(game, won)
  capture.actions.execute(capture.recruit('append'))
  const done = reload(capture.actions.checkpoint.state)
  expect(done.run.team.map(m => m.species)).toEqual([won.run.team[0].species, rookie])
  expect(done.run.phase.kind).toBe('reward')
})

function fillParty(c: Journey) {
  c.run.team = Array.from({ length: 6 }, (_, i) => ({
    ...c.run.team[0],
    id: i ? identity('reserve', i) : c.run.lead,
  }))
}

it('keeps the Phoenix invitation pending through a full-party gift swap', () => {
  const { c, game, choose, reload } = sample('garden', 'bug', state => {
    const road = roadWindow({ ...content, events: [event('garden')] }, state)
    road.actions.execute(road.choose('fruit'))
    return !!road.actions.checkpoint.state.run.contract
  })
  fillParty(c)
  const prize = choose(c, 'fruit')
  expect(prize.run.phase).toMatchObject({ kind: 'recruit', target: { species: 'pet_bifu' } })
  const capture = captureWindow(game, prize)
  capture.actions.execute(capture.recruit(c.run.team[4].id))
  const pending = reload(capture.actions.checkpoint.state)
  expect(pending.run.wins).toBe(c.run.wins)
  expect(pending.run.team[4].species).toBe('pet_bifu')
  expect(roadWindow(game, pending).event?.title).toBe('凤凰杯决赛')
  expect(choose(pending, 'decline').run.phase.kind).toBe('road')
})

it('returns full-party kitchen gifts to the road after either replacement or collection', () => {
  const { c, choose, game, reload } = sample('kitchen', 'grass')
  fillParty(c)
  const offered = choose(c, 'salad')
  expect(offered.run.phase).toMatchObject({
    kind: 'recruit',
    gift: { location: 'salad' },
    target: { species: 'pet_binghutun' },
  })
  expect(offered.run.team).toEqual(c.run.team)
  const replacement = captureWindow(game, offered)
  expect(replacement.actions.canExecute(replacement.recruit('append'))).toBe(false)
  replacement.actions.execute(replacement.recruit(c.run.lead))
  const done = reload(replacement.actions.checkpoint.state)
  expect(done.run.team[0].species).toBe('pet_binghutun')
  expect(done.run.lead).toBe(done.run.team[0].id)
  expect(done.run.phase.kind).toBe('road')
  expect(done.run.wins).toBe(c.run.wins + 1)
  expect(done.profile.collection[game.forSpecies('pet_binghutun')!.id].captured).toBe(1)
  const keep = captureWindow(game, offered)
  keep.actions.execute(keep.recruit('keep'))
  const kept = reload(keep.actions.checkpoint.state)
  expect(kept.run.team).toEqual(c.run.team)
  expect(kept.profile.collection).toEqual(done.profile.collection)
  expect(kept.run.phase.kind).toBe('road')
  const invalid = structuredClone(offered)
  if (invalid.run.phase.kind === 'recruit') invalid.run.phase.target.level--
  expect(() => auditCampaign(game, invalid)).toThrow('Invalid event partner')
})

it('keeps the abyss rules mutually exclusive after loading the invitation', () => {
  const { c, choose } = guestVisit('shadow', '深渊派对')
  const rules = choose(c, 'rules')
  expect(choose(rules, 'black').run.contract!.stages[0].objective).toEqual({ kind: 'retreat', turns: 4 })
  expect(choose(rules, 'wager').run.contract!.stages[0].objective).toEqual({ kind: 'limit', turns: 4 })
})

it.each([
  ['pet_yuemi', 'pet_semi', 'wind'],
  ['pet_semi', 'pet_yuemi', 'ticket'],
])('delivers the other runner’s letter after choosing %s', (first, runner, key) => {
  const { c, choose, game } = guestVisit('psychic', '两封回信')
  const sent = choose(c, first)
  expect(sent.run.team.at(-1)?.species).toBe(first)
  expect(roadWindow(game, sent).event).toBeUndefined()
  const arrived = { ...sent, run: { ...sent.run, wins: 11, path: ['grass', 'water'] } }
  expect(roadWindow(game, arrived).event).toMatchObject({ id: 'guest-reply', speaker: runner })
  const result = choose(arrived, key)
  expect(result.run.wins).toBe(11)
  expect(result.run.modifiers.tailwind).toBe(key === 'wind' ? true : undefined)
  expect(result.profile.tickets.regular).toBe(c.profile.tickets.regular + Number(key === 'ticket'))
  expect(roadWindow(game, result).event).toBeUndefined()
})

it('checks the actual next opener before replying to a wish', () => {
  const { c, choose, game } = guestVisit('wind', '十万心愿', true)
  const sent = choose(c, 'wish')
  const after = { ...sent, run: { ...sent.run, wins: sent.run.wins + 1, previousLead: c.run.lead } }
  expect(roadWindow(game, after).event).toBeUndefined()
  // An earlier relay in this chapter must not hide the time-sensitive wish.
  after.run.storyFlags = ['relay/0/pet_semi', ...after.run.storyFlags!]
  after.run.seenEvents = [...after.run.seenEvents!, 'reply/relay']
  after.run.previousLead = c.run.team[1].id
  expect(choose(after, 'ticket').profile.tickets.regular).toBe(c.profile.tickets.regular + 1)
})

it('ties the school introduction to a living opener without replacing the new guest', () => {
  const { c, choose } = guestVisit('psychic', '新学期礼物', true)
  const mentor = c.run.team[1]
  const result = choose(choose(c, 'mentor'), mentor.id)
  expect(result.run.lead).toBe(mentor.id)
  expect(result.run.modifiers.tailwind).toBe(true)
  expect(result.run.team.at(-1)?.species).toBe('pet_yingfei')
})

it('keeps four different race rules and recruits on the dragon circuit', () => {
  const { game, c, choose } = guestVisit('fire', '龙鳞火圈')
  expect(roadWindow(game, c, 'guest-stories').event?.cast).toEqual(['pet_masha', 'pet_lanbo', 'pet_shajie', 'pet_lafa'])
  const [free, charge, hold, race] = ['pet_masha', 'pet_lanbo', 'pet_shajie', 'pet_lafa'].map(k => choose(c, k).run)
  expect(free.contract!.stages[0].objective).toBeUndefined()
  expect(charge.modifiers.rally).toBe(true)
  expect(hold.contract!.stages[0].objective).toEqual({ kind: 'retreat', turns: 4 })
  expect(race.contract!.stages[0].objective).toEqual({ kind: 'limit', turns: 6 })
  for (const run of [free, charge, hold, race]) expect(run.contract!.stages[0].recruit).toBe(run.contract!.choice)
})

it('pays the extra ticket only after winning the handicapped race with Yinji', async () => {
  const { c, choose, win } = sample(
    guestStories.id,
    'grass',
    state => roadWindow({ ...content, events: [guestStories] }, state).event?.title === '第101次挑战',
    guestStories,
  )
  const wager = choose(c, 'wager')
  expect(wager.run.modifiers.fatigue).toBe(true)
  expect(wager.profile.tickets.regular).toBe(c.profile.tickets.regular)
  const bonus = await win(wager)
  expect(bonus.run.phase).toMatchObject({ kind: 'recruit', target: { species: 'pet_yinji' } })
  expect(bonus.profile.tickets.regular).toBe(c.profile.tickets.regular + 1)
  const usual = await win(choose(c, 'pet_yinji'))
  expect(usual.profile.tickets.regular).toBe(c.profile.tickets.regular)
})

it('resolves both starlight paths at the exit, even with a healthy party or a prior discovery', () => {
  const { c, choose } = sample('starlight', 'bug')
  const game = { ...content, events: [event('starlight'), event('starlight-bloom')] }
  function exit(marked: Journey, key: string) {
    const arrived = { ...marked, run: { ...marked.run, wins: 48 } }
    const restoreVisit = (state: Journey) =>
      journey(restore(game, owner, JSON.parse(JSON.stringify(checkpointFor(game, owner, 1, state)))).campaign)
    const route = roadWindow(game, restoreVisit(arrived))
    expect(route.event?.id).toBe('starlight-bloom')
    route.actions.execute(route.choose(key))
    const result = restoreVisit(route.actions.checkpoint.state)
    expect(result.run.wins).toBe(48)
    expect(roadWindow(game, result).event).toBeUndefined()
    return result
  }
  const first = choose(c, 'escort')
  const escorted = choose({ ...c, profile: first.profile }, 'escort')
  expect(escorted.profile.discoveries).toEqual(first.profile.discoveries)
  expect(exit(escorted, 'fly').run.modifiers.tailwind).toBe(true)
  const chart = exit(escorted, 'chart')
  expect(chart.run.modifiers.tailwind).toBeUndefined()
  expect(chart.run.modifiers.scout).toBe(56)
  expect(roadWindow(game, chart).offers.every(o => o.scouted)).toBe(true)
  const nectar = exit(choose(c, 'pollen'), 'nectar')
  expect(nectar.run.modifiers.rally).toBe(true)
  expect(nectar.run.modifiers.tailwind).toBeUndefined()
  expect(nectar.run.team).toEqual(c.run.team)
})

function inRegion(id: string, region: string) {
  const original = event(id)
  return { ...original, offer: (ctx: EventContext) => original.offer({ ...ctx, region }) }
}

function championsDuo() {
  const id = 'track-champions'
  return sample(id, 'grass', undefined, inRegion(id, 'sand'), c => {
    c.run.team.push({ ...healthyReserve(content, c), level: 100 })
  })
}

it('offers the champions only to a living pair and never schedules a second fight', () => {
  const ctx = clueContext('sand')
  const champions = event('track-champions')
  expect(champions.offer(ctx)).toBeUndefined()
  const partner = healthyReserve(content, ctx.current)
  ctx.current.run.team.push(partner)
  for (const slots of [[ctx.current.run.wins], [ctx.current.run.wins, ctx.current.run.wins + 1]]) {
    const options = champions.offer({ ...ctx, openSlots: slots })!.options
    for (const option of options.filter(o => o.key !== 'pass')) {
      expect(option.lineup).toMatchObject({ limit: 2, starters: 2 })
      expect(option.bookLineup!(ctx.current.run.team.map(m => m.id)).stages).toMatchObject([
        { at: ctx.current.run.wins, roster: ['pet_shahuangniao', 'pet_juchuimogu'] },
      ])
    }
  }
  partner.hp = 0
  expect(champions.offer(ctx)).toBeUndefined()
})

it('fights the champions together and recruits Mogu after one victory', async () => {
  const { c, game, choose, win, reload } = championsDuo()
  const pair = c.run.team.map(m => m.id).reverse()
  const start = choose(c, 'partner', pair)
  const input = journeyBattleInput(game, start)
  expect(input.options?.format).toBe('doubles')
  expect(input.players[0]).toMatchObject({ team: pair.map(id => ({ id })) })
  expect(journeyBattleInput(game, reload(start))).toEqual(input)
  const capture = captureWindow(game, await win(start))
  capture.actions.execute(capture.recruit('append'))
  expect(reload(capture.actions.checkpoint.state).run.team.at(-1)?.species).toBe('pet_mogu')
})

it('requires the veteran in the relay and returns the party to the road on surrender', async () => {
  const { c, game, choose, reload } = championsDuo()
  const veteran = createMember(game, 'veteran', {
    species: 'pet_qiuding',
    name: '丘丁',
    nature: 'Hardy',
    level: 60,
    skills: ['skill_zhuangji'],
    ivs: individualValueSpread(31),
  })
  c.run.team.push(veteran)
  c.profile = collect(game, c.profile, { ...veteran, family: game.forSpecies(veteran.species)!.id }, 'capture')
  const road = roadWindow(game, c)
  expect(
    road.actions.canExecute(
      road.choose(
        'relay',
        c.run.team.slice(0, 2).map(m => m.id),
      ),
    ),
  ).toBe(false)
  const start = choose(c, 'relay', [veteran.id, c.run.team[1].id])
  const input = journeyBattleInput(game, start)
  const battle = createHostBattle(catalog, input)
  const host = new LocalBattleSystem(battle, catalog)
  const observer = observeBattle(game, start.run, host)
  try {
    await host.ready()
    const pending = await host.waitForPendingDecision()
    await host.submitAction(pending.selections[0].find(a => a.type === 'surrender')!)
    const lost = reload((await observer.settle(start)).campaign)
    expect(lost.run.team).toEqual(c.run.team)
    expect(lost.run.phase.kind).toBe('road')
    expect(lost.run.wins).toBe(c.run.wins)
    expect(lost.run.contract).toBeUndefined()
    expect(roadWindow(game, lost).event).toBeUndefined()
  } finally {
    observer.dispose()
    await host.cleanup()
  }
})

it.each(['twins', 'fangs', 'gems'] as const)('chains the two %s moves on the same front opponent', async kind => {
  const { game, start } = (() => {
    if (kind !== 'gems') {
      const { game, choose, page, option, pair } = twinGate()
      return { game, start: choose(page, option.key, kind === 'twins' ? [...pair].reverse() : pair) }
    }
    const { game, choose, c } = championsDuo()
    return { game, start: choose(c, 'partner') }
  })()
  const input = journeyBattleInput(game, start)
  const player = input.players[0] as { team: { id: string }[] }
  const battle = createHostBattle(catalog, {
    ...input,
    players: [
      { ...player, team: player.team.map(p => ({ ...p, maxHp: 300, skills: ['skill_leishentianmingshan'] })) },
      input.players[1],
    ],
  })
  const system = new LocalBattleSystem(battle, catalog)
  const moves: string[] = []
  const hits: number[] = []
  system.BattleEvent(
    m => {
      if (m.type === BattleMessageType.SkillUse && battle.playerB.team.some(p => p.id === m.data.user))
        moves.push(m.data.baseSkill)
      if (m.type === BattleMessageType.Damage && m.data.target === player.team[0].id) hits.push(m.data.damage)
    },
    { showAll: true },
  )
  try {
    await system.ready()
    for (let i = 0; i < 2; i++) {
      const pending = await system.waitForPendingDecision()
      await system.submitAction(pending.selections[0].find(a => a.type === 'do-nothing')!)
    }
    await system.waitForPendingDecision()
    expect(moves.sort()).toEqual(
      kind === 'twins'
        ? ['skill_jiguang', 'skill_jueying']
        : kind === 'fangs'
          ? ['skill_baiyapo', 'skill_heiyapo']
          : ['skill_hongbaoshizhiguang', 'skill_lanbaoshizhili'],
    )
    expect(hits).toHaveLength(2)
    if (kind === 'fangs') expect(hits[1]).toBeGreaterThan(hits[0])
    else expect(hits[1]).toBeGreaterThanOrEqual(200)
  } finally {
    await system.cleanup()
  }
})

it('trades a longer first stand for five extra turns in the optional final', () => {
  const { c, choose } = sample('determination', 'grass', undefined, inRegion('determination', 'psychic'))
  const shore = choose(c, 'shore')
  expect(shore.run.contract).toBeUndefined()
  for (const [key, a, b] of [
    ['challenge', 3, 10],
    ['persist', 5, 15],
  ] as const)
    expect(choose(shore, key).run.contract?.stages).toMatchObject([
      { objective: { turns: a } },
      { optional: true, objective: { turns: b } },
    ])
})

it('can warn the travelers or still pursue the water move after spotting the trick', () => {
  const { c, choose } = sample('sand-shock', 'grass', undefined, inRegion('sand-shock', 'sand'))
  const clue = choose(c, 'ripples')
  expect(choose(clue, 'warn').run.modifiers.scout).toBe(10)
  expect(choose(clue, 'follow').run.contract?.stages[0].recruitMoves).toContain('skill_shuimaibo')
})

it('recognizes the broken collar at the lab without adopting Yite', () => {
  const { c, choose } = sample('yite-trail', 'ground')
  const freed = choose(choose(c, 'diamond'), 'collar')
  expect(freed.run.team).toEqual(c.run.team)
  const ctx = clueContext('ground')
  expect(event('yite-research').offer({ ...ctx, current: freed })?.text).toContain('断开的项圈')
})

it('allows passing the second forge once, including from the move picker', () => {
  const { c } = sample('forge', 'ground')
  const id = 'imperial-blade-finish'
  const game = { ...content, events: [event(id)] }
  expect(roadWindow(game, c).event).toBeUndefined()
  c.run.spentInvites = ['imperial-blade-ore/ground']
  c.run.team[0].skills = ['skill_sashui', 'skill_paida', 'skill_haixiaolianji']
  const root = roadWindow(game, c)
  const picker = root.event!.options.find(o => o.key === 'forge' || o.key === 'temper')!
  root.actions.execute(root.choose(picker.key))
  const page = root.actions.checkpoint.state
  expect(page.run.eventPage?.path).toEqual([picker.key])
  for (const start of [c, page]) {
    const road = roadWindow(game, start)
    road.actions.execute(road.choose('pass'))
    const done = road.actions.checkpoint.state
    expect(done.run.team).toEqual(c.run.team)
    expect(done.run.eventPage).toBeUndefined()
    expect(done.run.spentInvites).toContain(id)
    expect(done.run.wins).toBe(c.run.wins)
    expect(roadWindow(game, done).event).toBeUndefined()
  }
})

it.each([
  ['ground', 'aim.heavy'],
  ['fire', 'aim.reflux'],
])('tempers the saved ore in %s', (region, gem) => {
  const ctx = clueContext(region)
  const { run } = ctx.current
  run.wins = 32
  run.team[0].skills = ['skill_sashui', 'skill_paida', 'skill_haixiaolianji']
  run.spentInvites = ['imperial-blade-ore/' + region]
  const options = event('imperial-blade-finish')
    .offer(ctx)!
    .options.flatMap(o => o.next?.options ?? [o])
  expect(options.map(o => o.rewardId)).toContain('aim.spark')
  const choice = options.find(o => o.rewardId === gem)!
  expect(choice.apply(ctx.current).run.team).not.toEqual(run.team)
})

it('keeps the promised emblem across the doubles guard battle', async () => {
  const { c, game, choose, win } = championsDuo()
  const guarded = choose(c, 'emblem')
  const end = await win(guarded)
  expect(end.run.team[0].emblem).toBe(roadWindow(game, c).event!.options.find(o => o.key === 'emblem')!.emblem)
})

it('draws one usable legendary gem reproducibly, prioritizing the survivor and new gems', () => {
  const { c, game } = sample('ray', 'water')
  const first = c.run.team[0]
  const reserve = healthyReserve(game, c)
  c.run.team.push(reserve)
  first.skills = ['skill_paida']
  first.partnerGems = { survival: 1 }
  reserve.skills = ['skill_huoqiulianshe']
  c.profile = discoverHeldItems(c.profile, c.run)
  const draws = new Set<string>()
  for (let seed = 0; seed < 32; seed++) {
    const before = { ...c, run: { ...c.run, seed: String(seed) } }
    const after = grantThunderGem(game, before, first.id)
    expect(grantThunderGem(game, before, first.id)).toEqual(after)
    const items = after.profile.itemDiscoveries!.filter(k => !before.profile.itemDiscoveries?.includes(k))
    expect(items).toHaveLength(1)
    const [key] = items
    expect(game.rewards.item(key).rarity).toBe('legendary')
    expect(after.run.team[0]).toEqual(first)
    expect(after.run.team[1]).not.toEqual(reserve)
    draws.add(key)
  }
  expect(draws).toEqual(new Set(['partner.barrage', 'aim.salvo', 'aim.steady']))
  first.skills = [...reserve.skills]
  const preferred = grantThunderGem(game, c, first.id)
  expect(preferred.run.team[0]).not.toEqual(first)
  expect(preferred.run.team[1]).toEqual(reserve)
  first.skills = ['skill_paida']
  reserve.skills = ['skill_paida']
  expect(grantThunderGem(game, c, first.id).run.team[0].partnerGems?.survival).toBe(2)
})

it('breaks the summoner and offers Ray on the very next slot after recruiting the beetle', async () => {
  const { c, choose, win, game, reload } = sample(
    'thunder-rescue',
    'grass',
    s => openSlots(content.world!, s.run)[1] === s.run.wins + 1,
    inRegion('thunder-rescue', 'bug'),
  )
  const choices = roadWindow(game, c).event!.options
  expect(choices.find(o => o.key === 'escape')?.detail).toBe('撑过 3 回合或取胜')
  expect(choices.find(o => o.key === 'wire')!.detail).toBeUndefined()
  const wire = choose(c, 'wire')
  expect(wire.run.contract).toBeUndefined()
  expect(choose(wire, 'escape').run.contract?.stages[0].objective).toEqual({ kind: 'retreat', turns: 3 })
  const fight = choose(wire, 'break')
  expect(fight.run.contract?.stages[0].objective).toBeUndefined()
  expect(encounterRules(game, fight.run)).toEqual({ policy: 'offensive' })
  const capture = captureWindow(game, await win(fight))
  capture.actions.execute(capture.recruit('append'))
  const market = marketWindow(game, reload(capture.actions.checkpoint.state))
  market.actions.execute(market.pass())
  const duel = reload(market.actions.checkpoint.state)
  expect(duel.run.team.at(-1)?.species).toBe('pet_dayandujiao')
  expect(roadWindow(game, duel).event?.text).toContain('雷伊')
  expect(choose(duel, 'decline').run.contract).toBeUndefined()
  const accepted = choose(duel, 'accept')
  expect(roadWindow(game, duel).event?.options.find(o => o.key === 'accept')?.detail).toBe('落败也能继续远征')
  expect((await observeRay(game, accepted, 3)).casts).toEqual([1, 2, 3])
  expect(accepted.run.phase).toMatchObject({
    kind: 'battle',
    encounter: { enemies: [{ species: 'pet_leiyi' }] },
  })
  accepted.run.team[1].hp = 0
  const won = await win(accepted)
  expect(won.run.team.map(m => m.hp)).toEqual([1, 1])
  expect(won.run.phase).toMatchObject({ kind: 'recruit', target: { species: 'pet_leiyi' } })

  expect(won.run.team[0].partnerGems?.survival).toBeUndefined()
  const absorbed = choose(duel, 'accept')
  absorbed.run.team[0].skills = ['skill_xishoucao', 'skill_suishituji']
  absorbed.run.team[0].hp = 0.5
  absorbed.run.team[1].skills = ['skill_paida']
  const countered = await win(absorbed, ['skill_xishoucao', 'skill_suishituji'])
  expect(countered.run.team[0].partnerGems?.survival).toBe(1)
  expect(countered.profile.itemDiscoveries).toContain('partner.survival')
  expect(countered.run.phase).toMatchObject({ kind: 'recruit', target: { species: 'pet_leiyi' } })

  for (const stacks of [0, 2]) {
    const lost = withBattleEffects(choose(duel, 'accept'))
    if (stacks) {
      lost.run.team[0].partnerGems = { survival: stacks }
      lost.profile = discoverHeldItems(lost.profile, lost.run)
    }
    lost.run.team[1].hp = 0
    lost.run.team[1].skills = ['skill_paida']
    lost.run.team[0].skills = ['skill_paida']
    lost.run.team[0].hp = 0.1
    const input = journeyBattleInput(game, lost)
    const player = input.players[0] as { team: { id: string }[] }
    const battle = createHostBattle(catalog, {
      ...input,
      players: [
        { ...player, team: [{ ...player.team[0], skills: ['skill_jiasu'] }, player.team[1]] },
        input.players[1],
      ],
    })
    const system = new LocalBattleSystem(battle, catalog)
    const observer = observeBattle(game, lost.run, system)
    try {
      await system.ready()
      for (let turn = 0; turn <= stacks; turn++) {
        const pending = await system.waitForPendingDecision()
        await system.submitAction(pending.selections[0].find(o => o.type === 'use-skill')!)
      }
      const after = reload((await observer.settle(lost)).campaign)
      expect(after.run.team[0].partnerGems?.survival).toBe(stacks ? stacks + 1 : undefined)
      expect(after.run.team[1].partnerGems?.survival).toBeUndefined()
      expect(after.profile).toEqual(lost.profile)
      expect(after.run.team.map(m => m.hp)).toEqual([1, 1])
      expect(after.run.phase.kind).toBe('road')
      expect(after.run.wins).toBe(lost.run.wins)
      expect(after.run.modifiers).toEqual(lost.run.modifiers)
      expect(after.run.contract).toBeUndefined()
      expect(roadWindow(game, after).event).toBeUndefined()
      expect(roadWindow(game, after).offers.length).toBeGreaterThan(0)
    } finally {
      observer.dispose()
      await system.cleanup()
    }
  }
})

it('lets a conscious reserve lead the song and makes that singer the protection target', () => {
  const { c, game, choose } = sample('melody', 'fire')
  const reserve = healthyReserve(game, c)
  c.run.team.push(reserve)
  reserve.hp = 0
  expect(roadWindow(game, c).event?.options.some(o => o.key === 'echo')).toBe(false)
  reserve.hp = 1
  const echo = choose(c, 'echo')
  expect(echo.run.lead).toBe(c.run.lead)
  const song = choose(echo, 'sing-' + reserve.id)
  expect(song.run.lead).toBe(reserve.id)
  expect(song.run.contract?.stages[0].objective).toEqual({ kind: 'protect', member: reserve.id })
})

it('follows the bounty signal without collecting a second reward or losing the original choices', () => {
  const { c, choose, game } = sample('bounty', 'water')
  const signal = choose(c, 'light')
  expect(roadWindow(game, signal).event?.options.map(o => o.key)).toEqual(['trail', 'egg', 'befriend', 'pass'])
  const trail = choose(signal, 'trail')
  expect(trail.run.modifiers.scout).toBe(20)
  expect(trail.run.contract).toBeUndefined()
  expect(trail.profile.eggs).toEqual(c.profile.eggs)
  expect(trail.run.team).toEqual(c.run.team)
  expect(roadWindow(game, trail).event?.id).not.toBe('bounty')
})

it('offers later patrol and ash routes only when another wild slot exists', () => {
  for (const region of ['grass', 'fire']) {
    const ctx = clueContext(region)
    const choices = (slots: number[]) => event('trace-' + region).offer({ ...ctx, openSlots: slots })!.options
    const options = choices(ctx.openSlots)
    const later =
      region === 'grass'
        ? options.find(o => o.key === 'patrol')
        : options.find(o => o.key === 'lid')?.next?.options.find(o => o.key === 'ash')
    expect(later!.contract?.stages[0].at).toBe(ctx.openSlots[2])
    expect(options[0].contract?.stages[0].at).toBe(ctx.openSlots[1])
    expect(choices(ctx.openSlots.slice(0, 2)).some(o => o.key === 'patrol' || o.key === 'lid')).toBe(false)
    if (region === 'fire') {
      expect(options[0].apply(ctx.current).run.modifiers.fatigue).toBe(true)
      expect(later!.apply(ctx.current).run.modifiers.fatigue).toBeUndefined()
    } else expect(later!.apply(ctx.current).run.modifiers.scout).toBe(30)
  }
})

it('uses the third feather for a boosted immediate challenge only on a free slot', () => {
  const ctx = clueContext('fly')
  const feathers = (openSlots: number[]) =>
    event('trace-fly')
      .offer({ ...ctx, openSlots })!
      .options.find(o => o.key === 'feathers')
  const dive = feathers(ctx.openSlots)!.next!.options[0]
  expect(dive.contract!.stages[0]).toMatchObject({ at: ctx.current.run.wins, optional: false, challenge: true })
  expect(dive.apply(ctx.current).run.modifiers.tailwind).toBe(true)
  expect(feathers(ctx.openSlots.slice(1))).toBeUndefined()
})

it('only combines recall and a psychic invitation for a forgotten move', () => {
  const ctx = clueContext('psychic')
  const member = ctx.current.run.team[0]
  const voice = () =>
    event('trace-psychic')
      .offer(ctx)!
      .options.find(o => o.key === 'voice')
  member.forgotten = []
  expect(voice()).toBeUndefined()
  member.forgotten = member.skills.splice(0, 1)
  const memory = voice()!.next!.options[0]
  expect(memory.skill).toBe(member.forgotten[0])
  expect(memory.apply(ctx.current).run).toMatchObject({
    recall: { member: member.id, remaining: 1 },
    modifiers: { fatigue: true },
  })
  expect(memory.contract?.stages[0].optional).toBe(true)
})

it('fields six living members and their ally in battle order without reordering the travelling party', () => {
  const { game, c, reload } = sample('lantern-watch', 'grass')
  expect(roadWindow(game, c).event?.cast).toEqual(['pet_xiaoxiaoemo', 'pet_yingguangdie', 'pet_xiaoxiaoemo'])
  const original = c.run.team[0]
  while (c.run.team.length < 6) c.run.team.push({ ...original, id: identity('lineup', c.run.team.length) })
  const road = roadWindow(game, c)
  expect(road.event?.options.find(o => o.key === 'fight')?.lineup).toEqual({ limit: 6, starters: 1 })
  const ids = c.run.team.map(m => m.id).reverse()
  const five = ids.slice(0, 5)
  for (const invalid of [five, [...five, ids[0]], [...five, identity('unknown')], [...ids, ids[0]]])
    expect(road.actions.canExecute(road.choose('fight', invalid))).toBe(false)
  expect(road.actions.canExecute(road.choose('pass', ids))).toBe(false)
  road.actions.execute(road.choose('fight', ids))
  const entered = reload(road.actions.checkpoint.state)
  const input = journeyBattleInput(game, entered)
  expect(input.players[0]).toMatchObject({ team: [ids[0], input.alliedPet, ...ids.slice(1)].map(id => ({ id })) })
  expect(entered.run.team).toEqual(c.run.team)
  if (entered.run.phase.kind !== 'battle') throw Error('Missing battle')
  entered.run.phase.encounter.lineup = [...five, identity('unknown')]
  expect(() => auditCampaign(game, entered)).toThrow('Invalid escort lineup')
})

it('uses the configured escort limit when selecting a single participant', () => {
  const watch = event('lantern-watch')
  const { game, c } = sample('lantern-watch', 'grass')
  c.run.team.push(healthyReserve(game, c))
  const solo = { ...game, events: [{ ...watch, friendly: { ...watch.friendly!, lineup: { limit: 1, starters: 1 } } }] }
  const road = roadWindow(solo, c)
  expect(road.event?.options[0].lineup?.limit).toBe(1)
  road.actions.execute(road.choose('fight', [c.run.team[1].id]))
  const input = journeyBattleInput(solo, road.actions.checkpoint.state)
  expect(input.players[0]).toMatchObject({ team: [{ id: c.run.team[1].id }, { id: input.alliedPet }] })
})

it.each(['lantern', 'barrier'])(
  'ends the %s escort on a party wipe and opens the next battle with only the chosen lead at 1 HP',
  async kind => {
    const { game, c } = kind === 'lantern' ? sample('lantern-watch', 'grass') : guestVisit('water', '水脉守卫战')
    c.run.team.push(healthyReserve(game, c))
    c.run.team.push({ ...c.run.team[0], id: identity('already-fainted'), hp: 0 })
    const [reserve, lead] = c.run.team
    c.run.modifiers.rally = true
    const reload = (j: Journey) =>
      journey(restore(game, owner, JSON.parse(JSON.stringify(checkpointFor(game, owner, 1, j)))).campaign)
    const window = roadWindow(game, c, kind === 'barrier' ? 'guest-stories' : undefined)
    window.actions.execute(window.choose(kind === 'barrier' ? 'guard' : 'fight', [lead.id, reserve.id]))
    const entered = reload(window.actions.checkpoint.state)
    const input = journeyBattleInput(game, entered)
    for (const id of [lead.id, reserve.id]) input.options!.opening!.pets![id] = { hp: 1 }
    // Fast, single-target attacks take out the human starter and then its replacement.
    if (entered.run.phase.kind !== 'battle') throw Error('Missing escort')
    const enemies = entered.run.phase.encounter.enemies.map(m => ({ ...m, skills: ['skill_kuaigong'] }))
    const player = input.players[0] as { team: { id: string; skills: string[]; level: number }[] }
    const replacement = player.team.find(m => m.id === reserve.id)!
    replacement.skills = ['skill_kuaigong']
    replacement.level = 100
    const battle = createHostBattle(catalog, {
      ...input,
      players: [player, { ...(input.players[1] as object), team: enemies }],
    })
    const system = new LocalBattleSystem(battle, catalog)
    const observer = observeBattle(game, entered.run, system)
    try {
      await system.ready()
      for (const type of ['use-skill', 'switch-pet', 'use-skill']) {
        const { selections } = await system.waitForPendingDecision()
        const action = selections[0]?.find(a => a.type === type)
        if (!action) throw Error('Missing escort action ' + type)
        if (type === 'switch-pet') expect(action).toMatchObject({ pet: reserve.id })
        await system.submitAction(action)
      }
      await system.waitForPendingDecision()
      expect(battle.status).toBe(BattleStatus.Ended)
      expect(battle.currentTurn).toBe(2)
      expect(battle.playerA.team.filter(m => m.isAlive).map(m => m.id)).toEqual([input.alliedPet])
      const result = await observer.settle(reload(entered))
      expect(result).toMatchObject({ escortWipe: { revived: lead.name } })
      const settled = reload(result.campaign)
      expect(settled.run).toMatchObject({
        wins: c.run.wins,
        phase: { kind: 'road' },
        visit: { choice: 'lost' },
        modifiers: { rally: true },
      })
      expect(settled.profile).toEqual(c.profile)
      expect(settled.run.team.map(m => m.id)).toEqual(c.run.team.map(m => m.id))
      expect(settled.run.team.filter(m => m.hp > 0).map(m => m.id)).toEqual([lead.id])
      const road = roadWindow(game, settled)
      expect(road.event).toBeUndefined()
      road.actions.execute(road.proceed(road.offers[0].key))
      const next = createHostBattle(catalog, journeyBattleInput(game, reload(road.actions.checkpoint.state)))
      const nextHost = new LocalBattleSystem(next, catalog)
      try {
        await nextHost.ready()
        await nextHost.waitForPendingDecision()
        expect(next.playerA.activePet.id).toBe(lead.id)
        expect(next.playerA.team.map(m => m.currentHp)).toEqual([0, 1, 0])
      } finally {
        await nextHost.cleanup()
      }
    } finally {
      observer.dispose()
      await system.cleanup()
    }
  },
)

it('keeps the scheduled opponent when declining the lantern watch and rebuilds the same ally on reload', () => {
  const { game, c, choose, reload } = sample('lantern-watch', 'grass')
  const road = roadWindow(game, c)
  expect(road.event?.options.map(o => o.key)).toEqual(['fight', 'pass'])
  const pass = choose(c, 'pass')
  expect(pass.run.wins).toBe(c.run.wins)
  expect(pass.profile).toEqual(c.profile)
  const next = roadWindow(game, pass)
  expect(next.event).toBeUndefined()
  expect(next.offers[0].stop).toEqual(road.offers[0].stop)
  expect(next.actions.canExecute(next.choose('fight'))).toBe(false)

  const entered = choose(c, 'fight')
  const { phase } = entered.run
  if (phase.kind !== 'battle' || !phase.encounter.ally) throw Error('Missing lantern watch ally')
  const { ally, enemies } = phase.encounter
  expect(ally.species).toBe('pet_yingguangdie')
  expect(enemies.map(m => m.species)).toEqual(['pet_xiaoxiaoemo', 'pet_xiaoxiaoemo'])
  expect(new Set([ally, ...enemies].map(m => m.id)).size).toBe(3)
  expect([ally, ...enemies].every(m => m.level === road.offers[0].stop.level)).toBe(true)
  expect(reload(entered)).toEqual(entered)
  ally.level++
  expect(() => auditCampaign(game, entered)).toThrow('Invalid friendly roster')
})

it.each([true, false])('offers the same lantern watch ally exactly once after victory (full team %s)', full => {
  const { game, c, choose, reload } = sample('lantern-watch', 'water', c => visitingMerchant(c.run))
  c.run.coins = 10_000
  if (full)
    while (c.run.team.length < 6) c.run.team.push({ ...c.run.team[0], id: identity('spare', c.run.team.length) })
  const entered = choose(c, 'fight')
  const { phase } = entered.run
  if (phase.kind !== 'battle' || !phase.encounter.ally) throw Error('Missing lantern watch ally')
  const { id, nature, ivs, gender } = phase.encounter.ally
  const victory = reload({
    ...entered,
    run: { ...entered.run, phase: { kind: 'road' }, visit: { ...entered.run.visit!, result: 'won' } },
  })
  const road = roadWindow(game, victory)
  expect(road.event?.options.map(o => o.key)).toEqual(['join', 'leave'])
  expect(road.actions.canExecute(road.choose('fight'))).toBe(false)
  expect(road.merchant).toBeUndefined()
  const farewell = choose(victory, 'leave')
  expect(farewell.profile).toEqual(c.profile)
  expect(roadWindow(game, farewell).merchant).toBeDefined()
  const invited = choose(victory, 'join')
  let joined = invited
  if (full) {
    expect(invited.run.phase.kind).toBe('recruit')
    const recruit = captureWindow(game, invited)
    recruit.actions.execute(recruit.recruit(c.run.team.at(-1)!.id))
    joined = reload(recruit.actions.checkpoint.state)
  }
  expect(joined.run.team.at(-1)).toMatchObject({ id, nature, ivs, gender })
  expect(joined.run.wins).toBe(c.run.wins)
  expect(joined.run.eventPace).toEqual(entered.run.eventPace)
  expect(joined.run.seenEvents).toEqual(['lantern-watch'])
  expect(joined.profile.collection.yingguangdie.captured).toBe(1)
  const next = roadWindow(game, joined)
  expect(next.event).toBeUndefined()
  expect(next.actions.canExecute(next.choose('join'))).toBe(false)
  expect(next.actions.canExecute(next.proceed(next.offers[0].key))).toBe(true)
})

it.each([true, false])('settles the borrowed Yite team without spending a route stop (won %s)', async won => {
  const { game, c: original, choose, reload } = sample('yite-brawl', 'grass')
  const c = withBattleEffects(original)
  c.run.team[0].hp = 0.45
  const pass = choose(c, 'pass')
  expect(pass.run.wins).toBe(c.run.wins)
  expect(pass.profile.yiteBrawlWins).toBeUndefined()
  expect(roadWindow(game, pass).event).toBeUndefined()
  const entered = choose(c, 'play')
  const input = journeyBattleInput(game, entered)
  if (entered.run.phase.kind !== 'battle') throw Error()
  const { loaners, enemies } = entered.run.phase.encounter
  expect([loaners?.length, enemies.length]).toEqual([3, 3])
  expect(input.options?.opening).toBeUndefined()
  expect(entered.run.team).toEqual(c.run.team)
  expect(entered.run.eventPace?.history).toEqual(['challenge'])
  const members = [...loaners!, ...enemies]
  expect(new Set(members.map(m => m.species)).size).toBe(6)
  expect(members.every(m => m.level === 60 && m.species.endsWith('yite'))).toBe(true)
  expect(journeyBattleInput(game, reload(entered))).toEqual(input)
  const forged = structuredClone(entered)
  if (forged.run.phase.kind !== 'battle') throw Error()
  forged.run.phase.encounter.loaners![0].level++
  expect(() => auditCampaign(game, forged)).toThrow('Invalid friendly roster')
  const battle = createHostBattle(catalog, { ...input, controllers: {} })
  const system = new LocalBattleSystem(battle, catalog)
  const observer = observeBattle(game, entered.run, system)
  try {
    await system.ready()
    await system.waitForPendingDecision()
    const players = (await system.getState(undefined, true)).players
    await system.submitAction({ type: 'surrender', player: players[won ? 1 : 0].id })
    const settled = reload((await observer.settle(entered)).campaign)
    expect(observer.checkpoint()).toEqual([])
    expect(settled.run.modifiers).toMatchObject(pendingEffects)
    expect(settled.profile).toEqual(won ? { ...entered.profile, yiteBrawlWins: 1 } : entered.profile)
    expect(settled.run).toEqual({
      ...entered.run,
      phase: { kind: 'road' },
      visit: { ...entered.run.visit, result: won ? 'won' : 'lost' },
    })
    const road = roadWindow(game, settled)
    expect(road.actions.canExecute(road.proceed(road.offers[0].key))).toBe(false)
    expect(road.actions.canExecute(road.choose('chips'))).toBe(false)
    if (won) {
      expect(road.event?.options.map(o => o.key)).toEqual(['adopt', 'chips', 'tickets'])
      expect(choose(settled, 'adopt').run.team.at(-1)?.species).toBe('pet_yite')
      const full = structuredClone(settled)
      while (full.run.team.length < 6)
        full.run.team.push({ ...full.run.team[0], id: identity('spare', full.run.team.length) })
      const swap = choose(full, 'adopt')
      expect(swap.run.phase.kind).toBe('recruit')
      const recruit = captureWindow(game, swap)
      recruit.actions.execute(recruit.recruit(full.run.team[1].id))
      const replaced = reload(recruit.actions.checkpoint.state)
      expect(replaced.run.team[1].species).toBe('pet_yite')
      expect(replaced.run.wins).toBe(c.run.wins)
    } else expect(road.event?.options.map(o => o.key)).toEqual(['leave'])
    const after = choose(settled, won ? 'tickets' : 'leave')
    expect(after.profile.yiteBrawlWins).toBe(won ? 1 : undefined)
    expect(after.profile.tickets.regular).toBe(c.profile.tickets.regular + (won ? 3 : 0))
    expect(after.run.eventPace).toEqual(entered.run.eventPace)
    const next = roadWindow(game, after)
    expect(next.event).toBeUndefined()
    expect(next.actions.canExecute(next.choose('tickets'))).toBe(false)
    next.actions.execute(next.proceed(next.offers[0].key))
    expect(reload(next.actions.checkpoint.state).run.phase.kind).toBe('battle')
  } finally {
    observer.dispose()
    await system.cleanup()
  }
})

it('only enables the medal chip for an eligible unevolved Yite', async () => {
  const { chipRewards } = await import('../src/standard/chips')
  const { game, c, choose } = sample('yite-brawl', 'water')
  const chips = chipRewards(index, id => id, new Map([['pet_zhanyite', { from: 'pet_yite', level: 24 }]]))
  const route = { ...game, rewards: { ...game.rewards, items: [...game.rewards.items, ...chips] } }
  const entry = choose(c, 'play')
  const result: Journey = {
    ...entry,
    run: { ...entry.run, phase: { kind: 'road' }, visit: { ...entry.run.visit!, result: 'won' } },
  }
  const disabled = (j: Journey) => {
    const road = roadWindow(route, j)
    expect(road.event?.options.find(o => o.key === 'chips')?.disabled).toBe(true)
    expect(road.actions.canExecute(road.choose('chips'))).toBe(false)
  }
  disabled(result)
  const withYite = choose(result, 'adopt')
  const member = withYite.run.team.at(-1)!
  member.level = 23
  delete member.experience
  const party = { ...result, profile: withYite.profile, run: { ...result.run, team: withYite.run.team } }
  disabled(party)
  member.level = 24
  const offer = roadWindow(route, party)
  offer.actions.execute(offer.choose('chips'))
  const saved = checkpointFor(route, owner, 4, offer.actions.checkpoint.state)
  const menu = roadWindow(route, journey(saved.campaign))
  menu.actions.execute(menu.choose('chip.pet_zhanyite/' + member.id))
  const evolved = menu.actions.checkpoint.state
  expect(evolved.run.team.at(-1)).toMatchObject({ id: member.id, species: 'pet_zhanyite' })
  expect(evolved.profile.tickets).toEqual(party.profile.tickets)
  expect(roadWindow(route, evolved).event).toBeUndefined()
})

it.each(['knockout', 'victory', 'surrender'] as const)(
  'resolves the allied doubles event separately from the route after %s',
  async outcome => {
    const { game, c: initial, choose, reload } = sample('lantern-watch', 'grass')
    const c = withBattleEffects(initial)
    const original = c.run.team[0]
    original.hp = 0.6
    c.run.team = Array.from({ length: 6 }, (_, i) => (i === 0 ? original : { ...original, id: identity('reserve', i) }))
    if (outcome === 'victory') original.hp = 0
    const entered = choose(c, 'fight')
    const input = journeyBattleInput(game, entered)
    const ally = input.alliedPet!
    expect(input.options?.format).toBe('doubles')
    expect(input.actions).toBeUndefined()
    const eligible = c.run.team.filter(m => m.hp > 0)
    expect(Object.values(input.options!.opening!.players!)[0].rage).toBeUndefined()
    expect(input.options!.opening!.pets![eligible[0].id].marks).not.toContainEqual({ baseId: 'expedition/tailwind' })
    if (outcome === 'knockout') {
      // Start in lethal range to exercise a confirmed defeat before a replacement,
      // independent of the progression curve or the guest's randomly rolled moves.
      const opening = input.options!.opening!
      opening.pets![ally] = { hp: 1 }
      Object.values(opening.players!)[0].activePet = ally
    }
    const encounter = createHostBattle(catalog, input)
    const player = encounter.playerA
    expect(player.team.map(m => m.id)).toEqual([eligible[0].id, ally, ...eligible.slice(1).map(m => m.id)])
    let system = new LocalBattleSystem(encounter, catalog)
    let observer = observeBattle(game, entered.run, system)
    try {
      await system.ready()
      const initial = await system.waitForPendingDecision()
      expect(player.team[0].currentHp).toBe(Math.round(player.team[0].stat.maxHp * 0.6))
      expect(new Set(player.activePets.map(m => m.id))).toEqual(new Set([eligible[0].id, ally]))
      const swap = initial.selections[0].find(a => a.type === 'switch-pet')
      if (!swap || swap.type !== 'switch-pet') throw Error('Missing switch')
      expect(await system.canExecute({ ...swap, actor: player.team[1].id })).toBe(false)
      if (outcome === 'surrender') await system.submitAction({ type: 'surrender', player: player.id })
      else {
        const snapshot = await system.createRuntimeSnapshot()
        observer.dispose()
        await system.cleanup()
        system = new LocalBattleSystem(createHostBattle(catalog, input), catalog)
        observer = observeBattle(game, entered.run, system)
        await system.restoreRuntimeSnapshot(snapshot)
        await system.ready()
        for (let turn = 0; turn < 20; turn++) {
          const { selections } = await system.waitForPendingDecision()
          if ((await system.getState()).status === BattleStatus.Ended) break
          const action = selections[0].find(a => a.type === (outcome === 'victory' ? 'use-skill' : 'switch-pet'))
          if (!action || !('actor' in action)) throw Error('Missing player action')
          expect(action.actor).not.toBe(ally)
          await system.submitAction(action)
        }
      }
      const end = await system.getState(undefined, true)
      expect(end.status).toBe(BattleStatus.Ended)
      if (outcome === 'knockout') {
        const team = end.players[0].team!
        expect(team.find(m => m.id === ally)?.currentHp).toBe(0)
        expect(team.filter(m => m.currentHp > 0)).toHaveLength(6)
      }
      const settled = reload((await observer.settle(entered)).campaign)
      const expectedProfile = structuredClone(c.profile)
      if (outcome === 'victory') expectedProfile.collection[game.forSpecies(original.species)!.id].friendship = 1
      expect(settled.profile).toEqual(expectedProfile)
      expect(settled.run.modifiers).toMatchObject(pendingEffects)
      expect(settled.run).toEqual({
        ...entered.run,
        phase: { kind: 'road' },
        visit:
          outcome === 'victory' ? { ...entered.run.visit, result: 'won' } : { ...entered.run.visit, choice: 'lost' },
      })
      const road = roadWindow(game, settled)
      if (outcome === 'victory') expect(road.event?.options.map(o => o.key)).toEqual(['join', 'leave'])
      else {
        expect(road.event).toBeUndefined()
        expect(road.actions.canExecute(road.choose('join'))).toBe(false)
        function proceed(window: ReturnType<typeof roadWindow>) {
          window.actions.execute(window.proceed(window.offers[0].key))
          return journeyBattleInput(game, reload(window.actions.checkpoint.state))
        }
        const bypass = roadWindow(game, choose(c, 'pass'))
        expect(proceed(road)).toEqual(proceed(bypass))
      }
    } finally {
      observer.dispose()
      await system.cleanup()
    }
  },
)

function thunderChallenge(unlocked = false) {
  return sample('thunder-fire', 'wind', undefined, undefined, c => {
    if (unlocked) c.profile.unlockedFusions = ['expedition:pet_kaiyi']
    for (const [family, skill] of [
      ['leiyi', 'skill_fengchidianche'],
      ['kaisa', 'skill_huoquan'],
    ]) {
      const m = createMember(content, family, {
        species: 'pet_' + family,
        name: family,
        nature: 'Hardy',
        level: 100,
        skills: [skill, family === 'leiyi' ? 'skill_leishentianmingshan' : 'skill_yandihuangyanshan'],
        ivs: individualValueSpread(31),
      })
      c.profile = collect(content, c.profile, { ...m, family }, 'capture')
      c.run.team.push(m)
    }
  })
}

it('远征独立定义凯伊和必杀，仅沿用原形的媒体绑定', () => {
  const [rule] = standardFusions
  const { species, climax } = rule.mainline
  expect(content.index.getSpecies(species)).toEqual(index.getSpecies(species))
  expect(content.index.getSkill(climax)).toEqual(index.getSkill(climax))
  expect(content.index.getSpecies(rule.species)).toMatchObject({
    elements: ['Electric', 'Fire'],
    genderRatio: 'Fusion',
    learnable_skills: [{ skill_id: rule.climax, hidden: false }],
  })
  const art = { portrait: 'kaiyi.png', skills: { [climax]: { action: '必杀' } } }
  const display = expeditionDisplay(content, {
    species: [{ id: species, presentation: art }],
    skills: [{ id: climax, presentation: { sfx: 'kaiyi.mp3' } }],
    marks: [{ id: 'mark_heti', presentation: { icon: 'fusion.png' } }],
  })
  expect(display.species[0]).toMatchObject({
    id: rule.species,
    name: '凯伊',
    presentation: { portrait: 'kaiyi.png', skills: { [rule.climax]: { action: '必杀' } } },
  })
  expect(display.skills[0]).toMatchObject({
    id: rule.climax,
    name: '雷鸣炎破斩',
    description: rule.climaxDescription,
    power: 270,
    rage: 100,
    sureHit: true,
    presentation: { sfx: 'kaiyi.mp3' },
  })
  expect(art.skills).toEqual({ [climax]: { action: '必杀' } })
  expect(display.marks).toContainEqual({
    id: rule.openingMark,
    name: '雷炎交织',
    description: rule.trait.description,
    presentation: { icon: 'fusion.png' },
  })
  expect(internalPetMarks).not.toContain(rule.openingMark)
})

it('雷伊和凯萨的远征学习表与隐技池均不提供主线合体技', () => {
  const [rule] = standardFusions
  for (const partner of rule.partners) {
    const trigger = rule.mainline.climax
    expect(index.getSpecies(partner).learnable_skills.some(move => move.skill_id === trigger)).toBe(true)
    expect(content.index.getSpecies(partner).learnable_skills.some(move => move.skill_id === trigger)).toBe(false)
    const family = content.forSpecies(partner)!
    expect([...family.common, ...family.rare, ...family.trial]).not.toContain(trigger)
  }
})

it('第六章两人都存活时雷鸣炎破之战不受事件冷却影响，谢绝后不再出现', () => {
  const { c, game, choose, reload } = thunderChallenge()
  c.run.eventPace = { gap: 0, history: ['challenge'] }
  const [first, second] = openSlots(game.world!, c.run, breaks[5] + 1)
  const earlier = structuredClone(c)
  earlier.run.path = regions.slice(0, 5)
  earlier.run.wins = breaks[4] + 1
  expect(roadWindow(game, earlier).event).toBeUndefined()
  c.run.wins = first
  const missing = structuredClone(c)
  missing.run.team.pop()
  expect(roadWindow(game, missing).event).toBeUndefined()
  for (const m of c.run.team.slice(1)) {
    m.hp = 0
    expect(roadWindow(game, c).event).toBeUndefined()
    m.hp = 0.1
  }
  expect(roadWindow(content, reload(c)).event?.id).toBe('thunder-fire')
  const passed = choose(c, 'pass')
  expect(passed.run.seenEvents).toContain('thunder-fire')
  for (const wins of [second, breaks[6] - 1]) {
    passed.run.wins = wins
    expect(roadWindow(game, reload(passed)).event).toBeUndefined()
  }
})

it.each(['fight', 'pass'] as const)('第六章最后才凑齐时在首领前补邀，保留原定首领：%s', async choice => {
  const { c: original, game, choose, reload } = thunderChallenge()
  const c = withBattleEffects(original)
  c.run.wins = breaks[6] - 1
  c.run.eventPace = { gap: 0, history: [] }
  expect(openSlots(game.world!, c.run)).toEqual([])
  const road = roadWindow(game, c)
  expect(road.event?.id).toBe('thunder-fire')
  const leader = road.offers[0].stop
  expect(leader.kind).toBe('leader')
  let next = choose(c, choice)
  if (choice === 'fight') {
    const input = journeyBattleInput(game, next)
    expect(journeyBattleInput(game, reload(next))).toEqual(input)
    expect(input.players[0]).toHaveProperty('team.length', 2)
    expect(input.players[1]).toHaveProperty('team.length', 6)
    const battle = createHostBattle(catalog, { ...input, controllers: {} })
    const system = new LocalBattleSystem(battle, catalog)
    const observer = observeBattle(game, next.run, system)
    try {
      await system.ready()
      await system.waitForPendingDecision()
      await system.submitAction({ type: 'surrender', player: battle.playerB.id })
      next = reload((await observer.settle(next)).campaign)
      expect(next.profile.unlockedFusions).toEqual(['expedition:pet_kaiyi'])
      expect(next.run.modifiers).toEqual({ relics: c.run.modifiers.relics, 'potion.rage': 1, 'nectar.honey': 2 })
      expect(next.run.previousLead).toBe(c.run.team[1].id)
    } finally {
      observer.dispose()
      await system.cleanup()
    }
  } else expect(next.run.modifiers).toMatchObject(pendingEffects)
  expect(next.run.wins).toBe(c.run.wins)
  expect(next.run.contract).toBeUndefined()
  const after = roadWindow(game, next)
  expect(after.event).toBeUndefined()
  expect(after.offers[0].stop).toEqual(leader)
  after.actions.execute(after.proceed(after.offers[0].key))
  expect(reload(after.actions.checkpoint.state).run.phase).toMatchObject({
    kind: 'battle',
    encounter: { kind: 'leader' },
  })
})

it('雷鸣炎破之战只派出雷伊和凯萨连续面对六只，胜利永久解锁合体', async () => {
  const { c, choose, game, reload, win } = thunderChallenge()
  expect(fusionOptions(game, c)).toEqual([])
  expect(roadWindow(game, c).event?.options[0].detail).toContain('永久解锁')
  const start = choose(c, 'fight')
  const input = journeyBattleInput(game, start)
  expect(input.options?.format).toBe('doubles')
  expect(input.players[0]).toMatchObject({ team: [{ species: 'pet_leiyi' }, { species: 'pet_kaisa' }] })
  expect(input.players[1]).toHaveProperty('team.length', 6)
  const won = await win(start)
  expect(reload(won).profile.unlockedFusions).toEqual(['expedition:pet_kaiyi'])
  expect(won.profile.tickets).toEqual(c.profile.tickets)
  expect(won.run.report?.eventCandy).toBeUndefined()
  for (const key of ['leiyi', 'kaisa']) expect(won.profile.collection[key].candy).toBe(c.profile.collection[key].candy)
  expect(won.run.team.map(m => m.id)).toEqual(c.run.team.map(m => m.id))
  expect(won.run.seenEvents).toContain('thunder-fire')

  const market = marketWindow(game, won)
  market.actions.execute(market.pass())
  const next = reload(market.actions.checkpoint.state)
  const { pair, moves, rule, active } = fusionOptions(game, next)[0]
  expect(active).toBe(false)
  const road = roadWindow(game, next)
  road.actions.execute(road.fusion({ species: rule.species, members: [pair[0].id, pair[1].id], moves, active: true }))
  expect(expeditionTeam(game, reload(road.actions.checkpoint.state).run).at(-1)?.species).toBe(rule.species)
})

it('已解锁凯伊时复战受普通事件冷却限制，首领前不补邀，谢绝不发奖', () => {
  const { c, game, choose } = thunderChallenge(true)
  const passed = choose(c, 'pass')
  expect(passed.profile).toEqual(c.profile)
  expect(passed.run.seenEvents).toContain('thunder-fire')
  expect(passed.run.eventPace).toMatchObject({ gap: 0, history: ['challenge'] })
  c.run.eventPace = { gap: 0, history: ['challenge'] }
  expect(roadWindow(game, c).event).toBeUndefined()
  c.run.wins = breaks[6] - 1
  c.run.eventPace = { gap: 25, history: [] }
  expect(roadWindow(game, c).event).toBeUndefined()
})

it('凯伊复战分开出战，胜利保留合体并获得一张高级扭蛋券和两只各一颗糖果', async () => {
  const { c, choose, game, reload, win } = thunderChallenge(true)
  const { pair, moves, rule } = fusionOptions(game, c)[0]
  const road = roadWindow(game, c)
  road.actions.execute(road.fusion({ species: rule.species, members: [pair[0].id, pair[1].id], moves, active: true }))
  const joined = reload(road.actions.checkpoint.state)
  const invite = roadWindow(game, joined).event
  expect(invite?.id).toBe('thunder-fire')
  expect(invite?.options[0].detail).toContain('分开出战')
  expect(invite?.options[0].detail).not.toContain('解锁')
  expect(invite?.options[0].detail).toContain('高级扭蛋券 ×1')
  expect(invite?.options[0].detail).toContain('各得 1 颗糖果')
  const start = choose(joined, 'fight')
  const input = journeyBattleInput(game, start)
  expect(input.players[0]).toMatchObject({ team: [{ species: 'pet_leiyi' }, { species: 'pet_kaisa' }] })
  expect(input.players[1]).toHaveProperty('team.length', 6)
  const won = await win(start)
  expect(won.profile.unlockedFusions).toEqual([rule.species])
  expect(won.profile.tickets).toEqual({ ...c.profile.tickets, premium: c.profile.tickets.premium + 1 })
  expect(won.profile.itemDiscoveries).toContain('voucher.premium')
  for (const key of ['leiyi', 'kaisa'])
    expect(won.profile.collection[key].candy).toBe(c.profile.collection[key].candy + 1)
  expect(won.profile.collection.dilan.candy).toBe(c.profile.collection.dilan.candy)
  expect(won.run.report?.tickets).toEqual({ premium: 1 })
  expect(won.run.report?.eventCandy).toEqual({ leiyi: 1, kaisa: 1 })
  expect(won.run.fusion).toEqual(joined.run.fusion)
  expect(expeditionTeam(game, won.run).at(-1)?.species).toBe(rule.species)
  const market = marketWindow(game, won)
  market.actions.execute(market.pass())
  const next = reload(market.actions.checkpoint.state)
  const [later] = openSlots(game.world!, next.run)
  expect(later).toBeDefined()
  next.run.wins = later
  next.run.eventPace = { gap: 25, history: [] }
  expect(roadWindow(game, next).event).toBeUndefined()
})

it('凯伊六项个体值分别取高，性格和努力值随队伍顺序变化', () => {
  const { c, game, reload, choose } = thunderChallenge(true)
  const [, ray, fire] = c.run.team
  ray.ivs = { hp: 31, atk: 10, def: 29, spa: 12, spd: 27, spe: 14 }
  fire.ivs = { hp: 9, atk: 30, def: 11, spa: 28, spd: 13, spe: 26 }
  const ivs = { hp: 31, atk: 30, def: 29, spa: 28, spd: 27, spe: 26 }
  fire.nature = 'Modest'
  ray.evs.atk = 80
  fire.evs.spa = 100
  const original = structuredClone(c.run.team)
  const { rule, moves } = fusionOptions(game, c)[0]
  const road = roadWindow(game, c)
  road.actions.execute(road.fusion({ species: rule.species, members: [ray.id, fire.id], moves, active: true }))
  const joined = reload(road.actions.checkpoint.state)
  expect(expeditionTeam(game, joined.run)[1]).toMatchObject({ ivs, nature: ray.nature, evs: ray.evs })
  expect(joined.run.team).toEqual(original)

  const reorder = roadWindow(game, joined)
  reorder.actions.execute(reorder.reorder(fire.id, 1))
  const swapped = reload(reorder.actions.checkpoint.state)
  const expected = { species: rule.species, ivs, nature: fire.nature, evs: fire.evs }
  expect(expeditionTeam(game, swapped.run)[1]).toMatchObject(expected)
  const next = roadWindow(game, choose(swapped, 'pass'))
  next.actions.execute(next.proceed(next.offers[0].key))
  expect(journeyBattleInput(game, next.actions.checkpoint.state).players[0]).toHaveProperty(
    'team.1',
    expect.objectContaining(expected),
  )
})

it('凯伊只能选两只当前装备的非必杀技，解体重组也不能带回卸下的技能', () => {
  const { c, game, reload } = thunderChallenge(true)
  const [, ray, fire] = c.run.team
  const flash = { member: ray.id, skill: 'skill_shanguangji' }
  const punch = { member: fire.id, skill: 'skill_huoquan' }
  ray.unequipped = ['skill_chongdian']
  const { pool, rule } = fusionOptions(game, c)[0]
  expect(pool).toEqual([{ member: ray.id, skill: 'skill_fengchidianche' }, punch])
  const setup = {
    species: rule.species,
    members: [ray.id, fire.id] as [string, string],
    moves: [flash, punch],
    active: true,
  }
  const road = roadWindow(game, c)
  expect(road.actions.canExecute(road.fusion(setup))).toBe(false)
  expect(() => auditCampaign(game, { ...c, run: { ...c.run, fusion: setup } })).toThrow('Invalid fusion move')
  expect(
    road.actions.canExecute(road.fusion({ ...setup, moves: [{ member: ray.id, skill: 'skill_chongdian' }] })),
  ).toBe(false)
  road.actions.execute(road.equip(ray.id, flash.skill))
  const ready = roadWindow(game, reload(road.actions.checkpoint.state))
  ready.actions.execute(ready.fusion(setup))
  const joined = reload(ready.actions.checkpoint.state)
  expect(expeditionTeam(game, joined.run).at(-1)?.skills).toEqual([flash.skill, punch.skill, rule.climax])

  joined.run.team[1] = adjustMoves(game.index, joined.run.team[1], flash.skill)!
  const restored = reload(joined)
  expect(fusionOptions(game, restored)[0].moves).toEqual([punch])
  expect(expeditionTeam(game, restored.run).at(-1)?.skills).toEqual([punch.skill, rule.climax])
  const back = roadWindow(game, restored)
  expect(back.actions.canExecute(back.fusion(setup))).toBe(false)
  back.actions.execute(back.fusion({ ...setup, active: false, moves: [punch] }))
  const split = roadWindow(game, reload(back.actions.checkpoint.state))
  expect(split.actions.canExecute(split.fusion(setup))).toBe(false)
})

it('凯伊在原位跟随回忆和升级换招，换掉未选技能不改配招', () => {
  const { c, game, reload, choose } = thunderChallenge(true)
  const [, ray, fire] = c.run.team
  const flash = 'skill_shanguangji'
  const charge = 'skill_chongdian'
  const blade = 'skill_baiguangren'
  ray.forgotten = [flash]
  ray.skills.unshift(blade)
  ray.gems = { force: [blade] }
  const { rule, moves } = fusionOptions(game, c)[0]
  c.run.fusion = { species: rule.species, members: [ray.id, fire.id], active: true, moves }
  const mushroom = game.rewards.item('memory-mushroom')
  const recall = recallWindow(game, mushroom.apply(c, ray.id, game.rewards.benefits(c.run), game))
  recall.actions.execute(recall.learn(flash, blade))
  const recalled = reload(recall.actions.checkpoint.state)
  const selected = [flash, 'skill_huoquan', 'skill_fengchidianche', rule.climax]
  const form = expeditionTeam(game, recalled.run)[1]
  expect(form.skills).toEqual(selected)
  expect(form.gems).toEqual({})
  expect(recalled.run.team[1].gems).toEqual({ force: [blade] })
  expect(c.run.fusion.moves[0].skill).toBe(blade)

  const [rayNow, fireNow] = recalled.run.team.slice(1)
  fireNow.skills.unshift('skill_baoyan')
  recalled.run.report = {
    income: 0,
    tickets: {},
    hatched: [],
    growth: [rayNow, fireNow].map(m => ({
      member: m.id,
      species: m.species,
      level: m.level,
      moves: [m === rayNow ? charge : 'skill_huanghuo'],
      equipped: [],
    })),
  }
  const road = roadWindow(game, recalled)
  road.actions.execute(road.replaceNewMove(fire.id, 'skill_huanghuo', 'skill_baoyan'))
  expect(expeditionTeam(game, road.actions.checkpoint.state.run)[1].skills).toEqual(selected)
  const next = roadWindow(game, reload(road.actions.checkpoint.state))
  next.actions.execute(next.replaceNewMove(ray.id, charge, flash))
  const ready = roadWindow(game, choose(next.actions.checkpoint.state, 'pass'))
  ready.actions.execute(ready.proceed(ready.offers[0].key))
  const input = journeyBattleInput(game, reload(ready.actions.checkpoint.state))
  expect(input.players[0]).toHaveProperty('team.1.skills', [charge, ...selected.slice(1)])
})

it('凯伊解体后营地取消回忆不改配招，确认替换为必杀也不重新合体或继承必杀', () => {
  const { c } = thunderChallenge(true)
  const game = { ...content, events: [event('camp')] }
  c.run.path = regions.slice(0, 5)
  c.run.wins = breaks[5]
  const [, ray, fire] = c.run.team
  const climax = fire.skills.pop()!
  const { rule, moves } = fusionOptions(game, c)[0]
  c.run.fusion = { species: rule.species, members: [ray.id, fire.id], active: false, moves }
  const camp = roadWindow(game, c)
  camp.actions.execute(camp.choose('recall/' + fire.id))
  const cancel = recallWindow(game, camp.actions.checkpoint.state)
  cancel.actions.execute(cancel.stop())
  expect(cancel.actions.checkpoint.state.run.fusion).toEqual(c.run.fusion)
  const recall = recallWindow(game, camp.actions.checkpoint.state)
  recall.actions.execute(recall.learn(climax, 'skill_huoquan'))
  const done = recall.actions.checkpoint.state
  expect(done.run.fusion?.active).toBe(false)
  expect(done.run.team[2].skills).toEqual([climax])
  expect(fusionOptions(game, done)[0].moves).toEqual([{ member: ray.id, skill: 'skill_fengchidianche' }])
})

it('合体后的传授不重复选中同招，也不会抢走原来源的宝石', () => {
  const { c, game, reload } = thunderChallenge(true)
  const [, ray, fire] = c.run.team
  const punch = 'skill_huoquan'
  fire.gems = { force: [punch] }
  const { rule, moves } = fusionOptions(game, c)[0]
  c.run.fusion = { species: rule.species, members: [ray.id, fire.id], active: true, moves }
  const item = game.rewards.item('skill-transfer')
  const learn = recallWindow(game, item.apply(c, ray.id, game.rewards.benefits(c.run), game))
  learn.actions.execute(learn.learn(punch, 'skill_fengchidianche'))
  const after = reload(learn.actions.checkpoint.state)
  expect(after.run.team[1].taught).toEqual([punch])
  expect(after.run.fusion?.moves).toEqual([{ member: fire.id, skill: punch }])
  expect(expeditionTeam(game, after.run)[1]).toMatchObject({ skills: [punch, rule.climax], gems: { force: [punch] } })
})

it('合体后给原队员装宝石，凯伊实战只继承所选招式的加成，同种不屈取高，解体后各自保留', () => {
  const { c, game, reload, choose } = thunderChallenge(true)
  c.run.team.push(c.run.team.shift()!)
  const [ray, fire] = c.run.team
  c.run.lead = ray.id
  ray.skills.unshift('skill_shanguangji')
  ray.partnerGems = { survival: 1 }
  fire.partnerGems = { survival: 1 }
  const { rule, pool } = fusionOptions(game, c)[0]
  const moves = pool.filter(m => m.skill !== 'skill_shanguangji')
  const road = roadWindow(game, c)
  road.actions.execute(road.fusion({ species: rule.species, members: [ray.id, fire.id], moves, active: true }))
  let joined = reload(road.actions.checkpoint.state)
  function socket(id: string, target: string) {
    const item = game.rewards.item(id)
    expect(item.targets(joined.run)).toContain(target)
    joined = reload(item.apply(joined, target, game.rewards.benefits(joined.run)))
  }
  socket('aim.force', ray.id + '/skill_shanguangji')
  socket('aim.efficient', ray.id + '/skill_fengchidianche')
  socket('aim.haste', fire.id + '/skill_huoquan')
  socket('partner.survival', fire.id)
  expect(game.rewards.item('aim.heavy').targets(joined.run)).not.toContain(fire.id + '/skill_huoquan')
  expect(expeditionTeam(game, joined.run)[0].gems).toEqual({
    efficient: ['skill_fengchidianche'],
    haste: ['skill_huoquan'],
  })

  const next = roadWindow(game, choose(joined, 'pass'))
  next.actions.execute(next.proceed(next.offers[0].key))
  const battle = createHostBattle(catalog, journeyBattleInput(game, reload(next.actions.checkpoint.state)))
  try {
    expect(battle.phaseManager.run(new BattleStartPhase(battle)).success).toBe(true)
    const kaiyi = battle.playerA.activePet
    expect(kaiyi.skills).toMatchObject([
      { baseId: 'skill_fengchidianche', rage: 10 },
      { baseId: 'skill_huoquan', rage: 25, priority: 1 },
      { baseId: rule.climax, rage: 100 },
    ])
    const foe = battle.playerB.activePet
    const skill = foe.skills[0]
    for (const hp of [1, 1, 0]) {
      const use = new UseSkillContext(new TurnContext(battle), battle.playerB, foe, skill.target, skill)
      dealDamage(new DamageContext(use, skill, kaiyi, 10000, DamageType.Physical))
      expect(kaiyi.currentHp).toBe(hp)
    }
  } finally {
    battle.cleanup()
  }

  const back = roadWindow(game, joined)
  back.actions.execute(back.fusion({ ...joined.run.fusion!, active: false }))
  const split = reload(back.actions.checkpoint.state)
  expect(expeditionTeam(game, split.run).slice(0, 2)).toMatchObject([
    {
      id: ray.id,
      gems: { force: ['skill_shanguangji'], efficient: ['skill_fengchidianche'] },
      partnerGems: { survival: 1 },
    },
    { id: fire.id, gems: { haste: ['skill_huoquan'] }, partnerGems: { survival: 2 } },
  ])
})

it('凯伊共用两只原招、按来源继承宝石，合体和解体不改变原配招或体力', async () => {
  const { c, game, reload, win, choose } = thunderChallenge(true)
  c.run.team.push(c.run.team.shift()!)
  c.run.lead = c.run.team[0].id
  const [thunder, fire] = c.run.team
  thunder.hp = 0.6
  fire.hp = 0.8
  thunder.gems = { force: ['skill_fengchidianche'] }
  fire.gems = { force: ['skill_huoquan'] }
  thunder.partnerGems = { resolve: 2 }
  fire.partnerGems = { resolve: 1, survival: 1 }
  const options = fusionOptions(game, c)[0]
  const draft = {
    species: 'expedition:pet_kaiyi',
    members: [thunder.id, fire.id] as [string, string],
    moves: options.moves,
    active: true,
  }
  const w = roadWindow(game, c)
  expect(
    w.actions.canExecute(w.fusion({ ...draft, moves: [{ member: fire.id, skill: 'skill_fengchidianche' }] })),
  ).toBe(false)
  w.actions.execute(w.fusion(draft))
  const joined = reload(w.actions.checkpoint.state)
  const locked = structuredClone(joined)
  delete locked.profile.unlockedFusions
  expect(() => auditCampaign(game, locked)).toThrow('Unavailable fusion pair')
  const [form, other] = expeditionTeam(game, joined.run)
  expect(form.skills).toEqual(['skill_fengchidianche', 'skill_huoquan', 'expedition:skill_leimingyanpozhan'])
  expect(form.gems).toEqual({ force: ['skill_fengchidianche', 'skill_huoquan'] })
  expect(form.partnerGems).toEqual({ resolve: 2, survival: 1 })
  expect(other.id).toEqual(c.run.team[2].id)
  expect(form.hp).toBeGreaterThan(0.6)
  expect(form.hp).toBeLessThan(0.8)
  const back = roadWindow(game, joined)
  back.actions.execute(back.fusion({ ...draft, active: false }))
  expect(reload(back.actions.checkpoint.state).run.team).toEqual(c.run.team)
  const r = roadWindow(game, choose(joined, 'pass'))
  r.actions.execute(r.proceed(r.offers[0].key))
  const start = reload(r.actions.checkpoint.state)
  const input = journeyBattleInput(game, start)
  expect(input.players[0]).toHaveProperty('team.length', 2)
  const won = await win(start)
  expect(won.run.team[0].hp).toBe(won.run.team[1].hp)
  expect(won.run.team.map(m => m.skills)).toEqual(c.run.team.map(m => m.skills))
  expect(won.run.fusion).toEqual(draft)
})

it.each([false, true])('雷鸣炎破之战读档可重打，投降后不发奖且本局不再邀战，已解锁 %s', async unlocked => {
  const { c: original, choose, game, reload } = thunderChallenge(unlocked)
  const c = withBattleEffects(original)
  const start = choose(c, 'fight')
  const battle = createHostBattle(catalog, journeyBattleInput(game, start))
  const system = new LocalBattleSystem(battle, catalog)
  const observer = observeBattle(game, start.run, system)
  try {
    await system.ready()
    await system.waitForPendingDecision()
    await system.submitAction(chooseAction(battle.playerA, battlePolicies.offensive))
    await system.waitForPendingDecision()
    expect(journeyBattleInput(game, reload(start))).toEqual(journeyBattleInput(game, choose(c, 'fight')))
    await system.submitAction({ type: 'surrender', player: battle.playerA.id })
    const lost = reload((await observer.settle(start)).campaign)
    expect(lost.profile).toEqual(c.profile)
    expect(lost.run.modifiers).toMatchObject(pendingEffects)
    expect(lost.run).toMatchObject({ wins: c.run.wins, team: c.run.team, phase: { kind: 'road' } })
    expect(roadWindow(game, lost).event).toBeUndefined()
    lost.run.wins = breaks[6] - 1
    expect(roadWindow(game, reload(lost)).event).toBeUndefined()
  } finally {
    observer.dispose()
    await system.cleanup()
  }
})

it('影灵兽在能源之潮认出两兄弟，凯伊能斩断影钩并继续追踪', () => {
  const ctx = clueContext('shadow')
  const shadow = event('trace-shadow')
  const run = ctx.current.run
  expect(shadow.invitationText?.(run)).toBeUndefined()
  const { c } = thunderChallenge()
  const [, ray, kaiser] = c.run.team
  run.team = [ray, kaiser]
  expect(shadow.invitationText?.(run)).toContain('叫醒我')
  expect(shadow.offer(ctx)?.options.some(o => o.key === 'sever')).toBe(true)
  run.fusion = {
    species: 'expedition:pet_kaiyi',
    active: true,
    members: [ray.id, kaiser.id],
    moves: [{ member: ray.id, skill: ray.skills[0] }],
  }
  const clue = shadow.offer(ctx)!
  expect(clue.options.map(o => o.key)).toEqual(['track', 'decline'])
  expect(clue.options[0].contract?.stages[0].title).toBe('影灵兽的试炼')
  expect(clue.options[0].apply(ctx.current).run.modifiers.rally).toBe(true)
  expect(shadow.invitationText?.(run)).toContain('谁也别想先倒下')
  run.fusion.active = false
  expect(shadow.invitationText?.(run)).toContain('叫醒我')
})

function kaiyiBattle() {
  const { c, game, choose } = thunderChallenge(true)
  c.run.team.push(c.run.team.shift()!)
  const [ray, fire] = c.run.team
  ray.skills.push('skill_shanguangji')
  c.run.lead = ray.id
  c.run.fusion = {
    species: 'expedition:pet_kaiyi',
    members: [ray.id, fire.id],
    active: true,
    moves: [
      { member: ray.id, skill: 'skill_shanguangji' },
      { member: fire.id, skill: 'skill_huoquan' },
    ],
  }
  const road = roadWindow(game, choose(c, 'pass'))
  road.actions.execute(road.proceed(road.offers[0].key))
  const input = journeyBattleInput(game, road.actions.checkpoint.state)
  return createHostBattle(catalog, { ...input, options: { ...input.options, dualElements: true } })
}

it.each([
  [true, 65],
  [false, 50],
] as const)('凯伊继承共鸣宝石，传授的火海按本场双属性规则判定本系（双属性 %s）', (dualElements, chance) => {
  const { c, game, choose } = thunderChallenge(true)
  c.run.team.push(c.run.team.shift()!)
  const [ray, fire] = c.run.team
  c.run.lead = ray.id
  fire.taught = ['skill_huohai']
  fire.skills.unshift('skill_huohai')
  fire.partnerGems = { resonance: 1 }
  c.run.fusion = {
    species: standardFusions[0].species,
    members: [ray.id, fire.id],
    active: true,
    moves: [{ member: fire.id, skill: 'skill_huohai' }],
  }
  const [form] = expeditionTeam(game, c.run)
  const rules = { ...game.index, dualElements }
  const benefits = game.rewards.benefits(c.run)
  expect(resonanceGem.available!(form, rules, benefits)).toBe(dualElements)
  const star = probabilityGems([]).find(gem => gem.id === 'starlight')!
  expect(star.detailFor!(form, 'skill_huohai', rules, benefits)).toContain(chance + '%')
  const road = roadWindow(game, choose(c, 'pass'))
  road.actions.execute(road.proceed(road.offers[0].key))
  const input = journeyBattleInput({ ...game, index: rules }, road.actions.checkpoint.state)
  const battle = createHostBattle(catalog, input)
  try {
    expect(battle.phaseManager.run(new BattleStartPhase(battle)).success).toBe(true)
    const skill = battle.playerA.activePet.skills[0]
    expect(skill.baseId).toBe('skill_huohai')
    const [gate] = sdk.skillParameters(skill, { role: 'triggerChance' })
    expect(catalog.parametersFor(gate.effectId)!.read(battle.configSystem, gate.address, skill)).toBe(chance)
  } finally {
    battle.cleanup()
  }
})

it('凯伊首发和换入时怒气保底 25，离场后不保护队友', () => {
  const battle = kaiyiBattle()
  try {
    expect(battle.phaseManager.run(new BattleStartPhase(battle)).success).toBe(true)
    const side = battle.playerA
    const [kaiyi, reserve] = side.team
    const trait = () => kaiyi.marks.filter(m => m.isActive && m.baseId === standardFusions[0].openingMark)
    expect(trait()).toHaveLength(1)
    const turn = new TurnContext(battle)
    expect(side.currentRage).toBe(25)
    side.currentRage = 70
    changeRage(new RageContext(turn, side, 'effect', 'reduce', 65))
    expect(side.currentRage).toBe(25)
    changeRage(new RageContext(turn, side, 'effect', 'setting', 0))
    expect(side.currentRage).toBe(25)
    expect(battle.phaseManager.run(new SwitchPetPhase(new SwitchPetContext(turn, side, reserve))).success).toBe(true)
    changeRage(new RageContext(turn, side, 'effect', 'setting', 0))
    expect(side.currentRage).toBe(0)
    expect(battle.phaseManager.run(new SwitchPetPhase(new SwitchPetContext(turn, side, kaiyi))).success).toBe(true)
    expect(trait()).toHaveLength(1)
    expect(side.currentRage).toBe(25)
  } finally {
    battle.cleanup()
  }
})

it('合体后改戴复苏不再获得瞬杀，相同纹章只继承一次', () => {
  const { c, game } = thunderChallenge(true)
  const [, ray, fire] = c.run.team
  ray.emblem = 'mark_emblem_juexing'
  fire.emblem = 'mark_emblem_yangyan'
  const { rule, moves } = fusionOptions(game, c)[0]
  c.run.fusion = { species: rule.species, members: [ray.id, fire.id], active: true, moves }
  expect(fusionOptions(game, c)[0].bonusMark).toBe('mark_shunsha')
  for (const member of [fire, ray]) {
    member.emblem = revivalEmblem
    member.blessing = 'revival'
    const [form] = fusionOptions(game, c)
    expect(form.bonusMark).toBeUndefined()
    expect(form.emblems).toEqual(member === fire ? ['mark_emblem_juexing', revivalEmblem] : [revivalEmblem])
  }
})

it.each([false, true])('凯伊两枚纹章均生效，读档后攻击命中才有 5% 瞬杀（凯萨在前 %s）', async fireFirst => {
  const { c, game, choose, reload } = thunderChallenge(true)
  const [reserve, ray, fire] = c.run.team
  ray.skills.unshift('skill_leishenjuexing', 'skill_shanguangji')
  fire.skills.unshift('skill_huanghuo')
  c.run.team = fireFirst ? [fire, ray, reserve] : [ray, fire, reserve]
  c.run.lead = c.run.team[0].id
  const { rule, pair, moves } = fusionOptions(game, c)[0]
  c.run.fusion = { species: rule.species, members: [pair[0].id, pair[1].id], active: true, moves }
  c.run.modifiers.relics = { 'bare-ring': 1, 'emblem-hammer': 2 }
  const emblem = game.rewards.item('emblem')
  const equip = (state: Journey, target: string) =>
    reload(emblem.apply(state, target, game.rewards.benefits(state.run)))
  const single = equip(c, fire.id + '/mark_emblem_yangyan')
  expect(fusionOptions(game, single)[0]).toMatchObject({ emblems: ['mark_emblem_yangyan'], bonusMark: undefined })
  expect(expeditionTeam(game, single.run)[0].emblem).toBe('mark_emblem_yangyan')
  const both = equip(single, ray.id + '/mark_emblem_juexing')
  const expected = both.run.team.slice(0, 2).map(m => m.emblem)
  expect(fusionOptions(game, both)[0]).toMatchObject({ emblems: expected, bonusMark: 'mark_shunsha' })
  const road = roadWindow(game, choose(both, 'pass'))
  road.actions.execute(road.proceed(road.offers[0].key))
  const input = journeyBattleInput(game, reload(road.actions.checkpoint.state))
  expect(input.options?.opening?.pets?.[c.run.lead].marks).toContainEqual(
    expect.objectContaining({ baseId: 'expedition/combat-relics', params: expect.objectContaining({ hpPercent: 30 }) }),
  )
  const start = createHostBattle(catalog, input)
  const host = new LocalBattleSystem(start, catalog)
  let snapshot
  try {
    await host.ready()
    await host.waitForPendingDecision()
    snapshot = catalog.snapshot(start)
  } finally {
    await host.cleanup()
  }
  const battle = catalog.restore(snapshot)
  const random = vi.spyOn(battle, 'random').mockReturnValue(0.5)
  try {
    const side = battle.playerA
    const [actor, bench] = side.team
    for (const pet of [bench, actor]) {
      expect(
        battle.phaseManager.run(new SwitchPetPhase(new SwitchPetContext(new TurnContext(battle), side, pet))).success,
      ).toBe(true)
    }
    for (const id of [...expected, 'mark_shunsha', rule.openingMark])
      expect(actor.marks.filter(m => m.isActive && m.baseId === id)).toHaveLength(1)
    const foe = battle.playerB.activePet
    foe.attributeSystem.updateBaseValue('maxHp', 100000)
    foe.currentHp = foe.stat.maxHp
    function cast(id: string, missPriority?: number) {
      const skill = actor.skills.find(s => s.baseId === id)!
      side.currentRage = side.maxRage
      const ctx = new UseSkillContext(new TurnContext(battle), side, actor, skill.target, skill)
      if (missPriority !== undefined) ctx.setSureMiss(missPriority)
      expect(battle.phaseManager.run(new SkillPhase(ctx)).success).toBe(true)
      return ctx.landedHitCount
    }
    cast('skill_leishenjuexing')
    expect(actor.marks.find(m => m.baseId === 'mark_leishenjuexing')?.duration).toBe(4)
    expect(cast('skill_huanghuo', 1)).toBe(0)
    expect(cast('skill_shanguangji')).toBe(1)
    random.mockReturnValue(0.05)
    expect(cast('skill_huanghuo', 1)).toBe(1)
    expect(foe.isAlive).toBe(true)
    random.mockReturnValue(0.049)
    expect(cast('skill_huanghuo', 100)).toBe(0)
    expect(foe.isAlive).toBe(true)
    expect(cast('skill_huanghuo')).toBe(1)
    expect(foe.isAlive).toBe(false)
  } finally {
    random.mockRestore()
    battle.cleanup()
  }
})

it('凯伊怒气超过 50 才免疫异常，不免疫中毒', () => {
  const battle = kaiyiBattle()
  try {
    expect(battle.phaseManager.run(new BattleStartPhase(battle)).success).toBe(true)
    const side = battle.playerA
    const pet = side.activePet
    const ctx = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, battle.playerB.activePet.skills[0])
    function apply(id: string) {
      addMark(new AddMarkContext(ctx, pet, catalog.getMark(id as baseMarkId), 1))
      return pet.marks.some(mark => mark.isActive && mark.baseId === id)
    }
    side.currentRage = 51
    expect(apply('mark_haipa')).toBe(false)
    expect(apply('mark_zhongdu')).toBe(true)
    side.currentRage = 50
    expect(apply('mark_haipa')).toBe(true)
  } finally {
    battle.cleanup()
  }
})

it('远征凯伊电火双本系，电火攻击命中切换天气，必杀不再尝试合体', () => {
  const battle = kaiyiBattle()
  try {
    expect(battle.phaseManager.run(new BattleStartPhase(battle)).success).toBe(true)
    const actor = battle.playerA
    expect(actor.activePet.elements).toEqual(['Electric', 'Fire'])
    function cast(id: string, hit = true) {
      const skill = actor.activePet.skills.find(s => s.baseId === id)!
      actor.currentRage = actor.maxRage
      battle.playerB.activePet.currentHp = 100000
      const ctx = new UseSkillContext(new TurnContext(battle), actor, actor.activePet, skill.target, skill)
      ctx.hitOverrides.push({ willHit: hit, priority: 1000 })
      expect(battle.phaseManager.run(new SkillPhase(ctx)).success).toBe(true)
      expect(ctx.landedHitCount).toBe(hit ? 1 : 0)
      return battle.marks.filter(m => m.isActive).map(m => m.baseId)
    }
    expect(cast('skill_shanguangji', false)).not.toContain('mark_global_yanre')
    expect(cast('skill_shanguangji')).toContain('mark_global_yanre')
    const marks = cast('skill_huoquan')
    expect(marks).toContain('mark_global_leibaotian')
    expect(marks).not.toContain('mark_global_yanre')
    expect(cast('expedition:skill_leimingyanpozhan')).toContain('mark_global_leibaotian')
    expect(actor.team).toHaveLength(2)
  } finally {
    battle.cleanup()
  }
})

it('限定出战的护送战分开派出合体成员，战后保留原配置', async () => {
  const { c, game, choose, reload } = sample('lantern-watch', 'grass')
  const { c: pair } = thunderChallenge()
  const [, ray, fire] = pair.run.team
  c.run.team.push(ray, fire)
  c.profile = { ...pair.profile, unlockedFusions: ['expedition:pet_kaiyi'] }
  c.run.fusion = {
    species: 'expedition:pet_kaiyi',
    members: [ray.id, fire.id],
    active: true,
    moves: [{ member: ray.id, skill: ray.skills[0] }],
  }
  const entered = choose(
    c,
    'fight',
    c.run.team.map(m => m.id),
  )
  const input = journeyBattleInput(game, entered)
  const battle = createHostBattle(catalog, input)
  expect(battle.playerA.team.slice(-2).map(m => m.id)).toEqual([ray.id, fire.id])
  const system = new LocalBattleSystem(battle, catalog)
  const observer = observeBattle(game, entered.run, system)
  try {
    await system.ready()
    await system.waitForPendingDecision()
    await system.submitAction({ type: 'surrender', player: battle.playerA.id })
    const result = reload((await observer.settle(entered)).campaign)
    expect(result.run.fusion).toEqual(c.run.fusion)
    expect(expeditionTeam(game, result.run).at(-1)?.species).toBe('expedition:pet_kaiyi')
  } finally {
    observer.dispose()
    await system.cleanup()
  }
})

it.each([
  ['grass-defense', 'grass', 'rescue'],
  ['water-source', 'water', 'mouth'],
  ['salun-checkpoint', 'fire', 'fight'],
])('only records the officer after winning %s', async (id, region, key) => {
  const { c, choose, win } = sample(id, region)
  const fight = choose(c, key)
  expect(fight.run.storyFlags).toBeUndefined()
  const won = await win(fight)
  expect(won.run.storyFlags).toContain('officer/' + (won.run.wins + 2))
  expect(event('officer-return').milestone!(won.run, won.profile)).toBe(false)
})

it.each([
  ['grass-defense', 'grass', 'guard', 'pet_dayandujiao'],
  ['water-source', 'water', 'bell', 'pet_azi'],
  ['water-source', 'water', 'tide', 'pet_azi'],
])('resolves %s / %s / %s separately from the grudge', async (id, region, key, species) => {
  const { c, choose, win, game } = sample(id, region)
  const fight = choose(c, key)
  expect(encounterRules(game, fight.run).continueOnDefeat).toBe(true)
  const won = await win(fight)
  expect(won.run.phase).toMatchObject({ kind: 'recruit', target: { species } })
  expect(won.run.storyFlags).toBeUndefined()
  if (key === 'bell') expect(won.run.coins).toBeGreaterThanOrEqual(c.run.coins + 200)
})

it('separates the alliance diversion from a successful defense without recruitment', async () => {
  const { c, choose, win, game } = sample('anti-salun', 'grass', undefined, inRegion('anti-salun', 'psychic'))
  const diversion = choose(c, 'scatter')
  expect(roadWindow(game, diversion).event?.text).toContain('绕几圈')
  expect(choose(diversion, 'scatter').run.storyFlags ?? []).not.toContain('convoy')
  const won = await win(choose(c, 'cover'))
  expect(won.run.phase.kind).not.toBe('recruit')
  expect(won.run.storyFlags).toContain('convoy')
  expect(won.run.coins).toBeGreaterThanOrEqual(c.run.coins + 300)
})

it('offers a single rematch after the delay, preserves the road on defeat and recruits the rookie on victory', async () => {
  const { c, choose, win, game, reload } = sample('officer-return', 'fire', undefined, undefined, c => {
    c.run.storyFlags = ['officer/22']
  })
  const early = { ...c, run: { ...c.run, storyFlags: ['officer/' + (c.run.wins + 1)] } }
  expect(roadWindow(game, early).event).toBeUndefined()
  expect(roadWindow(game, choose(c, 'pass')).event).toBeUndefined()
  const start = choose(c, 'fight')
  const input = journeyBattleInput(game, start)
  expect(input.players[1]).toMatchObject({ team: [{ species: 'pet_wuzhuangxiluo', emblem: 'mark_emblem_daodan' }] })
  expect(input.players[1]).not.toMatchObject({ team: [{ skills: expect.arrayContaining(['skill_mojiehebaodan']) }] })
  const won = await win(start)
  expect(won.run.phase).toMatchObject({ kind: 'recruit', target: { species: 'pet_xiluo' } })
  const battle = createHostBattle(catalog, input)
  const host = new LocalBattleSystem(battle, catalog)
  const observer = observeBattle(game, start.run, host)
  try {
    await host.ready()
    await host.waitForPendingDecision()
    await host.submitAction({ type: 'surrender', player: battle.playerA.id })
    const lost = reload((await observer.settle(start)).campaign)
    expect(lost.run).toMatchObject({ wins: c.run.wins, team: c.run.team, phase: { kind: 'road' } })
    expect(lost.profile.collection.xiluo).toBeUndefined()
    expect(roadWindow(game, lost).event).toBeUndefined()
  } finally {
    observer.dispose()
    await host.cleanup()
  }
})

it('uses an ice sentry or a uniform to enter the factory, and a patrol timetable to shorten the escort', () => {
  const { c } = sample('grass-defense', 'grass')
  const offer = (state: Journey, id: string, region: string) =>
    event(id).offer({
      current: state,
      content,
      world: content.world!,
      region,
      chapter: 0,
      camp: false,
      openSlots: [state.run.wins],
      rng: new GameRng('sentry'),
    })!
  c.run.coins = 100
  const ice = offer(c, 'frozen-sentry', 'ice')
  const help = ice.options.find(o => o.key === 'radio')!.next!.options.find(o => o.key === 'help')!
  const friend = help.next!.options[0].apply(c)
  expect(friend.run.coins).toBe(0)
  expect(friend.run.storyFlags).toContain('sentry-helped')
  const coat = ice.options.find(o => o.key === 'coat')!.next!.options[0].apply(c)
  const factory = (state: Journey) => offer(state, 'salun-factory', 'psychic').options
  expect(factory(c).map(o => o.key)).toEqual(['switch', 'data'])
  expect(factory(c)[0].contract!.stages[0].recruit).toBe('pet_zhongjiadujiao')
  const release = factory(coat)
    .find(o => o.key === 'disguise')!
    .next!.options[0].apply(coat)
  expect(release.run.storyFlags).not.toContain('uniform')
  expect(release.run.team.at(-1)?.species).toBe('pet_zhongjiadujiao')
  const rescued = factory(friend)
    .find(o => o.key === 'sentry')!
    .next!.options[0].next!.options[0].apply(friend)
  expect(rescued.run.team.at(-1)?.species).toBe('pet_zhongjiadujiao')
  const mission = (state: Journey) => offer(state, 'anti-salun', 'psychic').options[0].contract!.stages[0].objective
  expect(mission(c)).toEqual({ kind: 'retreat', turns: 4 })
  const scouted = offer(c, 'grass-defense', 'grass')
    .options.find(o => o.key === 'pass')!
    .next!.options[0].apply(c)
  expect(mission(scouted)).toEqual({ kind: 'retreat', turns: 2 })
})

it.each([46, 60])('武装昔洛 Lv.%i 使用通用策略，保留萨伦军火，必杀按等级开放', async level => {
  const { game, c } = sample('officer-return', 'fire', undefined, undefined, c => {
    c.run.storyFlags = ['officer/22']
  })
  const tuned = {
    ...game,
    world: compileWorld(
      game.index,
      game.forSpecies,
      { ...world, chapters: world.chapters.map(ch => ({ ...ch, first: level, last: level, challenge: level })) },
      game.world!.name,
    ),
  }
  const road = roadWindow(tuned, c)
  road.actions.execute(road.choose('fight'))
  const start = road.actions.checkpoint.state
  const rival = journeyBattleInput(tuned, start).players[1] as { team: { skills: string[] }[] }
  expect(rival.team[0].skills.includes('skill_mojiehebaodan')).toBe(level >= 60)
  expect(rival.team[0].skills).toContain('skill_salunjunhuo')
  expect(encounterRules(tuned, start.run).policy).toBe(encounterRules({ events: [] }, start.run).policy)
  const { moves } = await observeDuel(tuned, start, 3)
  expect(moves.length).toBeGreaterThan(0)
  for (const move of moves) expect(rival.team[0].skills).toContain(move.skill)
})
