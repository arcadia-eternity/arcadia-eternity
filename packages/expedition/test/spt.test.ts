import { expect, it } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { createContentCatalog, enableOfflineSimulation } from '@arcadia-eternity/battle/engine'
import { createHostBattle, LocalBattleSystem } from '@arcadia-eternity/battle/host'
import { BattleMessageType, Category, individualValueSpread } from '@arcadia-eternity/const'
import { createCatalog, createEffects } from '@arcadia-eternity/data-pack-base/effects'
import { expeditionExtension } from '../src/assembly'
import { registerExpedition } from '../src/content'
import { battleInput, enterBattle } from '../src/run/battle'
import { createMember } from '../src/run/party'
import { standardCampaign, starterOptions } from '../src/standard/departure'
import { resolveHabitats } from '../src/standard/habitats'
import { standardProgression } from '../src/standard/pack'
import { sptId } from '../src/standard/spt'
import { breaks } from '../src/world/registry'
import { launch } from '../src/world/road'
import { encounterFor } from '../src/world/roster'
import { slots } from '../src/world/slots'
import { config, data, groups, index } from './base'

function leaders(...numbers: number[]) {
  const regions = resolveHabitats(new Map(numbers.map(n => [n, String(n)])))
  return ['bug', 'psychic', 'shadow'].map(id => regions.find(h => h.id === id)?.leaders)
}

it('selects each southern SPT independently without changing other installations', () => {
  expect(leaders(401, 895, 997)).toEqual([[[401, '后花园']], [[895, '超能广场']], [[997, '影子密室']]])
  expect(leaders(895)).toEqual([[[414, '后花园']], [[895, '超能广场']], [[433, '影子密室']]])
  expect(leaders()).toEqual([[[414, '后花园']], [[430, '超能广场']], [[433, '影子密室']]])
})

it('keeps the shadow trial separate from the regional leader with or without Salaier', () => {
  for (const numbers of [[2561], [2561, 997]]) {
    const regions = resolveHabitats(new Map(numbers.map(n => [n, String(n)])))
    const shadow = regions.find(region => region.id === 'shadow')!
    expect(shadow.trial).toEqual([2561, '能源之潮'])
    expect(shadow.leaders).toEqual([[numbers.includes(997) ? 997 : 433, '影子密室']])
  }
})

const byNumber = new Map(index.species.map(s => [s.num!, s.id]))
const site = (species: string) => ({ species, location: species })
const regions = resolveHabitats(byNumber).map(({ id, name, exits, crossings, leaders }) => ({
  id,
  name,
  exits: exits && [...exits],
  crossings: crossings && [...crossings],
  common: [site('pet_dilan')],
  uncommon: [],
  leaders: leaders.map(([n, location]) => ({ species: byNumber.get(n)!, location })),
}))
const bosses = regions.flatMap(r => r.leaders.map(l => ({ ...l, region: r.id })))
const extra = (groups as { id: string; species: string[] }[])
  .filter(g => !config.families.some(f => f.id === g.id) && bosses.some(b => g.species.includes(b.species)))
  .map(g => ({ id: g.id, starter: g.species[0], cost: 1, discounts: [], common: [], rare: [], trial: [] }))
const families = config.families.map(f =>
  f.id === 'sadan' ? { ...f, finale: { required: ['dilan'], roster: ['dilan'], minimum: 1 } } : f,
)
const game = registerExpedition(index, groups, { ...config, families: [...families, ...extra] }, undefined, {
  revision: 'standard-route-1',
  origins: ['grass', 'water', 'fire'],
  regions,
  ...standardProgression,
  budget: 10,
  invitations: [],
  growth: [],
  stories: [
    {
      id: 'satan',
      title: '终局',
      hint: '线索',
      warning: '预告',
      rare: ['pet_dilan', 'pet_laao'].map(site),
      guards: ['pet_qilu'],
      guardCount: 1,
      guardSite: '守关',
      final: site('pet_sadan'),
      moves: ['skill_mingwangmieshi'],
    },
  ],
})
const campaign = standardCampaign(game, 'spt')
const start = launch(game, campaign, 'spt-0-0', [starterOptions(game, campaign.profile, 'dilan').choice])

