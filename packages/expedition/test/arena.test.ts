import { expect, it } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { createContentCatalog } from '@arcadia-eternity/battle/engine'
import { createHostBattle, LocalBattleSystem } from '@arcadia-eternity/battle/host'
import { createCatalog, createEffects } from '@arcadia-eternity/data-pack-base/effects'
import {
  arenaBoard,
  arenaQuote,
  arenaRoster,
  exhibitionRound,
  exhibitionPurse,
  nextExhibitionRotation,
  type ExhibitionRotation,
  advanceExhibition,
  checkpointFor,
  continueOrdinaryEncounter,
  expeditionExtension as ext,
  experienceAt,
  journey,
  journeyBattleInput,
  launch,
  observeBattle,
  prepareExpedition,
  restore,
  roadWindow,
  standardCampaign,
  standardProgression,
  starterOptions,
  type Journey,
} from '../src'
import { jumpToRoad } from '../src/debug'
import { updateGrowthReport } from '../src/run/report'
import { expeditionBehaviors, expeditionThresholds } from '../src/standard/adaptation'
import { issueArenaCard, priceMatch, settleArena } from '../src/standard/arena'
import { program } from '../src/standard/arenaProgram'
import { arenaSamples } from '../src/standard/arenaSamples'
import { standardEvents } from '../src/standard/events'
import { advanceMember } from '../src/world/roster'
import { auditCampaign, config, data, groups, index } from './base'

const site = (species: string) => ({ species, location: species })
const entrants = ['zhikejji', 'mogu', 'shazhihe', 'loulan', 'abao', 'yuandan', 'baoxiaozong', 'huanhuan']
const families = [
  ...config.families.map(f =>
    f.id === 'sadan' ? { ...f, finale: { required: ['dilan'], roster: ['xiuxiu'], minimum: 1 } } : f,
  ),
  ...entrants.map(id => ({ id, starter: 'pet_' + id, cost: 2, discounts: [], common: [], rare: [], trial: [] })),
]
const game = prepareExpedition(
  {
    config: { ...config, families },
    groups,
    world: {
      ...standardProgression,
      revision: 'arena-test',
      origins: ['fire'],
      budget: 10,
      growth: [],
      invitations: [],
      regions: ['fire', 'sand', 'bug', 'wind'].map((id, i) => ({
        id,
        name: id,
        exits: i < 2 ? [i ? 'fire' : 'sand'] : undefined,
        common: [site('pet_qilu'), site('pet_xiaoshugen')],
        uncommon: [],
        leaders: [site('pet_buer')],
      })),
      stories: [
        {
          id: 'satan',
          title: '七宗炼狱',
          hint: '裂隙',
          warning: '变身',
          rare: [site('pet_buer'), site('pet_lanmiao')],
          guards: ['pet_qilu'],
          guardCount: 1,
          guardSite: '回廊',
          final: site('pet_sadan'),
          moves: ['skill_mingwangmieshi'],
        },
      ],
    },
    events: standardEvents(new Map()).filter(e => e.id === 'sand-arena'),
  },
  data,
  index.revision,
  index.effectIds,
)
const catalog = createContentCatalog(
  ext.extend(data),
  ext.revision,
  ext.effects(expeditionThresholds(createCatalog)),
  ({ marks }) => ({
    nativeExports: expeditionBehaviors(createEffects({ sdk, marks, id: key => key }), marks),
    actions: ext.actions,
    policies: ext.policies,
  }),
)
const owner = { platform: 'lamp', account: 'arena' } as const
function reload(c: Journey) {
  const cp = checkpointFor(game, owner, 1, c)
  return journey(restore(game, owner, JSON.parse(JSON.stringify(cp))).campaign)
}
function start(seed = 'sand-0', wins = 15, returning = true) {
  const campaign = standardCampaign(game, seed)
  if (returning) campaign.profile.sandArenaInvited = true
  const launched = launch(game, campaign, seed, [starterOptions(game, campaign.profile, 'dilan').choice])
  const c = jumpToRoad(game, launched, wins)
  c.run.coins = 1000
  return c
}
function choose(c: Journey, key: string) {
  const road = roadWindow(game, c, c.run.arena ? undefined : 'sand-arena')
  road.actions.execute(road.choose(key))
  return reload(road.actions.checkpoint.state)
}
async function play(c: Journey) {
  const host = new LocalBattleSystem(createHostBattle(catalog, journeyBattleInput(game, c)), catalog)
  const observer = observeBattle(game, c.run, host)
  try {
    await host.ready()
    const { campaign } = await observer.settle(c)
    await expect(observer.settle(c)).rejects.toThrow('Stale battle result')
    return reload(journey(campaign))
  } finally {
    observer.dispose()
    await host.cleanup()
  }
}

