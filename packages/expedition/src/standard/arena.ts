import { GameRng } from '@arcadia-eternity/battle/engine'
import type { ExpeditionContent } from '../content'
import type { Arena, ArenaMatch } from '../run/arenaSchema'
import { identity } from '../run/party'
import { encounter, enterBattle, type Journey, type Run } from '../run/state'
import type { RoadEvent } from '../world/events'
import { weightedChoice } from '../world/eventPacing'
import { arenaAvailable, arenaFight, arenaWarmup } from './arenaFighters'
import { counterGuests, labels, program, welcome } from './arenaProgram'
import type { createArenaRecord } from './arenaRecord'
import { arenaSamples } from './arenaSamples'

const version = 3
const title = '沙漠之鹰斗鸡场'
export const arenaId = 'sand-arena'
const stakes = [1, 2, 4] as const
const picks = ['red', 'blue', 'prop'] as const
type Pick = (typeof picks)[number]
type Holes = (typeof stakes)[number]
type Finished = ReturnType<ReturnType<typeof createArenaRecord>['result']>

// Hundredths of a decimal odd, rounded down by five. The match seed is never used for pricing.
export function priceMatch(id: string, flipped: boolean, seed: string): ArenaMatch {
  // The vendor always interrupts this exhibition. Keep all three tickets at par.
  if (id === 's20') return { id, seed, flipped, red: 100, blue: 100, prop: { key: 'unison', price: 100 } }
  const sample = arenaSamples[id + (flipped ? 'R' : '')]
  const decided = sample.total - sample.draw
  const price = (hits: number) => Math.min(300, Math.max(100, 5 * Math.floor((96 * decided) / (5 * hits))))
  const key = program[id].markets.find(k => {
    const n = sample.props[k] ?? 0
    return n * 100 >= 32 * decided && n * 100 <= 68 * decided
  })
  return {
    id,
    seed,
    flipped,
    red: price(sample.red),
    blue: price(decided - sample.red),
    ...(key && { prop: { key, price: price(sample.props[key]) } }),
  }
}

// These two battle seeds end in a crash, with different corners and first-relay results.
const flights = [identity('flight-premiere', 2), identity('flight-premiere', 1)] as const

function schedule(run: Run, edition = version, premiere = false) {
  const seed = identity(arenaId, run.seed, run.serial, run.wins)
  const rng = new GameRng(seed)
  const pool = Object.keys(program).filter(k => (program[k].since ?? 1) <= edition)
  const matches = rng.shuffle(pool.filter(k => !program[k].weight)).slice(0, 2)
  if (premiere) {
    const guest = weightedChoice(
      pool.filter(k => (program[k].since ?? 1) < 3),
      rng,
      k => program[k].weight ?? 0,
    )
    const flight = rng.nextInt(0, 1)
    return [
      priceMatch(matches[0], rng.nextInt(0, 1) === 1, identity(seed, 'fight', 0)),
      priceMatch(guest, rng.nextInt(0, 1) === 1, identity(seed, 'fight', 1)),
      priceMatch('s17', flight === 1, flights[flight]),
    ]
  }
  const guest = weightedChoice(pool, rng, k => program[k].weight ?? 0)
  matches.splice(rng.nextInt(1, 100) <= 40 ? 1 : 2, 0, guest)
  return matches.map((id, i) => priceMatch(id, rng.nextInt(0, 1) === 1, identity(seed, 'fight', i)))
}

function invited(c: Journey): Journey {
  return c.profile.sandArenaInvited ? c : { ...c, profile: { ...c.profile, sandArenaInvited: true } }
}

// Version zero is strictly in memory. The save schema accepts only positive editions.
const exhibitionVersion = 0

export function issueArenaCard(run: Run, unit: number, mode: 'premiere' | 'regular' | 'exhibition'): Arena {
  const premiere = mode === 'premiere'
  return {
    version: mode === 'exhibition' ? exhibitionVersion : version,
    ...(premiere && { premiere: true }),
    matches: schedule(run, version, premiere),
    index: 0,
    unit,
    remaining: 6,
    watched: 0,
    streak: 0,
    net: 0,
    tickets: 0,
  }
}

function open(content: ExpeditionContent, c: Journey): Journey {
  const unit = Math.floor(content.rewards.base(c.run.wins) / 2)
  const arena = issueArenaCard(c.run, unit, c.profile.sandArenaInvited ? 'regular' : 'premiere')
  return { ...invited(c), run: { ...c.run, arena } }
}