function scenario(species: string, chapter: number, seed = start.run.seed) {
  const { region, location } = bosses.find(b => b.species === species)!
  const level = standardProgression.chapters[chapter].challenge
  const run = { ...start.run, seed, wins: breaks[chapter + 1] - 1 }
  const encounter = encounterFor(game, run, {
    id: species,
    roster: [species],
    kind: 'leader',
    region,
    location,
    level,
    capture: 0.35,
  })
  const current = enterBattle({ ...start, run }, encounter)
  return { run: current.run, encounter }
}

it('equips level-appropriate battle copies for all twelve SPTs without changing recruits', () => {
  expect(bosses).toHaveLength(12)
  for (const { species, region } of bosses) {
    const first = game.world!.spec.origins.includes(region) ? 0 : game.world!.south.includes(region) ? 2 : 1
    for (let chapter = first; chapter < 6; chapter++) {
      const { run, encounter } = scenario(species, chapter)
      const recruit = structuredClone(encounter.enemies[0])
      const input = battleInput(run, game)
      expect(Object.values(input.controllers!)).toEqual([sptId])
      const opponent = Object.keys(input.controllers!)[0]
      expect(input.options?.opening?.players?.[opponent]?.rage).toBe([20, 20, 30, 40, 50, 60][chapter])
      const foe = (input.players[1] as { team: { skills: string[] }[] }).team[0]
      const level = encounter.enemies[0].level
      const learnable = index.getSpecies(species).learnable_skills
      const pool = learnable.filter(m => m.level <= level && (level >= 60 || !m.hidden)).map(m => m.skill_id)
      expect([...foe.skills].sort()).toEqual([...new Set(pool)].sort())
      expect(slots(index, foe.skills).normal).toBeGreaterThan(4)
      expect(slots(index, recruit.skills)).toMatchObject({ normal: 4, climax: Number(level >= 60) })
      expect(
        foe.skills.some(id => {
          const move = index.getSkill(id)
          return move.category !== Category.Climax && move.power > 0 && move.rage <= 20
        }),
      ).toBe(true)
      expect(run.phase).toMatchObject({ encounter: { enemies: [recruit] } })
      expect(encounter.enemies[0].skills.every(id => learnable.some(m => m.skill_id === id && !m.hidden))).toBe(true)
    }
  }
})

it('leaves other encounters with the same species on their existing policy', () => {
  const { run, encounter } = scenario('pet_maimaidi', 5)
  for (const other of [
    { ...run, wins: run.wins - 1 },
    { ...run, themedTrainers: undefined },
    { ...run, phase: { kind: 'battle' as const, encounter: { ...encounter, region: 'fire' } } },
    { ...run, phase: { kind: 'battle' as const, encounter: { ...encounter, kind: 'wild' as const } } },
    { ...run, phase: { kind: 'battle' as const, encounter: { ...encounter, capture: undefined, invitation: true } } },
  ]) {
    const input = battleInput(other, game)
    expect(Object.values(input.controllers!)).not.toContain(sptId)
    expect(input.players[1]).toMatchObject({ team: [{ skills: encounter.enemies[0].skills }] })
    expect(input.options?.history).toBeUndefined()
  }
})

const catalog = createContentCatalog(data, 'spt-test', createCatalog, ({ marks }) => ({
  nativeExports: createEffects({ sdk, marks, id: k => k }),
  policies: expeditionExtension.policies,
}))