it('quotes each seating from its own decisive simulations, excluding void matches', () => {
  for (const id of Object.keys(program))
    for (const flipped of [false, true]) {
      const sample = arenaSamples[id + (flipped ? 'R' : '')]
      const decided = sample.total - sample.draw
      const card = priceMatch(id, flipped, 'test')
      if (id === 's20') {
        expect(decided).toBe(0)
        expect(card).toMatchObject({ red: 100, blue: 100, prop: { key: 'unison', price: 100 } })
        continue
      }
      expect(decided).toBeGreaterThan(0)
      function check(price: number, hits: number) {
        expect(price % 5).toBe(0)
        expect(price).toBeLessThanOrEqual(300)
        // The largest five-cent increment that stays within the return budget, subject to the price limits.
        if (price > 100) expect(price * hits).toBeLessThanOrEqual(96 * decided)
        if (price < 300) expect((price + 5) * hits).toBeGreaterThan(96 * decided)
      }
      expect(sample.red / decided).toBeGreaterThanOrEqual(0.32)
      expect(sample.red / decided).toBeLessThanOrEqual(0.68)
      check(card.red, sample.red)
      check(card.blue, decided - sample.red)
      if (card.prop) {
        const hits = sample.props[card.prop.key]
        expect(hits / decided).toBeGreaterThanOrEqual(0.32)
        expect(hits / decided).toBeLessThanOrEqual(0.68)
        check(card.prop.price, hits)
      }
    }
})

it('guarantees the first invitation across the ordinary event cooldown, once per profile', () => {
  const c = start('first-invitation', 11, false)
  c.run.eventPace = { gap: 0, history: [] }
  const offer = roadWindow(game, c)
  expect(offer.event?.id).toBe('sand-arena')
  offer.actions.execute(offer.choose('pass'))
  const passed = reload(offer.actions.checkpoint.state)
  expect(passed.profile.sandArenaInvited).toBe(true)
  expect(passed.run.eventPace).toEqual(c.run.eventPace)
  expect(passed.run.arena).toBeUndefined()
  const next = { ...c, profile: passed.profile }
  expect(roadWindow(game, next).event).toBeUndefined()
  expect(choose(next, 'enter').run.arena?.premiere).toBeUndefined()
})

it.each([
  ['premiere-0', true, true],
  ['premiere-1', false, false],
] as const)(
  'keeps the first sand finale through reload and resolves the flight via actual combat for %s',
  async (seed, flipped, propHit) => {
    const current = start(seed, 15, false)
    const offer = roadWindow(game, current)
    offer.actions.execute(offer.choose('enter'))
    const first = reload(offer.actions.checkpoint.state)
    expect(first.profile.sandArenaInvited).toBe(true)
    expect(arenaBoard(first.run).id).toMatch(/^n/)
    const second = choose(first, 'skip')
    expect(arenaBoard(second.run).id).toMatch(/^s([1-9]|1[1-5])$/)
    const last = choose(second, 'skip')
    expect(arenaBoard(last.run)).toMatchObject({ id: 's17', flipped, final: true, round: 3 })
    auditCampaign(game, last)
    const result = await play(choose(last, 'watch'))
    expect(arenaBoard(result.run).line).toContain('山提前站稳了')
    expect(arenaBoard(result.run).result).toMatchObject({ winner: flipped ? 'red' : 'blue', propHit })
  },
)

