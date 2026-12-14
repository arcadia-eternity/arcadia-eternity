import { z } from 'zod'
import type { Roster } from './roster'
import {
  cost,
  crossroads,
  draw,
  encounter,
  legendary,
  length,
  regions,
  routes,
  souls,
  spirits,
  starters,
  type Region,
} from './world'
import { baseLevel, grow, type Facts } from './growth'

export const relics = {
  relay: ['接力棒', '轮换首发时开场怒气 +25'],
  prism: ['棱镜', '存活精灵有四种属性时开场怒气 +20'],
  shell: ['磐石', '坚守型精灵体力上限 +25%'],
  oath: ['素环', '未戴纹章的精灵体力上限 +18%'],
  ember: ['余烬', '首发体力不高于 60% 时开场怒气 +35'],
  compass: ['星图', '显示全部相邻航线，开放原魂兽试炼'],
  dew: ['晨露', '战后为存活精灵额外恢复 12% 体力'],
  nest: ['归巢铃', '每次跨区额外复活一只精灵'],
  crest: ['铸纹锤', '立即获得两枚纹章石，跨区再得一枚'],
  memory: ['记忆孢子', '每次跨区额外获得一朵回忆蘑菇'],
} as const
export type Relic = keyof typeof relics
const relicKeys = Object.keys(relics) as Relic[]
export const blessings = {
  torrent: ['能源涌流', '决战开场怒气提升至 100'],
  roots: ['纠结之藤', '决战中，全队每有一种属性，所有成员体力上限 +7%'],
  crystal: ['冰晶壁垒', '决战中，坚守型精灵体力上限 +35%，速攻型精灵开场领队时怒气 +40'],
} as const
const rewardSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('recruit'), num: z.number().int() }),
  z.object({ kind: z.literal('relic'), key: z.enum(relicKeys as [Relic, ...Relic[]]) }),
  z.object({ kind: z.literal('blessing'), key: z.enum(['torrent', 'roots', 'crystal']) }),
  z.object({ kind: z.enum(['supplies', 'stones', 'revive', 'memory', 'rally']) }),
])
export type Reward = z.infer<typeof rewardSchema>
const region = z.custom<Region>(value => typeof value === 'string' && Object.hasOwn(regions, value))
const memberSchema = z.object({
  num: z.number().int(),
  family: z.number().int(),
  level: z.number().int().min(1).max(100),
  wins: z.number().int().nonnegative(),
  known: z.array(z.string()),
  fresh: z.array(z.string()),
  hp: z.number().min(0).max(1),
  moves: z.array(z.string()).min(1).max(5),
  emblem: z.string(),
  stance: z.enum(['guard', 'swift']),
})
export type Member = z.infer<typeof memberSchema>
const runSchema = z.object({
  seed: z.string().min(1).max(64),
  revision: z.string(),
  step: z
    .number()
    .int()
    .min(0)
    .max(length - 1),
  path: z.array(region).min(1).max(4),
  phase: z.enum(['ready', 'reward', 'route', 'won', 'lost', 'retired']),
  raid: z.boolean(),
  pursuit: z.number().int().nonnegative(),
  mushrooms: z.number().int().nonnegative(),
  sealed: z.array(z.number()),
  discoveries: z.array(
    z.object({
      num: z.number(),
      from: z.number().optional(),
      skill: z.string().optional(),
      hidden: z.boolean().optional(),
    }),
  ),
  soul: z
    .number()
    .int()
    .refine(num => souls.includes(num)),
  team: z.array(memberSchema).min(1).max(6),
  blessing: z.enum(['torrent', 'roots', 'crystal']).optional(),
  loot: z.array(rewardSchema).length(3).optional(),
  relics: z.array(z.custom<Relic>(value => typeof value === 'string' && Object.hasOwn(relics, value))),
  rally: z.boolean().default(false),
  stones: z.number().int().nonnegative(),
  lastLead: z.number().optional(),
  turns: z.number(),
  lastTurns: z.number(),
  fast: z.number(),
  raids: z.number(),
  unlocked: z.array(z.number()),
  pending: z.array(z.number()),
  diversion: z.union([z.literal(90), z.literal(234)]).optional(),
  visitedCamp: z.number().optional(),
})
export type Run = z.infer<typeof runSchema>
const recordSchema = z.object({
  date: z.number(),
  seed: z.string(),
  result: z.enum(['won', 'lost', 'retired']),
  wins: z.number(),
  turns: z.number(),
  path: z.array(region),
  team: z.array(z.number()),
  relics: runSchema.shape.relics,
})
export const journalSchema = z.object({
  version: z.literal(2),
  run: runSchema.optional(),
  collection: z.array(z.number()),
  records: z.array(recordSchema),
})
export type Journal = z.infer<typeof journalSchema>
export function newJournal(): Journal {
  return { version: 2, collection: [], records: [] }
}
export function readJournal(raw: string) {
  const value = JSON.parse(raw)
  if (value?.version !== 1) return journalSchema.parse(value)
  return journalSchema.parse({ version: 2, collection: value.collection, records: value.records })
}
export function canDraft(families: number[]) {
  return (
    families.length > 0 &&
    families.length <= 3 &&
    new Set(families).size === families.length &&
    families.reduce((total, num) => total + cost(num), 0) <= 10
  )
}
export function start(seed: string, revision: string, origin: Region, team: Member[]): Run {
  if (!canDraft(team.map(pet => pet.family))) throw Error('初始编队超出预算或人数限制')
  return runSchema.parse({
    seed,
    revision,
    path: [origin],
    step: 0,
    phase: 'ready',
    raid: false,
    pursuit: 0,
    mushrooms: 1,
    sealed: [],
    discoveries: [],
    soul: 739,
    team,
    relics: [],
    stones: 1,
    turns: 0,
    lastTurns: 0,
    fast: 0,
    raids: 0,
    unlocked: [],
    pending: [],
  })
}
export function starterPool(journal: Journal) {
  return [...starters, ...journal.collection.filter(num => !starters.includes(num))]
}
export function offer(run: Run, num: number) {
  if (run.team.some(pet => pet.family === num) || run.pending.includes(num)) return
  run.pending.push(num)
}
export function seal(run: Run, id: Region) {
  const num = regions[id].beast
  if (
    (run.phase !== 'route' && run.step !== 48 && run.step !== 49) ||
    !run.path.includes(id) ||
    run.stones < 2 ||
    run.sealed.includes(num) ||
    run.team.some(pet => pet.family === num)
  )
    return
  run.stones -= 2
  run.sealed.push(num)
}
export function contracts(run: Run, catalog: Roster) {
  const count = new Set(run.team.map(pet => catalog.get(pet.num).element)).size
  return [
    { num: 90, label: '三回合内获胜 20 次', progress: run.fast, goal: 20 },
    { num: 234, label: '击退 5 次帝国突袭', progress: run.raids, goal: 5 },
    { num: 349, label: '集齐五种属性', progress: count, goal: 5 },
    { num: 252, label: '踏足三个氏族', progress: new Set(run.path).size, goal: 3 },
  ]
}
export function checkContracts(run: Run, catalog: Roster) {
  for (const { num, progress, goal } of contracts(run, catalog)) {
    if (progress < goal || run.unlocked.includes(num)) continue
    run.unlocked.push(num)
    offer(run, num)
  }
}
export function recruit(run: Run, catalog: Roster, num: number, replace?: number) {
  if (!run.pending.includes(num) || run.team.some(pet => pet.family === num)) return
  const level = baseLevel(run.step + Number(run.phase === 'reward' || run.phase === 'route'))
  const member = catalog.recruit(num, level)
  if (run.team.length < 6) run.team.push(member)
  else if (replace !== undefined && run.team[replace]) {
    if (run.team[replace].emblem) run.stones++
    run.team.splice(replace, 1, member)
  } else return
  run.pending = run.pending.filter(id => id !== num)
  if (spirits.includes(num) && !run.sealed.includes(num)) run.sealed.push(num)
  checkContracts(run, catalog)
}
export function finish(journal: Journal, result: 'lost' | 'won' | 'retired') {
  const run = journal.run!
  if (['lost', 'won', 'retired'].includes(run.phase)) return
  const wins = run.step + Number(result === 'won' || run.phase === 'reward' || run.phase === 'route')
  run.phase = result
  journal.records.unshift({
    result,
    date: Date.now(),
    seed: run.seed,
    wins,
    turns: run.turns,
    path: [...run.path],
    team: run.team.map(pet => pet.num),
    relics: [...run.relics],
  })
  journal.records.length = Math.min(journal.records.length, 40)
  if (result === 'won' && !journal.collection.includes(1000)) journal.collection.push(1000)
}
export function settle(
  journal: Journal,
  catalog: Roster,
  won: boolean,
  turns: number,
  health: number[],
  facts: Facts = [],
) {
  const run = journal.run!
  if (run.phase !== 'ready') return
  const fight = encounter(run)
  const alive = run.team.filter(pet => pet.hp > 0)
  if (health.length !== alive.length || health.some(value => !Number.isFinite(value))) throw Error('战斗结算不完整')
  run.lastTurns = turns
  run.turns += turns
  run.lastLead = alive[0].family
  run.rally = false
  if (won) grow(run, catalog, facts)
  const rest = 0.15 + (run.relics.includes('dew') ? 0.12 : 0)
  alive.forEach((pet, index) => {
    pet.hp = health[index] <= 0 ? 0 : Math.min(1, Math.min(pet.hp, health[index]) + (won ? rest : 0))
  })
  if (!won) return finish(journal, 'lost')
  if (run.step === length - 1) return finish(journal, 'won')
  if (!run.team.some(pet => pet.hp > 0)) alive[0].hp = 0.01
  if (turns <= 3) run.fast++
  if (run.raid) {
    run.raids++
    run.stones++
    for (const pet of run.team) pet.hp = Math.min(1, pet.hp + 0.25)
  }
  if (fight.segments === 3 && run.step < 46) offer(run, fight.enemies[0])
  if (run.step === 48) offer(run, 215)
  if (run.step === 45 || run.step === 48) {
    for (const pet of run.team) pet.hp = run.step === 48 ? 1 : Math.min(1, pet.hp + 0.5)
  }
  checkContracts(run, catalog)
  run.phase = 'reward'
  run.loot = rewards(run)
}
export function rewards(run: Run): Reward[] {
  const injured = run.team.some(pet => pet.hp > 0 && pet.hp < 1)
  const fallen = run.team.some(pet => !pet.hp)
  const supplies: Reward[] = [{ kind: 'rally' }, { kind: 'stones' }, { kind: 'memory' }]
  if (run.loot) {
    const fallback = supplies.filter(choice => !run.loot!.some(item => item.kind === choice.kind))
    return run.loot.map(choice => {
      if ((choice.kind === 'revive' && !fallen) || (choice.kind === 'supplies' && !injured)) return fallback.shift()!
      return choice
    })
  }
  if (run.step === 48)
    return [
      { kind: 'blessing', key: 'torrent' },
      { kind: 'blessing', key: 'roots' },
      { kind: 'blessing', key: 'crystal' },
    ]
  const rng = draw(run, 'reward')
  const choices: Reward[] = []
  const recruitable = encounter(run).enemies.filter(
    num => !legendary.includes(num) && !run.team.some(pet => pet.family === num) && !run.pending.includes(num),
  )
  if (recruitable.length) choices.push({ kind: 'recruit', num: rng.shuffle(recruitable)[0] })
  const available =
    (run.step + 1) % 5 === 0 || rng.nextInt(0, 4) === 0
      ? rng.shuffle(relicKeys.filter(key => !run.relics.includes(key)))
      : []
  if (available.length) choices.push({ kind: 'relic', key: available[0] })
  if (available.length > 1) supplies.push({ kind: 'relic', key: available[1] })
  if (fallen) choices.push({ kind: 'revive' })
  if (injured) {
    if (run.team.some(pet => pet.hp > 0 && pet.hp <= 0.5)) choices.push({ kind: 'supplies' })
    else supplies.push({ kind: 'supplies' })
  }
  return choices.concat(rng.shuffle(supplies)).slice(0, 3)
}
function applyPotion(run: Run, kind: 'supplies' | 'revive') {
  for (const pet of run.team) {
    if (kind === 'revive' && !pet.hp) pet.hp = 0.6
    if (kind === 'supplies' && pet.hp) pet.hp = Math.min(1, pet.hp + 0.5)
  }
}
export function chooseReward(run: Run, index: number, catalog: Roster) {
  if (run.phase !== 'reward') return
  const choice = rewards(run)[index]
  if (!choice) return
  if (choice.kind === 'blessing') run.blessing = choice.key
  else if (choice.kind === 'recruit') {
    offer(run, choice.num)
    if (run.team.length < 6) recruit(run, catalog, choice.num)
  } else if (choice.kind === 'relic') {
    run.relics.push(choice.key)
    if (choice.key === 'crest') run.stones += 2
  } else if (choice.kind === 'stones') run.stones += 2
  else if (choice.kind === 'memory') run.mushrooms++
  else if (choice.kind === 'rally') run.rally = true
  else applyPotion(run, choice.kind)
  run.loot = undefined
  run.raid = false
  if (crossroads.includes(run.step)) run.phase = 'route'
  else {
    run.step++
    run.phase = 'ready'
  }
}
export function soulRoutes(run: Run) {
  return souls.filter(
    (_, index) => index === 0 || (index === 1 ? run.raids > 0 : run.fast >= 2 || run.relics.includes('compass')),
  )
}
export function campEvent(run: Run) {
  if (run.phase !== 'ready' || !run.step || run.step % 10 || run.visitedCamp === run.step) return
  const options = [
    {
      title: '帝国补给站',
      action: '消耗 1 枚纹章石，存活队员立即恢复 50%',
      enabled: run.stones > 0 && run.team.some(pet => pet.hp > 0 && pet.hp < 1),
      apply: () => {
        run.stones--
        applyPotion(run, 'supplies')
      },
    },
    {
      title: '能源结晶',
      action: '用 1 朵回忆蘑菇换 3 枚纹章石',
      enabled: run.mushrooms > 0,
      apply: () => {
        run.mushrooms--
        run.stones += 3
      },
    },
    {
      title: '救援信号',
      action: '消耗 2 枚纹章石，立即复活全部倒下的队员至 60%',
      enabled: run.stones >= 2 && run.team.some(pet => !pet.hp),
      apply: () => {
        run.stones -= 2
        applyPotion(run, 'revive')
      },
    },
  ]
  return draw(run, 'camp')
    .shuffle(options)
    .find(event => event.enabled)
}
export function trade(run: Run) {
  const event = campEvent(run)
  if (!event?.enabled) return
  event.apply()
  run.visitedCamp = run.step
}
export function travel(run: Run, destination: Region | number, catalog: Roster) {
  if (run.phase !== 'route' || !crossroads.includes(run.step)) return
  if (run.step === 39) {
    if (typeof destination !== 'number' || !soulRoutes(run).includes(destination)) return
    run.soul = destination
  } else {
    if (typeof destination !== 'string' || !routes(run, run.relics.includes('compass')).includes(destination)) return
    run.path.push(destination)
  }
  let resurrections = run.relics.includes('nest') ? 2 : 1
  for (const pet of run.team) {
    if (pet.hp > 0) pet.hp = Math.min(1, pet.hp + 0.5)
    else if (resurrections > 0) {
      pet.hp = 0.5
      resurrections--
    }
  }
  run.stones += run.relics.includes('crest') ? 2 : 1
  run.mushrooms += run.relics.includes('memory') ? 2 : 1
  run.pursuit = 0
  run.step++
  run.phase = 'ready'
  checkContracts(run, catalog)
}