// A durable non-attacking target keeps the decision window open through setup and payoff.
function duel(
  species: string,
  chapter: number,
  options: {
    seed?: string
    level?: number
    skill?: string
    rage?: number
    bossHp?: number
    targetHp?: number
    joint?: boolean
  } = {},
) {
  const { run, encounter } = scenario(species, chapter, options.seed)
  const target = (id: string) =>
    createMember(game, id, {
      name: '布鲁托',
      species: 'pet_bulutuo',
      level: (id === 'target' ? options.level : undefined) ?? (chapter ? 100 : 20),
      nature: 'Hardy',
      ivs: individualValueSpread(24),
      skills: [options.skill ?? 'skill_bianfei'],
    })
  const team = [target('target'), target('reserve')]
  const input = battleInput({ ...run, team, lead: team[0].id }, game)
  if (options.joint) input.options!.simultaneousSwitchSkills = true
  const player = input.players[0] as { team: { maxHp?: number }[] }
  for (const pet of player.team) pet.maxHp = 4000
  const opening = input.options!.opening!
  if (options.rage !== undefined) opening.players![Object.keys(input.controllers!)[0]].rage = options.rage
  if (options.bossHp) opening.pets![encounter.enemies[0].id].hp = options.bossHp
  if (options.targetHp) opening.pets![team[0].id].hp = options.targetHp
  const battle = createHostBattle(catalog, input)
  enableOfflineSimulation(battle)
  const host = new LocalBattleSystem(battle, catalog)
  const casts: string[] = []
  const uses: { turn?: number; slot: string; rage: number }[] = []
  const hits: number[] = []
  host.BattleEvent(m => {
    if (m.type === BattleMessageType.SkillUse && m.data.user === encounter.enemies[0].id) {
      casts.push(m.data.baseSkill)
      uses.push({ turn: m.turn, slot: m.data.skill, rage: m.data.rage })
    }
    if (m.type === BattleMessageType.SkillUseEnd && m.data.user === encounter.enemies[0].id)
      hits.push(m.data.landedHitCount ?? 0)
  })
  async function play(turns: number, switchFirst = false) {
    for (let i = 0; i < turns; i++) {
      const pending = await host.waitForPendingDecision()
      const action = i === 0 && switchFirst ? 'switch-pet' : 'use-skill'
      await host.submitAction(pending.selections[0].find(a => a.type === action)!)
    }
    await host.waitForPendingDecision()
  }
  return { battle, host, play, casts, uses, hits }
}

it.each(bosses.map(b => b.species))('commits the next %s skill before seeing a replacement', async species => {
  const { battle, host, casts } = duel(species, 5, { joint: true, targetHp: 1 })
  try {
    await host.ready()
    let pending = await host.waitForPendingDecision()
    while (battle.playerA.activePet.isAlive && pending.turn < 8) {
      await host.submitAction(pending.selections[0].find(a => a.type === 'use-skill')!)
      pending = await host.waitForPendingDecision()
    }
    const locked = battle.playerB.selection
    if (locked?.type !== 'switch-skill' || !locked.skill) throw Error('Missing joint decision')
    const move = battle.getSkillByID(locked.skill).baseId
    if (species === 'pet_maimaidi') expect(move).toBe('skill_maimaijinzhen')
    casts.length = 0
    await host.submitAction(pending.selections[0].find(a => a.type === 'switch-skill')!)
    await host.waitForPendingDecision()
    expect(casts).toEqual([move])
  } finally {
    await host.cleanup()
  }
})

it('retries a missed sand setup instead of assuming the boost landed', async () => {
  const { host, play, casts, hits } = duel('pet_shahuangniao', 5, { seed: 'spt' })
  try {
    await host.ready()
    await play(2)
    expect(hits[0]).toBe(0)
    expect(casts).toEqual(['skill_shahezhiguang', 'skill_shahezhiguang'])
  } finally {
    await host.cleanup()
  }
})

it('checks the new target for needles after a switch', async () => {
  const { host, play, casts } = duel('pet_maimaidi', 1)
  try {
    await host.ready()
    await play(1)
    await play(2, true)
    expect(casts).toEqual(['skill_maimaijinzhen', 'skill_qianyinjinzhen', 'skill_maimaijinzhen'])
  } finally {
    await host.cleanup()
  }
})

it('uses the second chapter bleed after setup and attacks while it ticks', async () => {
  const { host, play, casts } = duel('pet_maimaidi', 1)
  try {
    await host.ready()
    await play(6)
    expect(casts.slice(0, 3)).toEqual(['skill_maimaijinzhen', 'skill_qianyinjinzhen', 'skill_bachujinzhen'])
    expect(casts[3]).toBe('skill_jinzhenlianfa')
    expect(casts.slice(3)).not.toContain('skill_bachujinzhen')
  } finally {
    await host.cleanup()
  }
})