it('keeps the ordinary draw for a fresh exhibition and carries the purse on renewal', () => {
  const show = exhibitionRound(game, 'first-show')
  function draw(seed: string) {
    const ordinary = start(seed)
    ordinary.run.wins = 0
    return issueArenaCard(ordinary.run, 100, 'regular').matches
  }
  expect(show.run.arena!.matches).toEqual(draw('first-show'))
  expect(show.run.arena!.premiere).toBeUndefined()
  expect(arenaBoard(show.run)).toMatchObject({ exhibition: true, free: true, final: false, remaining: 6 })
  expect(() => exhibitionRound(game, 'early', show)).toThrow('Unfinished exhibition round')
  expect(() => checkpointFor(game, owner, 1, show)).toThrow()
  const quote = arenaQuote(show.run, 'red', 2)
  expect(quote).toMatchObject({ enabled: true, paid: 100, tickets: 0 })
  const paid = advanceExhibition(game, show, quote.key)
  const won = settleArena(paid, { winner: 'red', turns: 3, props: [], rolled: false, hp: 5 })
  expect(won.profile).toEqual(show.profile)
  expect(won.run.coins).toBe(exhibitionPurse - quote.paid + quote.payout)
  const second = advanceExhibition(game, won, 'next')
  expect(arenaBoard(second.run)).toMatchObject({ remaining: 4, round: 2, free: false })
  const last = advanceExhibition(game, second, 'skip')
  expect(arenaBoard(last.run)).toMatchObject({ remaining: 4, round: 3, final: true })
  expect(arenaQuote(last.run, 'blue', 1).paid).toBe(100)
  expect(() => advanceExhibition(game, last, 'skip')).toThrow()
  const watched = settleArena(advanceExhibition(game, last, 'watch'), {
    winner: 'draw',
    turns: 8,
    props: [],
    rolled: false,
    hp: 2,
  })
  const renewal = exhibitionRound(game, 'second-show', watched)
  expect(renewal.run.arena!.matches).toEqual(draw('second-show'))
  expect(renewal.run.arena!.matches).not.toEqual(show.run.arena!.matches)
  expect(renewal.run.coins).toBe(won.run.coins)
  expect(arenaBoard(renewal.run)).toMatchObject({ round: 1, remaining: 6, free: true, net: 0, tickets: 0 })
  expect(renewal.profile.sandArenaInvited).toBeUndefined()
})

it('only replaces the exhibition guest when due or repeated, leaving both ordinary matches and the expedition seed alone', () => {
  const fresh: ExhibitionRotation = { misses: 0, played: [] }
  const due: ExhibitionRotation = { misses: 2, played: ['s16', 's17', 's18', 's19'] }
  const featured = new Set(['s16', 's17', 's18', 's19', 's20'])
  const natural = new Set<string>()
  for (let i = 0; i < 60; i++) {
    const seed = 'guest-' + i
    const base = exhibitionRound(game, seed, undefined, fresh)
    const ordinary = issueArenaCard(base.run, 100, 'regular').matches
    expect(base.run.arena!.matches).toEqual(ordinary)
    const forced = exhibitionRound(game, seed, undefined, due).run.arena!.matches
    const index = ordinary.findIndex(m => program[m.id].weight)
    const guest = ordinary[index]
    natural.add(guest.id)
    expect(forced).toEqual(ordinary.map(m => (m === guest ? priceMatch('s20', guest.flipped, guest.seed) : m)))
    const partial: ExhibitionRotation = { ...due, misses: 1 }
    const other = exhibitionRound(game, seed, undefined, partial).run.arena!.matches
    expect(other).toEqual(featured.has(guest.id) ? forced : ordinary)
    expect(issueArenaCard(base.run, 100, 'regular').matches).toEqual(ordinary)
  }
  expect([...natural].some(id => featured.has(id) && id !== 's20')).toBe(true)
  expect([...natural].some(id => !featured.has(id))).toBe(true)
})