export const sandArena: RoadEvent = {
  id: arenaId,
  timing: 'adventure',
  group: 'service',
  keepsStop: true,
  milestone: (run, profile) =>
    !profile.sandArenaInvited && run.path?.at(-1) === 'sand' && !run.seenEvents?.includes(arenaId),
  offer({ camp, region, current, openSlots, content }) {
    if (
      camp ||
      region !== 'sand' ||
      !openSlots.includes(current.run.wins) ||
      !content.forSpecies('pet_zhikejji') ||
      !arenaAvailable(content)
    )
      return
    return {
      title,
      location: '沙漠之鹰',
      text: welcome(current.run) + '\n周扒皮探出半个身子。「进来看看？今儿三场，头一格我请！」',
      options: [
        { key: 'enter', label: '进去看看', apply: c => open(content, c) },
        { key: 'pass', label: '继续赶路', apply: invited },
      ],
    }
  },
}

function desk(run: Run) {
  const arena = run.arena
  if (!arena || run.visit?.id !== arenaId || run.visit.wins !== run.wins || run.visit.choice !== 'enter')
    throw Error('No arena visit')
  return { arena, match: arena.matches[arena.index] }
}
function rate(m: ArenaMatch, p: Pick) {
  return p === 'prop' ? m.prop?.price : m[p]
}
function winnings(m: ArenaMatch, p: Pick, face: number) {
  return Math.floor((face * (rate(m, p) ?? 0)) / 100)
}
function prize(arena: Arena, pick: Pick) {
  if (arena.version === exhibitionVersion) return 0
  // A first correct special prediction can collect both stamps.
  return Number(!arena.tickets) + Number(pick === 'prop' && arena.tickets < 2)
}

export function arenaQuote(run: Run, pick: Pick, holes: Holes) {
  const { arena, match } = desk(run)
  const face = holes * arena.unit
  const paid = face - (arena.remaining === 6 ? arena.unit : 0)
  const enabled =
    run.phase.kind === 'road' &&
    !arena.result &&
    !arena.ticket &&
    !!rate(match, pick) &&
    arena.remaining >= holes &&
    run.coins >= paid
  return {
    key: ['bet', pick, holes].join('/'),
    face,
    paid,
    payout: match.id === 's20' ? paid : winnings(match, pick, face),
    enabled,
    tickets: match.id === 's20' ? 0 : prize(arena, pick),
  }
}

export function arenaBoard(run: Run) {
  const { arena, match } = desk(run)
  const { id, flipped, prop } = match
  const { ticket, result, remaining, net, index, unit, tickets } = arena
  const item = program[id]
  const honey = id === 's14' ? new GameRng('encore/' + match.seed) : undefined
  const encore = honey?.nextInt(1, 4) === 1 ? (['first', 'second'] as const)[honey.nextInt(0, 1)] : undefined
  const side = (hero: boolean) => {
    const entrant = hero ? item.a : item.b
    const clue = !hero && arenaWarmup(id, match.seed) ? '吃了两份早饭，蛋壳都撑圆了。' : entrant.clue
    const species = hero && result?.form ? result.form : entrant.species
    return { name: entrant.name, clue, species: !result && entrant.hidden ? undefined : species }
  }
  const next = arena.matches[index + 1]
  let mascot
  if (result?.outcome === 'won' && arena.streak === 3) {
    // A contestant cannot be behind the counter at the same time.
    const guests = counterGuests.filter(g => g.species !== item.a.species && g.species !== item.b.species)
    mascot = guests[new GameRng('counter/' + match.seed).nextInt(0, guests.length - 1)]
  }
  let preview: string | undefined
  if (next && (result || index === 1)) {
    const { a, b } = program[next.id]
    preview = '下场 · ' + (next.flipped ? b.name + ' 对 ' + a.name : a.name + ' 对 ' + b.name)
  } else if (!next && result) {
    if (arena.watched === 3) preview = '「椅子坐得还行吗？」周扒皮在账本上记了一笔「磨损」。'
    else if (result.heavyWin) preview = '周扒皮重新挂好「今日六连胜」，仔细擦掉了「六」。'
    else {
      const roll = new GameRng('curtain/' + match.seed).nextInt(1, 100)
      if (roll <= 4) preview = '隔壁「和平表演赛」打到第十八回合，各剩一点体力。奖状改成了「全勤」。'
      else if (roll <= 8) preview = '下位擂主头顶挂着三条体力。场务摘走两条。「隔壁首领战的。」'
    }
  }
  return {
    id,
    title: item.title,
    encore,
    flipped,
    remaining,
    net,
    tickets,
    unit,
    exhibition: arena.version === exhibitionVersion,
    mascot,
    free: remaining === 6,
    round: index + 1,
    final: !next,
    red: side(!flipped),
    blue: side(flipped),
    propKey: prop?.key,
    prop: prop && labels[prop.key],
    odds: { red: match.red / 100, blue: match.blue / 100, prop: prop && prop.price / 100 },
    line: result?.line ?? item.line,
    preview,
    ticket: ticket && {
      pick: ticket.pick,
      face: ticket.holes * unit,
      paid: ticket.paid,
      payout: id === 's20' ? ticket.paid : winnings(match, ticket.pick, ticket.holes * unit),
    },
    result,
  }
}