it('restores the recent casts used to alternate early attacks', async () => {
  let battle = duel('pet_bulutuo', 0)
  try {
    await battle.host.ready()
    await battle.play(2)
    const snapshot = await battle.host.createRuntimeSnapshot()
    await battle.play(2)
    expect(battle.casts.slice(1, 3)).toEqual(['skill_chongfeng', 'skill_zhongji'])
    const expected = battle.casts.slice(-2)
    await battle.host.cleanup()
    battle = duel('pet_bulutuo', 0)
    await battle.host.restoreRuntimeSnapshot(snapshot)
    await battle.host.ready()
    await battle.play(2)
    expect(battle.casts.slice(-2)).toEqual(expected)
  } finally {
    await battle.host.cleanup()
  }
})

it.each([
  [19, false, 'skill_qilingruoxiao'],
  [19, true, 'skill_tizhongyapo'],
  [20, false, 'skill_tizhongyapo'],
  [25, false, 'skill_tizhongyapo'],
  [26, false, 'skill_tizhongyapo'],
] as const)('gives level %i a switch window after gaining weight (switch %s)', async (level, swap, strike) => {
  const { host, play, casts } = duel('pet_bulutuo', 0, { level })
  try {
    await host.ready()
    await play(1)
    await play(7, swap)
    expect(casts.slice(0, 2)).toEqual(['skill_bianfei', 'skill_chongfeng'])
    expect(casts).not.toContain('skill_zhifanghudun')
    expect(casts.filter(s => ['skill_qilingruoxiao', 'skill_tizhongyapo', 'skill_konghe'].includes(s))).toEqual([
      strike,
    ])
    const hit = casts.indexOf(strike)
    expect(hit).toBe(strike === 'skill_qilingruoxiao' ? 2 : 4)
    expect(casts[hit + 1]).toBe(strike === 'skill_qilingruoxiao' ? 'skill_bianfei' : 'skill_yinghuazhifang')
  } finally {
    await host.cleanup()
  }
})

it('guards behind a single weight gain from the second chapter', async () => {
  const { host, play, casts } = duel('pet_bulutuo', 1)
  try {
    await host.ready()
    await play(3)
    expect(casts).toEqual(['skill_bianfei', 'skill_tizhongyapo', 'skill_zhifanghudun'])
  } finally {
    await host.cleanup()
  }
})

it('uses the same Memory slot to build a boost and repeat a climax across a switch', async () => {
  const { host, play, casts, uses } = duel('pet_feiyasi', 5)
  try {
    await host.ready()
    await play(3)
    await play(1, true)
    expect(casts).toEqual([
      'skill_tiankongliechong',
      'skill_tiankongliechong',
      'skill_shankongxiangliebo',
      'skill_shankongxiangliebo',
    ])
    expect(uses.map(m => [m.turn, m.rage])).toEqual([
      [1, 20],
      [2, 10],
      [3, 100],
      [4, 10],
    ])
    expect(uses[3].slot).toBe(uses[1].slot)
    expect(uses[3].slot).not.toBe(uses[2].slot)
  } finally {
    await host.cleanup()
  }
})

it.each([
  [330, 'skill_shankongxiangliebo', 10],
  [210, 'skill_kuaigong', 0],
] as const)('follows the climax against %i HP with the copy or a quicker knockout', async (targetHp, attack, cost) => {
  const { host, play, casts, uses } = duel('pet_feiyasi', 5, { rage: 100, targetHp })
  try {
    await host.ready()
    await play(2)
    expect(casts).toEqual(['skill_shankongxiangliebo', attack])
    expect(uses[1].rage).toBe(cost)
  } finally {
    await host.cleanup()
  }
})

it('fills the last ten rage before Forecast and casts the climax twice in a single round', async () => {
  const { host, play, casts, uses, hits } = duel('pet_kaduosi', 5, { rage: 90 })
  try {
    await host.ready()
    await play(3)
    expect(casts.slice(1)).toEqual(['skill_yuzhiweilai', 'skill_liekongposuizhen', 'skill_liekongposuizhen'])
    expect(uses.slice(1).map(m => [m.turn, m.rage])).toEqual([
      [2, 15],
      [3, 100],
      [3, 0],
    ])
    expect(hits.slice(-2)).toEqual([1, 1])
  } finally {
    await host.cleanup()
  }
})

it.each([{ bossHp: 40 }, { targetHp: 200 }])(
  'takes the immediate climax instead of risking Forecast with %o',
  async options => {
    const { host, play, casts } = duel('pet_kaduosi', 5, { ...options, rage: 100 })
    try {
      await host.ready()
      await play(1)
      expect(casts).toEqual(['skill_liekongposuizhen'])
    } finally {
      await host.cleanup()
    }
  },
)