it('guarantees all five headliners in at most fifteen guest slots and avoids a repeat across cycles', () => {
  let rotation: ExhibitionRotation = { misses: 0, played: [] }
  const headliners = ['s16', 's17', 's18', 's19', 's20']
  const acts: string[] = []
  let gap = 0
  for (let i = 0; i < 90; i++) {
    const seed = 'cycle-' + i
    const card = exhibitionRound(game, seed, undefined, rotation).run.arena!
    for (const match of card.matches) rotation = nextExhibitionRotation(rotation, match.id)
    const guest = card.matches.find(m => program[m.id].weight)!
    if (!headliners.includes(guest.id)) {
      expect(++gap).toBeLessThan(3)
      continue
    }
    gap = 0
    expect(guest.id).not.toBe(acts.at(-1))
    acts.push(guest.id)
    if (acts.length % 5 === 0) expect(acts.slice(-5).sort()).toEqual(headliners)
  }
  expect(acts.length).toBeGreaterThanOrEqual(30)
})

it('retains a depleted show balance without taking away the first free punch or spectator seats', () => {
  const show = exhibitionRound(game, 'empty')
  show.run.coins = 0
  expect(arenaQuote(show.run, 'red', 1)).toMatchObject({ paid: 0, enabled: true })
  expect(() => advanceExhibition(game, show, 'bet/blue/2')).toThrow()
  expect(advanceExhibition(game, show, 'watch').run.phase.kind).toBe('battle')
})

it('reveals both entrants by billing, with only the opponents and transformations actually seen', () => {
  const seen = new Set(['n1', 'n2', 's20', 's15', 's5', 's17'])
  const cards = arenaRoster(seen)
  const card = (name: string) => cards.find(c => c.name === name)!
  expect(cards.filter(c => c.name === '快刀')).toHaveLength(1)
  expect(card('铁饭碗').details?.opponents).toEqual(['快刀', '沙里滚'])
  expect(card('普通沙地鸡')).toEqual({ name: '普通沙地鸡', clue: expect.any(String) })
  expect(card('哈基米').details).toBeUndefined()
  expect(card('墙里老吴').details?.opponents).toEqual(['墙外老吴'])
  expect(card('墙外老吴').details?.opponents).toEqual(['墙里老吴'])
  expect(card('叮咚鸡').details?.team[1]).toMatchObject({ name: '大狗叫', species: 'pet_xiuxiu' })
  expect(card('埃鲁达克').details).toMatchObject({
    opponents: ['24号航班'],
    team: [{ species: 'pet_ailudake', skills: ['skill_jiangu', 'skill_taitanzhinu', 'skill_xiezuojieli'] }],
  })
  expect(card('来吃饭的').details?.form).toBeUndefined()
  seen.add('s5/form')
  expect(arenaRoster(seen).find(c => c.name === '来吃饭的')?.details?.form).toBe('pet_huanli')
})

it('counts only settled bets towards the counter guest, including across exhibition cards', () => {
  const bet = (c: Journey, winner: 'red' | 'blue' | 'draw') =>
    settleArena(advanceExhibition(game, c, 'bet/red/1'), { winner, turns: 5, props: [], rolled: false, hp: 4 })
  const next = (c: Journey) => advanceExhibition(game, c, 'next')
  const first = bet(exhibitionRound(game, 'cat-desk'), 'red')
  const refund = bet(next(first), 'draw')
  const second = bet(next(refund), 'red')
  expect(second.run.arena?.streak).toBe(2)
  expect(arenaBoard(second.run).mascot).toBeUndefined()
  const renewal = exhibitionRound(game, 'cat-desk-next', second)
  const watched = settleArena(advanceExhibition(game, renewal, 'watch'), {
    winner: 'red',
    turns: 4,
    props: [],
    rolled: false,
    hp: 5,
  })
  expect(arenaBoard(watched.run).mascot).toBeUndefined()
  const third = bet(next(watched), 'red')
  expect(arenaBoard(third.run).mascot).toBeDefined()
  expect(arenaBoard(next(third).run).mascot).toBeUndefined()
  expect(arenaBoard(bet(next(third), 'red').run).mascot).toBeUndefined()
  const miss = bet(renewal, 'blue')
  expect(miss.run.arena?.streak).toBe(0)
  expect(arenaBoard(bet(next(miss), 'red').run).mascot).toBeUndefined()

  const run = structuredClone(third.run)
  const match = run.arena!.matches[run.arena!.index]
  const guests = new Set<string>()
  for (let i = 0; i < 48; i++) {
    match.seed = 'counter-' + i
    match.id = 'n1'
    const guest = arenaBoard(run).mascot!
    guests.add(guest.species)
    expect(arenaBoard(run).mascot).toEqual(guest)
    match.id = 's14'
    expect(arenaBoard(run).mascot!.species).not.toBe('pet_abao')
  }
  expect(guests).toEqual(new Set(['pet_abao', 'pet_jinli', 'pet_chilunying', 'pet_xiaojie']))
})