export function arenaInput(content: ExpeditionContent, run: Run) {
  const { match } = desk(run)
  return arenaFight(content, match.id, match.seed, match.flipped)
}
function arenaEncounter(content: ExpeditionContent, run: Run) {
  const [red, blue] = arenaInput(content, run).players
  return encounter.parse({
    kind: 'trainer',
    id: title,
    region: 'sand',
    location: '沙漠之鹰',
    loaners: red.team,
    enemies: blue.team,
  })
}

// Only choices issued for this desk can create a wager. No amount, odds or winner comes from the UI.
export function arenaActions(content: ExpeditionContent, c: Journey) {
  const { arena } = desk(c.run)
  const actions = new Map<string, () => Journey>()
  function update(next: Arena | undefined): Journey {
    return { ...c, run: { ...c.run, arena: next } }
  }
  actions.set('leave', () => update(undefined))
  if (arena.index + 1 < arena.matches.length)
    actions.set(arena.result ? 'next' : 'skip', () => {
      const lastWinner = arena.result?.winner
      return update({
        ...arena,
        index: arena.index + 1,
        result: undefined,
        lastWinner: lastWinner === 'draw' ? undefined : lastWinner,
      })
    })
  if (arena.result) return actions
  function start(ticket?: Arena['ticket']) {
    const next = update({ ...arena, ticket, remaining: arena.remaining - (ticket?.holes ?? 0) })
    next.run.coins -= ticket?.paid ?? 0
    return enterBattle(next, arenaEncounter(content, next.run))
  }
  actions.set('watch', () => start())
  for (const pick of picks)
    for (const holes of stakes) {
      const { enabled, key, paid } = arenaQuote(c.run, pick, holes)
      if (enabled) actions.set(key, () => start({ pick, holes, paid }))
    }
  return actions
}

function ending(run: Run, finished: Finished) {
  const { arena, match } = desk(run)
  const featuredWon = finished.winner === (match.flipped ? 'blue' : 'red')
  const item = program[match.id]
  if (match.id === 's20') return item.end
  if (match.id === 's17' && finished.winner === 'draw')
    return '「因双方均未抵达目的地，购买本次航班的旅客请凭斗鸡票退款。」'
  if (finished.winner === 'draw') return '锣响了八遍，两边都不肯走。周扒皮把票上的孔补了回去。'
  if (match.id === 's16') {
    const interview = featuredWon
      ? '「二十四号，今天手感怎么样？」他活动了一下胳膊。「手没什么感觉。」'
      : '「你是怎么防住他的？」詹姆斯把冰袋从脸上拿下来。「我没防住。」'
    return interview + '\n' + item.end
  }
  if (match.id === 's17' && !featuredWon)
    return '山那头传来一声闷响。记分员从桌底下探出头。「这回怎么判？」裁判回看录像。「山提前站稳了。带球撞人。」次日，组委会宣布，今后将不再严格限制走步。'
  if (match.id === 's18') {
    if (finished.mailMissed) return '那封信从多普利头顶飞过去了。「没看信你怎么知道？」「她开窗了。」'
    if (!featuredWon) return '多普利跑出去两步，又折了回来。「我妈说，送信的也来吃。」'
  }
  if (match.id === 's19') {
    if (!finished.form) return '周扒皮把海报上的「三十年河东」翻了个面。「第二年再来。」'
    if (!featuredWon)
      return finished.reflected
        ? '工作人员搬来一把椅子。布鲁托盯了半天。「这把几级了？」'
        : '「那它怎么没坐？」周扒皮伸手比了比那根木刺。「它看见了。」'
  }
  if (match.id === 's5' && !finished.form) return '裁判没来得及叫住它。鸡食盆又空了。'
  if (match.id === 's6' && !finished.form) return '比赛结束。裁判看看秒表，在参赛证上盖了个「赶上了」。'
  if (match.id === 's7' && !finished.usedShoulder) return '场务还举着提示牌。「等等，我这儿还剩一个动作！」'
  if (match.id === 's12' && run.seenEvents?.includes('track-champions'))
    return '沙之鹤叼走了钥匙。看台上，巨锤莫古默默把锤子藏到了身后。'
  if (!item.weight) {
    if (finished.hp === 1) return '医务员冲进场。它接过水，给头顶的蛋壳浇了一点。'
    if (arena.lastWinner === finished.winner) return '连着两场都是这边赢。一名观众把椅子搬到另一边。「我找着问题了。」'
    if (arena.index === 0 && run.seenEvents?.includes('guest/pet_anyuetu'))
      return '暗月兔抱着骰盅走向裁判席。两只鸡同时摇头。它又抱着骰盅走了。'
    if (arena.index === 0 && run.seenEvents?.includes('guest/pet_biqiu'))
      return '比丘送来下一场的赛果。「还没打呢！」它一把抢回信封。「隔壁跑道的！」'
  }
  return item.end
}

