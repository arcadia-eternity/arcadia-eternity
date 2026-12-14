import { z } from 'zod'
import type { Roster } from './roster'
import { draw, encounter, length, regions, routes, souls, starters, type Region } from './world'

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
  z.object({ kind: z.enum(['supplies', 'stones', 'revive']) }),
])
export type Reward = z.infer<typeof rewardSchema>
const region = z.custom<Region>(value => typeof value === 'string' && Object.hasOwn(regions, value))
const memberSchema = z.object({
  num: z.number().int(),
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
  soul: z
    .number()
    .int()
    .refine(num => souls.includes(num)),
  team: z.array(memberSchema).min(1).max(6),
  blessing: z.enum(['torrent', 'roots', 'crystal']).optional(),
  loot: z.array(rewardSchema).length(3).optional(),
  relics: z.array(z.custom<Relic>(value => typeof value === 'string' && Object.hasOwn(relics, value))),
  medicine: z.number().int().nonnegative(),
  revives: z.number().int().nonnegative(),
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
  version: z.literal(1),
  run: runSchema.optional(),
  collection: z.array(z.number()),
  records: z.array(recordSchema),
})
export type Journal = z.infer<typeof journalSchema>
export function newJournal(): Journal {
  return { version: 1, collection: [], records: [] }
}
export function start(seed: string, revision: string, origin: Region, team: Member[]): Run {
  return runSchema.parse({
    seed,
    revision,
    path: [origin],
    step: 0,
    phase: 'ready',
    raid: false,
    soul: 739,
    team,
    relics: [],
    medicine: 2,
    revives: 1,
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
  if (run.team.some(pet => pet.num === num) || run.pending.includes(num)) return
  run.pending.push(num)
}
export function contracts(run: Run, catalog: Roster) {
  const count = new Set(run.team.map(pet => catalog.get(pet.num).element)).size
  return [
    { num: 90, label: '三回合内获胜两次', progress: run.fast, goal: 2 },
    { num: 234, label: '击退两次帝国突袭', progress: run.raids, goal: 2 },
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
  if (!run.pending.includes(num) || run.team.some(pet => pet.num === num)) return
  if (run.team.length < 6) run.team.push(catalog.member(num))
  else if (replace !== undefined && run.team[replace]) {
    if (run.team[replace].emblem) run.stones++
    run.team.splice(replace, 1, catalog.member(num))
  } else return
  run.pending = run.pending.filter(id => id !== num)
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
export function settle(journal: Journal, catalog: Roster, won: boolean, turns: number, health: number[]) {
  const run = journal.run!
  if (run.phase !== 'ready') return
  const fight = encounter(run)
  const alive = run.team.filter(pet => pet.hp > 0)
  if (health.length !== alive.length || health.some(value => !Number.isFinite(value))) throw Error('战斗结算不完整')
  run.lastTurns = turns
  run.turns += turns
  run.lastLead = alive[0].num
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
    run.revives++
  }
  if (run.step < 12 && run.step % 3 === 2) offer(run, fight.enemies[fight.enemies.length - 1])
  if (run.step === 12) offer(run, run.soul)
  if (run.step === 13) offer(run, 215)
  if (run.step === 12 || run.step === 13) {
    for (const pet of run.team) pet.hp = run.step === 13 ? 1 : Math.min(1, pet.hp + 0.5)
  }
  checkContracts(run, catalog)
  run.phase = 'reward'
  run.loot = rewards(run)
}
export function rewards(run: Run): Reward[] {
  if (run.loot) return run.loot
  if (run.step === 13)
    return [
      { kind: 'blessing', key: 'torrent' },
      { kind: 'blessing', key: 'roots' },
      { kind: 'blessing', key: 'crystal' },
    ]
  const rng = draw(run, 'reward')
  const choices: Reward[] = []
  const recruitable = encounter(run).enemies.filter(
    num => !run.team.some(pet => pet.num === num) && !run.pending.includes(num),
  )
  if (recruitable.length) choices.push({ kind: 'recruit', num: rng.shuffle(recruitable)[0] })
  const available = rng.shuffle(relicKeys.filter(key => !run.relics.includes(key)))
  if (available.length) choices.push({ kind: 'relic', key: available[0] })
  const supplies: Reward[] = [{ kind: 'supplies' }, { kind: 'stones' }, { kind: 'revive' }]
  if (available.length > 1) supplies.push({ kind: 'relic', key: available[1] })
  if (run.team.some(pet => !pet.hp)) {
    choices.push({ kind: 'revive' })
    supplies.splice(2, 1)
  }
  return choices.concat(rng.shuffle(supplies)).slice(0, 3)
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
  } else if (choice.kind === 'supplies') {
    run.medicine += 2
    for (const pet of run.team) if (pet.hp) pet.hp = Math.min(1, pet.hp + 0.3)
  } else if (choice.kind === 'stones') run.stones += 2
  else run.revives += 2
  run.loot = undefined
  run.raid = false
  if (run.step < 12 && run.step % 3 === 2) run.phase = 'route'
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
  if (run.phase !== 'ready' || !run.step || run.step % 3 || run.step >= 12 || run.visitedCamp === run.step) return
  const options = [
    {
      title: '帝国补给站',
      action: '用 1 枚纹章石换 3 支治疗剂',
      enabled: run.stones > 0,
      apply: () => {
        run.stones--
        run.medicine += 3
      },
    },
    {
      title: '能源结晶',
      action: '用 1 支复苏剂换 3 枚纹章石',
      enabled: run.revives > 0,
      apply: () => {
        run.revives--
        run.stones += 3
      },
    },
    {
      title: '救援信号',
      action: '用 2 支治疗剂换 2 支复苏剂',
      enabled: run.medicine >= 2,
      apply: () => {
        run.medicine -= 2
        run.revives += 2
      },
    },
  ]
  return draw({ ...run, path: [], step: 0 }, 'camp').shuffle(options)[run.step / 3 - 1]
}
export function trade(run: Run) {
  const event = campEvent(run)
  if (!event?.enabled) return
  event.apply()
  run.visitedCamp = run.step
}
export function travel(run: Run, destination: Region | number, catalog: Roster) {
  if (run.phase !== 'route') return
  if (run.step === 11) {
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
  run.step++
  run.phase = 'ready'
  checkContracts(run, catalog)
}