it('offers a complete opt-out on an unreserved Sand wild stop and keeps the original encounter', () => {
  for (const wins of [5, 10, 12, 19]) expect(roadWindow(game, start('away', wins), 'sand-arena').event).toBeUndefined()
  const c = start()
  c.run.coins = 0
  const offered = roadWindow(game, c, 'sand-arena')
  expect(offered.event?.options.map(o => o.key)).toEqual(['enter', 'pass'])
  const free = choose(c, 'enter')
  expect(arenaQuote(free.run, 'red', 1)).toMatchObject({ paid: 0, face: 120, enabled: true })
  const passed = choose(c, 'pass')
  expect(passed.run.arena).toBeUndefined()
  expect(passed.run).toMatchObject({ phase: { kind: 'road' }, wins: 15, coins: 0, team: c.run.team })
  expect(passed.profile).toEqual(c.profile)
  const after = roadWindow(game, passed, 'sand-arena')
  expect(after.event).toBeUndefined()
  expect(after.offers[0].stop).toEqual(offered.offers[0].stop)
  expect(after.actions.canExecute(after.proceed(after.offers[0].key))).toBe(true)
  expect(roadWindow(game, { ...passed, run: { ...passed.run, wins: 17 } }, 'sand-arena').event).toBeUndefined()
})

it('locks the card and auto-plays the same match for spectators and either bet after restore', async () => {
  const desk = choose(start(), 'enter')
  expect(arenaBoard(desk.run)).toMatchObject({ round: 1, remaining: 6, unit: 120, free: true })
  expect(continueOrdinaryEncounter(game, desk)).toBe(desk)
  const road = roadWindow(game, desk)
  expect(road.actions.canExecute(road.proceed(road.offers[0].key))).toBe(false)
  expect(road.actions.canExecute(road.choose('bet/red/3'))).toBe(false)
  const watch = choose(desk, 'watch')
  const watched = await play(watch)
  expect(watched.run.coins).toBe(desk.run.coins)
  expect(watched.profile).toEqual(desk.profile)
  expect(arenaBoard(watched.run)).toMatchObject({ remaining: 6, free: true, result: { outcome: 'watched' } })
  const winner = arenaBoard(watched.run).result!.winner
  expect(winner).not.toBe('draw')
  for (const side of ['red', 'blue'] as const) {
    const q = arenaQuote(desk.run, side, side === 'red' ? 4 : 2)
    const pending = choose(desk, q.key)
    auditCampaign(game, pending)
    expect(journeyBattleInput(game, pending)).toEqual(journeyBattleInput(game, watch))
    expect(pending.run.coins).toBe(1000 - q.paid)
    expect(q.paid).toBe(q.face - 120)
    const settled = await play(pending)
    const won = side === winner
    const returned = won ? q.payout : 0
    expect(arenaBoard(settled.run)).toMatchObject({
      net: returned - q.paid,
      result: { winner, outcome: won ? 'won' : 'lost', paid: q.paid, returned },
    })
    expect(settled.profile.tickets.regular).toBe(desk.profile.tickets.regular + Number(won))
    expect(settled.run).toMatchObject({
      team: desk.run.team,
      modifiers: desk.run.modifiers,
      wins: 15,
      coins: 1000 - q.paid + returned,
    })
    const result = roadWindow(game, settled)
    expect(result.actions.canExecute(result.choose(q.key))).toBe(false)
    expect(choose(settled, 'leave').run.arena).toBeUndefined()
  }
}, 30_000)