it.each([
  ['pet_kaduosi', 'skill_qiangjingfengren'],
  ['pet_akanasi', 'skill_shuiwenpingzhang'],
  ['pet_salaier', 'skill_xiaomodunxie'],
  ['pet_temiti', 'skill_eqiming'],
])('keeps one defense stage intact while choosing a continuation for %s', async (species, followUp) => {
  const { host, play, casts } = duel(species, 5, { skill: 'skill_yinghuazhifang' })
  try {
    await host.ready()
    await play(2)
    expect(casts[1]).toBe(followUp)
  } finally {
    await host.cleanup()
  }
})

it.each([
  ['pet_temiti', 'skill_jingqiangxi'],
  ['pet_salaier', 'skill_gexiefanzheng'],
])('punishes repeated setup without spending every turn removing boosts for %s', async (species, counter) => {
  const { host, play, casts } = duel(species, 5, { skill: 'skill_yinghuazhifang' })
  try {
    await host.ready()
    await play(7)
    const response = casts.indexOf(counter)
    expect(response).toBeGreaterThanOrEqual(2)
    expect(casts.slice(response + 1)).not.toContain(counter)
  } finally {
    await host.cleanup()
  }
})

it('allows both attacking and dispelling at two stages, with reproducible decisions for a given seed', async () => {
  async function respond(seed: string) {
    const { host, play, casts } = duel('pet_temiti', 5, { seed, skill: 'skill_yunyong' })
    try {
      await host.ready()
      await play(2)
      return casts[1]
    } finally {
      await host.cleanup()
    }
  }
  const choices = await Promise.all(['spt-0-0', 'spt-0-1', 'spt-0-2', 'spt-0-3'].map(respond))
  expect(new Set(choices)).toEqual(new Set(['skill_eqiming', 'skill_jingqiangxi']))
  expect(await respond('spt-0-3')).toBe(choices[3])
})

it('keeps the first chapter needles without fixed bleed or repeated healing', async () => {
  const { host, play, casts } = duel('pet_maimaidi', 0)
  try {
    await host.ready()
    await play(6)
    expect(casts.slice(0, 2)).toEqual(['skill_zhuangji', 'skill_maimaijinzhen'])
    expect(casts).toContain('skill_zhenci')
    expect(casts).not.toContain('skill_bachujinzhen')
    expect(casts).not.toContain('skill_yuhe')
  } finally {
    await host.cleanup()
  }
})

it.each([
  ['pet_bulutuo', 'skill_tizhongbaozhang', 'skill_tuidao'],
  ['pet_maimaidi', 'skill_maimaijinzhen', 'skill_maidijinzhen'],
  ['pet_akanasi', 'skill_shuiwenzhenji', 'skill_shuiwenpingzhang'],
  ['pet_huokenuer', 'skill_yanzhizhua', 'skill_huoshanpenfa'],
  ['pet_shahuangniao', 'skill_shahezhiguang', 'skill_shachenfengbao'],
  ['pet_juchuimogu', 'skill_pofangyiji', 'skill_suishituji'],
  ['pet_kaniya', 'skill_anfuzhichu', 'skill_feixue'],
  ['pet_feiyasi', 'skill_tiankongliechong', 'skill_tiankongliechong'],
  ['pet_kaduosi', 'skill_yuzhiweilai', 'skill_qianggongfengqie'],
  ['pet_temiti', 'skill_yuhua', 'skill_eqiming'],
  ['pet_fanerni', 'skill_jinnian', 'skill_wujinzhiyuan'],
  ['pet_salaier', 'skill_shijianwane', 'skill_xiaomodunxie'],
])('executes the late %s combination in a native battle', async (species, first, next) => {
  const { host, play, casts, hits } = duel(species, 5)
  try {
    await host.ready()
    await play(2)
    expect(casts.slice(0, 2)).toEqual([first, next])
    if (species === 'pet_shahuangniao') expect(hits[1]).toBeGreaterThan(1)
    if (species === 'pet_kaduosi') expect(casts[2]).toBe(next)
  } finally {
    await host.cleanup()
  }
})