export function settleArena(c: Journey, finished: Finished): Journey {
  const { arena, match } = desk(c.run)
  const { ticket } = arena
  if (c.run.phase.kind !== 'battle' || arena.result) throw Error('Stale arena result')
  const { winner, turns, props } = finished
  const propHit = !!match.prop && props.includes(match.prop.key)
  const pick = ticket?.pick
  const paid = ticket?.paid ?? 0
  const refund = winner === 'draw' || (pick === 'prop' && match.prop?.key === 'pair' && !finished.rolled)
  const hit = !!ticket && !refund && (pick === 'prop' ? propHit : pick === winner)
  const returned = refund ? paid : ticket && hit ? winnings(match, ticket.pick, ticket.holes * arena.unit) : 0
  const tickets = ticket && hit ? prize(arena, ticket.pick) : 0
  const result: NonNullable<Arena['result']> = {
    winner,
    turns,
    pick,
    paid,
    returned,
    tickets,
    propHit,
    ...(hit && ticket?.holes === 4 && { heavyWin: true }),
    ...(finished.form && { form: finished.form }),
    outcome: !ticket ? 'watched' : refund ? 'void' : hit ? 'won' : 'lost',
    line: ending(c.run, finished),
  }
  const next: Arena = {
    ...arena,
    ticket: undefined,
    result,
    remaining: arena.remaining + (refund && ticket ? ticket.holes : 0),
    net: arena.net + returned - paid,
    watched: arena.watched + Number(!ticket),
    streak: hit ? arena.streak + 1 : result.outcome === 'lost' ? 0 : arena.streak,
    tickets: arena.tickets + tickets,
  }
  const profile = c.profile
  return {
    ...c,
    profile: tickets
      ? { ...profile, tickets: { ...profile.tickets, regular: profile.tickets.regular + tickets } }
      : profile,
    run: { ...c.run, phase: { kind: 'road' }, arena: next, coins: c.run.coins + returned },
  }
}

export function auditArena(content: ExpeditionContent, run: Run) {
  const { arena, match } = desk(run)
  const { phase } = run
  const t = arena.ticket
  if (
    run.path?.at(-1) !== 'sand' ||
    !run.seenEvents?.includes(arenaId) ||
    arena.version > version ||
    arena.unit !== Math.floor(content.rewards.base(run.wins) / 2) ||
    JSON.stringify(schedule(run, arena.version, arena.premiere)) !== JSON.stringify(arena.matches) ||
    (phase.kind !== 'road' && phase.kind !== 'battle') ||
    (phase.kind === 'road' && t) ||
    (phase.kind === 'battle' &&
      (arena.result || JSON.stringify(phase.encounter) !== JSON.stringify(arenaEncounter(content, run)))) ||
    (t &&
      (!rate(match, t.pick) ||
        arena.remaining + t.holes > 6 ||
        t.paid !== arena.unit * (t.holes - Number(arena.remaining + t.holes === 6))))
  )
    throw Error('Invalid arena checkpoint')
}

// Close incompatible fixtures before trying to instantiate their old policies.
export function resumeArena(content: ExpeditionContent, run: Run) {
  const arena = run.arena
  if (!arena || (arena.version <= version && arenaAvailable(content))) return
  if (run.phase.kind === 'battle' && run.phase.encounter.id === title) {
    run.coins += arena.ticket?.paid ?? 0
    run.phase = { kind: 'road' }
  }
  delete run.arena
}