it.each(['watch', 'bet/red/2'])('keeps a newly learned move available through %s and a reload', async choice => {
  const c = start()
  const before = advanceMember(game, { ...c.run.team[0], species: 'pet_didilan' }, experienceAt(24))
  const member = advanceMember(game, before, experienceAt(25))
  c.run.team = [member]
  c.run.report = updateGrowthReport(game, c.run, before, member)
  const move = 'skill_sashui'
  expect(member.skills).toHaveLength(4)
  expect(roadWindow(game, c).moveOptions(member, move).replace).toEqual(member.skills)

  const pending = choose(choose(c, 'enter'), choice)
  auditCampaign(game, pending)
  const left = choose(await play(pending), 'leave')
  const road = roadWindow(game, left)
  expect(road.moveOptions(left.run.team[0], move).replace).toEqual(member.skills)
  road.actions.execute(road.replaceNewMove(member.id, move, member.skills[0]))
  const equipped = reload(road.actions.checkpoint.state)
  expect(equipped.run.team[0].skills).toEqual([...member.skills.slice(1), move])
  expect(equipped.run.coins).toBe(left.run.coins)

  const next = roadWindow(game, equipped)
  next.actions.execute(next.proceed(next.offers[0].key))
  expect(next.actions.checkpoint.state.run.report).toBeUndefined()
})

it('rejects an altered stake in an audit and refunds an incompatible battle only once on resume', () => {
  const desk = choose(start(), 'enter')
  const pending = choose(desk, arenaQuote(desk.run, 'red', 4).key)
  const altered = structuredClone(pending)
  altered.run.arena!.ticket!.paid++
  expect(() => auditCampaign(game, altered)).toThrow('Invalid arena checkpoint')
  pending.run.arena!.version++
  const resumed = reload(reload(pending))
  expect(resumed.run.coins).toBe(desk.run.coins)
  expect(resumed.run.phase.kind).toBe('road')
  expect(resumed.run.arena).toBeUndefined()
  expect(resumed.profile.tickets).toEqual(desk.profile.tickets)
})

it('refunds the paid amount and restores the gift only when the match is void', () => {
  const desk = choose(start(), 'enter')
  desk.run.coins = 120
  const heavy = arenaQuote(desk.run, 'red', 4)
  expect(heavy.enabled).toBe(false)
  const road = roadWindow(game, desk)
  expect(road.actions.canExecute(road.choose(heavy.key))).toBe(false)
  const pending = choose(desk, arenaQuote(desk.run, 'blue', 2).key)
  expect(pending.run.coins).toBe(0)
  const refund = reload(settleArena(pending, { winner: 'draw', turns: 8, props: ['close'], rolled: false, hp: 0 }))
  expect(refund.run.coins).toBe(120)
  expect(refund.profile).toEqual(desk.profile)
  expect(arenaBoard(refund.run)).toMatchObject({
    remaining: 6,
    free: true,
    net: 0,
    result: { outcome: 'void', returned: 120 },
  })
  const last = choose(choose(refund, 'next'), 'skip')
  expect(arenaBoard(last.run)).toMatchObject({ round: 3, free: true, final: true })
  const end = roadWindow(game, last)
  expect(end.actions.canExecute(end.choose('skip'))).toBe(false)
})

it('pays both one-time voucher bonuses on a first winning proposition and enforces six holes across matches', () => {
  for (let i = 0; i < 20; i++) {
    const desk = choose(start('props-' + i), 'enter')
    const { propKey } = arenaBoard(desk.run)
    if (!propKey) continue
    const quote = arenaQuote(desk.run, 'prop', 4)
    expect(quote.tickets).toBe(2)
    const first = reload(
      settleArena(choose(desk, quote.key), { winner: 'red', turns: 5, props: [propKey], rolled: true, hp: 5 }),
    )
    expect(first.profile.tickets.regular).toBe(desk.profile.tickets.regular + 2)
    expect(first.run.coins).toBe(1000 - quote.paid + quote.payout)
    const next = choose(first, 'next')
    expect(arenaQuote(next.run, 'red', 4).enabled).toBe(false)
    const bet = arenaQuote(next.run, 'blue', 2)
    expect(bet).toMatchObject({ enabled: true, paid: 240, tickets: 0 })
    const second = reload(
      settleArena(choose(next, bet.key), { winner: 'blue', turns: 6, props: [], rolled: true, hp: 10 }),
    )
    expect(second.profile.tickets).toEqual(first.profile.tickets)
    const final = choose(second, 'next')
    expect(arenaBoard(final.run)).toMatchObject({ round: 3, remaining: 0, tickets: 2 })
    expect(arenaQuote(final.run, 'red', 1).enabled).toBe(false)
    expect(choose(final, 'watch').run.phase.kind).toBe('battle')
    return
  }
  throw Error('Missing proposition ticket')
})

it('keeps a missing guest out of the draw and refunds a booked ticket if its catalog goes away', () => {
  const reduced = { ...game, index: { ...game.index, species: game.index.species.filter(p => p.id !== 'pet_mogu') } }
  const c = start()
  expect(roadWindow(reduced, c, 'sand-arena').event).toBeUndefined()
  const desk = choose(c, 'enter')
  const pending = choose(desk, arenaQuote(desk.run, 'red', 2).key)
  const cp = checkpointFor(game, owner, 1, pending)
  const restored = journey(restore(reduced, owner, cp).campaign)
  expect(restored.run.arena).toBeUndefined()
  expect(restored.run.coins).toEqual(c.run.coins)
  expect(restored.run.phase.kind).toBe('road')
})

it('awards the special bonus separately after a winning side and keeps a skipped round off the watch count', () => {
  const desk = choose(start(), 'enter')
  const win = { winner: 'red', turns: 5, rolled: true, hp: 4, props: [] } as const
  let current = reload(settleArena(choose(desk, 'bet/red/1'), { ...win, props: [] }))
  expect(current.profile.tickets.regular).toBe(desk.profile.tickets.regular + 1)
  current = choose(current, 'next')
  if (!arenaBoard(current.run).prop) current = choose(current, 'skip')
  const key = arenaBoard(current.run).propKey!
  const quote = arenaQuote(current.run, 'prop', 1)
  expect(quote.tickets).toBe(1)
  current = reload(settleArena(choose(current, quote.key), { ...win, props: [key] }))
  expect(current.profile.tickets.regular).toBe(desk.profile.tickets.regular + 2)
  expect(current.run.arena!.watched).toBe(0)
})

it('gives the seat gag only after watching all three bouts and keeps the same team and purse', () => {
  const desk = choose(start(), 'enter')
  function watch(c: Journey) {
    return reload(settleArena(choose(c, 'watch'), { winner: 'blue', turns: 4, rolled: false, hp: 6, props: [] }))
  }
  const all = watch(choose(watch(choose(watch(desk), 'next')), 'next'))
  expect(arenaBoard(all.run).preview).toContain('椅子')
  expect(all.run.coins).toBe(desk.run.coins)
  expect(all.run.team).toEqual(desk.run.team)
  expect(all.profile).toEqual(desk.profile)
  const justLast = watch(choose(choose(desk, 'skip'), 'skip'))
  expect(arenaBoard(justLast.run).preview ?? '').not.toContain('椅子')
})

it.each([
  [1, 'arena-147', 's7', false],
  [2, 'arena-380', 's14', true],
] as const)('keeps v%i seating and its paid ticket across an edition change', (version, seed, id, flipped) => {
  const current = choose(start(seed), 'enter')
  const arena = current.run.arena!
  expect(arena.matches[1].id).not.toBe(id)
  arena.version = version
  arena.matches[1] = priceMatch(id, flipped, arena.matches[1].seed)
  const saved = choose(choose(reload(current), 'skip'), 'bet/red/2')
  expect(arenaBoard(reload(saved).run)).toMatchObject({ id, flipped, ticket: { pick: 'red', paid: 120 } })
})

it.each([
  ['arena-395', 'first'],
  ['arena-680', 'second'],
  ['arena-63', undefined],
] as const)('keeps the honey encore on the same card after reload for %s', (seed, encore) => {
  const desk = choose(choose(start(seed), 'enter'), 'skip')
  expect(arenaBoard(desk.run)).toMatchObject({ id: 's14', encore })
  expect(arenaBoard(reload(desk).run).encore).toBe(encore)
})

it.each([
  ['arena-63', 's14'],
  ['arena-40', 's15'],
])('settles the new guests after a reload for %s', async (seed, id) => {
  const desk = choose(choose(start(seed), 'enter'), 'skip')
  expect(arenaBoard(desk.run).id).toBe(id)
  const result = await play(choose(desk, 'watch'))
  expect(arenaBoard(result.run).line).toBe(program[id].end)
})

it.each([
  ['arena-50', 's16', 'threePointer', false, '手没什么感觉'],
  ['arena-76', 's16', 'threePointer', false, '冰袋'],
  ['arena-485', 's17', 'firstRelay', true, '直达'],
  ['arena-741', 's17', 'firstRelay', false, '直达'],
  ['arena-21', 's18', 'thirdLetter', true, '也来吃'],
  ['arena-64', 's18', 'thirdLetter', true, '也来吃'],
  ['arena-84', 's19', 'quick', false, '坐啊'],
  ['arena-385', 's19', 'quick', true, '这把几级'],
] as const)(
  'settles %s from the real casts, including the ending after a reload',
  async (seed, id, prop, hit, line) => {
    const desk = choose(choose(start(seed), 'enter'), 'skip')
    expect(arenaBoard(desk.run)).toMatchObject({ id, title: program[id].title, propKey: prop })
    const quote = arenaQuote(desk.run, 'prop', 2)
    const settled = await play(choose(desk, quote.key))
    const board = arenaBoard(settled.run)
    expect(board.result).toMatchObject({
      propHit: hit,
      outcome: hit ? 'won' : 'lost',
      returned: hit ? quote.payout : 0,
    })
    expect(board.line).toContain(line)
    if (id === 's19') expect((board.flipped ? board.blue : board.red).species).toBe('pet_shugenshizhe')
    expect(choose(settled, 'leave').run.team).toEqual(desk.run.team)
  },
)

it.each([
  ['arena-41', 'red', 1],
  ['arena-102', 'blue', 2],
  ['arena-291', 'prop', 2],
  ['arena-571', 'prop', 4],
] as const)('refunds the interrupted cat contest for %s including the %s ticket', async (seed, pick, holes) => {
  const desk = choose(choose(start(seed), 'enter'), 'skip')
  const quote = arenaQuote(desk.run, pick, holes)
  const pending = choose(desk, quote.key)
  expect(pending.run.coins).toBe(desk.run.coins - quote.paid)
  expect(quote).toMatchObject({ payout: quote.paid, tickets: 0 })
  const settled = await play(pending)
  expect(settled.run.coins).toBe(desk.run.coins)
  expect(settled.profile).toEqual(desk.profile)
  const board = arenaBoard(settled.run)
  expect(board).toMatchObject({
    id: 's20',
    propKey: 'unison',
    net: 0,
    remaining: 6,
    free: true,
    tickets: 0,
    result: { winner: 'draw', turns: 4, outcome: 'void', returned: quote.paid, tickets: 0 },
  })
  expect(board.line).toContain('退钱')
  if (seed === 'arena-571') expect(board.result?.propHit).toBe(true)
  expect(arenaQuote(choose(settled, 'next').run, 'red', 1).paid).toBe(0)
})
