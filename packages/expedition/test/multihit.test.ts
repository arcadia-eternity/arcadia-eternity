import { afterEach, expect, it } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import {
  DetermineSelectionsContext,
  EffectTrigger,
  createContentIndex,
  BattleStartPhase,
  BattleMessageType as Event,
  createContentCatalog,
  executeTurnOperation,
  SkillPhase,
  SwitchPetPhase,
  SwitchPetContext,
  TurnContext,
  UseSkillContext,
  type Battle,
  type InitialMark,
} from '@arcadia-eternity/battle/engine'
import { createCatalog, createEffects } from '@arcadia-eternity/data-pack-base/effects'
import { individualValueSpread } from '@arcadia-eternity/const'
import { defineSkillGems, gemOpening } from '../src/gems'
import { standardGems } from '../src/standard/gems'
import { standardPartnerGems } from '../src/standard/partnerGems'
import { createMember, depart } from '../src/run/party'
import { officialEffectIds, officialEffectMarkRelations } from '@arcadia-eternity/data-pack-base/metadata'
import { collect, newProfile } from '../src/profile/profile'
import { content, data, index } from './base'

const gems = defineSkillGems(standardGems(data.marks), standardPartnerGems)
const catalog = createContentCatalog(gems.extend(data), 'multihit', gems.effects(createCatalog), ({ marks }) => ({
  nativeExports: createEffects({ sdk, marks, id: k => k }),
}))
const opened: Battle[] = []
afterEach(async () => {
  for (const battle of opened.splice(0)) await battle.cleanup()
})

function duel(
  move: string,
  keys: string[],
  options: {
    self?: InitialMark[]
    target?: InitialMark[]
    other?: string[]
    partner?: Record<string, number>
    foe?: string
    seed?: string
    species?: string
    reserves?: boolean
  } = {},
) {
  const member = (id: string, species: string, skills: string[]) =>
    createMember(content, id, {
      species,
      name: id,
      skills,
      level: id === 'actor' ? 25 : 100,
      nature: 'Hardy',
      ivs: individualValueSpread(22),
    })
  const attacker = member('actor', options.species ?? 'pet_dilante', [move, ...(options.other ?? [])])
  const defender = member('foe', options.foe ?? 'pet_dilante', ['skill_qili'])
  attacker.gems = Object.fromEntries(keys.map(k => [k, [move]]))
  attacker.partnerGems = options.partner
  const [player, enemy] = catalog.parsePlayers([
    {
      name: '远征',
      team: options.reserves ? [attacker, member('reserve', 'pet_dilante', ['skill_qili'])] : [attacker],
    },
    { name: '守关', team: options.reserves ? [defender, member('spare', 'pet_dilante', ['skill_qili'])] : [defender] },
  ])
  const battle = catalog.createBattle(player, enemy, {
    rngSeed: options.seed ?? 'multihit',
    timerConfig: { enabled: false },
    opening: {
      pets: {
        [attacker.id]: { marks: [...gemOpening(attacker), ...(options.self ?? [])] },
        [defender.id]: { marks: options.target ?? [] },
      },
    },
  })
  opened.push(battle)
  expect(battle.phaseManager.run(new BattleStartPhase(battle)).success).toBe(true)
  const target = enemy.activePet
  const pet = player.activePet
  const strikes: number[] = [],
    costs: number[] = [],
    gains: number[] = []
  const powers: number[] = []
  battle.registerListener(msg => {
    if (msg.type === Event.SkillUseEnd && msg.data.user === pet.id) strikes.push(msg.data.landedHitCount!)
    if (msg.type === Event.SkillUse && msg.data.user === pet.id) costs.push(msg.data.rage)
    if (msg.type === Event.RageChange && msg.data.player === player.id && msg.data.reason === 'effect')
      gains.push(msg.data.after - msg.data.before)
  })
  function use(id = move, hit = true, initial = 50) {
    const skill = pet.skills.find(s => s.baseId === id)!
    player.currentRage = initial
    const cast = new UseSkillContext(new TurnContext(battle), player, pet, skill.target, skill)
    cast.hitOverrides.push({ willHit: hit, priority: 1000 })
    const record = (e: import('@arcadia-eternity/battle/engine').BattleMessage) => {
      if (e.type === Event.Damage && e.data.source === skill.id) powers.push(cast.power)
    }
    battle.registerListener(record)
    try {
      expect(battle.phaseManager.run(new SkillPhase(cast)).success).toBe(true)
    } finally {
      battle.unregisterListener(record)
    }
    return cast
  }
  return { player, pet, battle, target, use, strikes, costs, gains, powers, attacker }
}

it('keeps an existing 回流 refund after 水星阵 exceeds the new socket limit', () => {
  const battle = duel('skill_shuixingzhen', ['reflux'], { species: 'pet_shuiyite' })
  battle.use(undefined, false)
  expect(battle.gains).toEqual([])
  battle.use()
  expect(battle.gains).toEqual([10])
})

it('resolves actual weakness stacks before appended strikes and rechecks the consumed resource for echo', () => {
  const d = duel('skill_haixiaolianji', ['salvo', 'echo'], {
    target: [{ baseId: 'mark_ruodianjihao', stack: 2 }],
  })
  d.use()
  expect(d.strikes).toEqual([4, 1])
  expect(d.costs).toEqual([15, 0])
  expect(d.target.marks.some(m => m.baseId === 'mark_ruodianjihao' && m.isActive)).toBe(false)
  d.use()
  expect(d.strikes).toEqual([4, 1, 1])
})
it('appends only to the resolved 招财 version of 百铃击 and not to 进宝', () => {
  for (const [baseId, n] of [
    ['mark_zhaocai', 6],
    ['mark_jinbao', 1],
  ] as const) {
    const d = duel('skill_bailingji', ['salvo'], { self: [{ baseId }], partner: { barrage: 2 } })
    expect(d.use().multihitResult).toBe(n)
    expect(d.strikes).toEqual([n])
  }
})
it('uses the native fixed override before selecting an interval maximum and adding hits', () => {
  const move = 'skill_shuiqiangliansha'
  const native = index.getSkill(move).multihit
  expect(Array.isArray(native)).toBe(true)
  const d = duel(move, ['steady', 'salvo'], { self: [{ baseId: 'mark_shuiliangchongzu' }] })
  expect(d.use().multihitResult).toBe(6)
  const without = duel(move, ['steady', 'salvo'])
  expect(without.use().multihitResult).toBe((Array.isArray(native) ? native[1] : 0) + 1)
})
it('charges only the original cast on two eight-hit volleys', () => {
  const d = duel('skill_feiyesushe', ['steady', 'salvo', 'echo'], {
    partner: { barrage: 2 },
  })
  d.use(undefined, true, 20)
  expect(d.costs).toEqual([15, 0])
  expect(d.strikes).toEqual([8, 8])
  expect(d.gains).toEqual([])
})
it('does not charge echo for a missed original', () => {
  const d = duel('skill_paida', ['echo'])
  d.use(undefined, false)
  d.use()
  d.use()
  expect(d.strikes).toEqual([0, 1, 1, 1])
})
it('excludes hazardous recasts and offers conditional hits without promising an extra hit', () => {
  const accepts = (key: string, move: string) => {
    const gem = standardGems(data.marks).find(g => g.id === key)!
    const entry = index.getSkill(move)
    return gem.accepts(entry) && (gem.socketWhen?.(entry) ?? true) && (gem.offerWhen?.(entry) ?? true)
  }
  for (const move of [
    'skill_haixiaolianji',
    'skill_bailingji',
    'skill_fengwenxuanwu',
    'skill_shuiqiangliansha',
    'skill_feiyesushe',
  ]) {
    for (const key of ['salvo', 'spark', 'echo']) expect(accepts(key, move), key + ' ' + move).toBe(true)
    expect(accepts('overload', move)).toBe(false)
  }
  for (const move of ['skill_huohai', 'skill_ruodiangongji']) {
    for (const key of ['heavy', 'haste', 'overload', 'echo']) expect(accepts(key, move), key + ' ' + move).toBe(true)
  }
  const risky = data.skills.filter((s: { effect?: string[] }) => s.effect?.includes('effect_skill_save_hp_to_1'))
  expect(risky.length).toBeGreaterThan(0)
  for (const move of [...risky, index.getSkill('skill_feiti')])
    for (const key of ['echo', 'heavy', 'overload']) expect(accepts(key, move.id), key + ' ' + move.id).toBe(false)
  expect(accepts('steady', 'skill_shuiqiangliansha')).toBe(true)
})

it('lets Forecast supply the first free cast, then retains echo for the next normal attack', () => {
  const move = 'skill_erduanfengren'
  const d = duel(move, ['echo'], { species: 'pet_kaduosi', other: ['skill_yuzhiweilai'] })
  d.use('skill_yuzhiweilai')
  const skill = d.pet.skills[0]
  d.player.selection = { type: 'use-skill', player: d.player.id, skill: skill.id, target: skill.target }
  const rival = d.battle.getOpponent(d.player)
  rival.selection = { type: 'do-nothing', player: rival.id }
  executeTurnOperation(new TurnContext(d.battle), d.battle)
  expect(d.costs).toEqual([15, 20, 0])
  expect(d.strikes).toEqual([1, 2, 2])
  d.use()
  expect(d.costs).toEqual([15, 20, 0, 20, 0])
  d.use()
  expect(d.costs).toEqual([15, 20, 0, 20, 0, 20])
})

// Fixed seeds cover ignition on each strike, including the last, plus a
// completely unlit cast. A new burn must not benefit its own strike.
it.each([5, 1, 6, 2, 3, 1, 0, 6, 4, 4].map((strike, i) => ['spark-' + i, strike] as const))(
  'resolves fire immunity and per-hit ignition for %s with ignition on strike %i',
  (seed, strike) => {
    const move = 'skill_feiyesushe'
    for (const [foe, initial] of [
      ['pet_dilante', false],
      ['pet_xiuluosi', false],
      ['pet_dilante', true],
    ] as const) {
      const d = duel(move, ['steady', 'salvo', 'spark'], {
        seed,
        foe,
        target: initial ? [{ baseId: 'mark_shaoshang' }] : [],
      })
      const cast = d.use()
      const burning = d.target.marks.some(m => m.baseId === 'mark_shaoshang' && m.isActive)
      const ignited = foe === 'pet_dilante' && strike > 0 && !initial
      expect(cast.power).toBeCloseTo(25)
      expect(burning).toBe(initial || ignited)
      expect(d.powers).toEqual(Array(6).fill(25))
    }
  },
)

it('modifies power, accuracy, priority and rage exactly as previewed for attacks with native effects', () => {
  const move = 'skill_huohai'
  for (const [keys, power, priority, rage] of [
    [['heavy'], Math.floor(70 * 1.5), -1, 15],
    [['haste'], 70, 1, 30],
  ] as const) {
    const d = duel(move, [...keys])
    const cast = d.use()
    expect(cast.power).toBe(power)
    expect(gems.preview(index, d.attacker, move)).toEqual({
      power,
      accuracy: index.getSkill(move).accuracy,
      priority,
      rage,
    })
    expect(cast.accuracy).toBe(index.getSkill(move).accuracy)
    expect(cast.priority).toBe(priority)
    expect(d.costs).toEqual([rage])
  }
})
it('breaks the highest opponent attack stage before first strike damage', () => {
  const d = duel('skill_yanggong', ['breakthrough'])
  const rival = d.battle.getOpponent(d.player)
  const skill = d.target.skills[0]
  const cast = new UseSkillContext(new TurnContext(d.battle), rival, d.target, skill.target, skill)
  expect(d.battle.phaseManager.run(new SkillPhase(cast)).success).toBe(true)
  const raised = () => d.target.marks.some(m => m.baseId === 'stat_stage_atk_up' && m.isActive)
  expect(raised()).toBe(true)
  const values: boolean[] = []
  d.battle.registerListener(e => {
    if (e.type === Event.Damage) values.push(raised())
  })
  d.use()
  expect(values).toEqual([false])
})

function catalogOffers() {
  const expanded = createContentIndex(gems.extend(data), 'hazards', {
    effectIds: [...officialEffectIds, ...gems.effectIds],
  })
  const options = gems.rewards(expanded, officialEffectMarkRelations)
  const choice = { family: 'dilan', name: '迪兰', nature: 'Hardy', skills: ['skill_paida'] }
  const profile = collect(content, newProfile('skills'), { ...choice, ivs: individualValueSpread(20) }, 'starter')
  const { run } = depart(content, { profile, attempts: 0, run: null }, 'hazards', [choice], {
    budget: 10,
    level: 10,
    stories: ['joseph'],
  })
  const member = run.team[0]

  const offered = (id: string) => {
    const reward = options.find(o => o.id === 'aim.' + id)!
    return reward
      .targets(run)
      .filter(t => reward.offerWhen?.(t) ?? true)
      .map(t => t.split('/')[1])
  }
  return { offered, member, run }
}
it('prevents hazardous echo and overload offers in the release catalog', () => {
  const { member, offered } = catalogOffers()
  member.skills = ['skill_tianleiji', 'skill_huohai', 'skill_bailingji', 'skill_suishalianji']
  expect(offered('echo')).toEqual(['skill_huohai', 'skill_bailingji', 'skill_suishalianji'])
  expect(offered('overload')).toEqual(['skill_huohai'])
  member.gems.echo = ['skill_huohai']
  expect(offered('overload')).toEqual([])
})
it('disables a missed overload before the next selection without suppressing another move', () => {
  const d = duel('skill_huohai', ['overload'], { other: ['skill_paida'], reserves: true })
  const cast = d.use(undefined, false)
  expect(cast.power).toBe(140)
  expect(cast.landedHitCount).toBe(0)
  for (const pet of [d.player.team[1], d.pet]) {
    const move = new SwitchPetContext(new TurnContext(d.battle), d.player, pet)
    expect(d.battle.phaseManager.run(new SwitchPetPhase(move)).success).toBe(true)
    expect(d.player.activePet).toBe(pet)
  }
  const options = d.player.getAvailableSkills()
  expect(options).toHaveLength(2)
  const choices = new DetermineSelectionsContext(d.battle, d.player, options)
  d.battle.applyEffects(choices, EffectTrigger.OnDetermineSelections)
  expect(choices.disabledOptions).toEqual([options[0]])
})

it('exposes seventeen distinct combat upgrades regardless of the number of resource variants', () => {
  const names = new Set(standardGems(data.marks).map(g => g.name.split('·')[0]))
  expect([...names].sort()).toEqual(
    '加力 校准 省力 回流 星辉 重击 极速 破势 连发 火种 加印 残留 再试 定数 异构 过载 回响'.split(' ').sort(),
  )
  expect(new Set(standardGems(data.marks).map(g => g.family ?? g.id)).size).toBe(17)
})

it.each([
  [
    'laaoye',
    'zhongzinengliang nengliangshifang feiyesushe nengliangzhaqu',
    {
      spark: 'feiyesushe',
    },
    { imprint: 'zhongzinengliang' },
  ],
  [
    'dilante',
    'shuipao ruodiangongji haixiaolianji shuiliuhuti',
    {
      imprint: 'ruodiangongji',
      'mark-retain': 'haixiaolianji',
      salvo: 'haixiaolianji',
    },
    { imprint: 'shuipao' },
  ],
  [
    'xiuluosi',
    'yanggong huohai shixue lieyanjuexiji',
    {
      breakthrough: 'yanggong',
    },
    { heavy: 'yanggong' },
  ],
  [
    'fayina',
    'shouxialiuqing xianfazhiren shouxiawuqing meihuo',
    {
      breakthrough: 'xianfazhiren',
    },
    { echo: 'shouxialiuqing', overload: 'shouxiawuqing', starlight: 'meihuo', retry: 'meihuo' },
  ],
  [
    'acai',
    'yaoling zhenling feiling bailingji',
    {
      salvo: 'bailingji',
    },
    { steady: 'bailingji' },
  ],
  [
    'shayite',
    'shaxuanwo jisushanji shabaozhen shalieshe',
    {
      breakthrough: 'jisushanji',
      'substitute-nishui': 'shalieshe',
    },
    { starlight: 'shaxuanwo', echo: 'shaxuanwo' },
  ],
] as const)(
  'checks real level-55 rewards for %s without assuming every skill can roll every gem',
  (species, moves, positive, negative) => {
    const { member, offered, run } = catalogOffers()
    member.species = 'pet_' + species
    member.level = 55
    member.skills = moves.split(' ').map(id => 'skill_' + id)
    for (const move of member.skills)
      expect(
        index.getSpecies(member.species).learnable_skills.some(s => !s.hidden && s.level <= 55 && s.skill_id === move),
      ).toBe(true)
    if (species === 'shayite' || species === 'xiuluosi')
      run.team.push(
        createMember(content, 'water-ally', {
          species: 'pet_shuiyite',
          name: '水伊特',
          level: 55,
          skills: ['skill_shuimaibo'],
          nature: 'Hardy',
          ivs: individualValueSpread(24),
        }),
      )
    for (const [gem, skill] of Object.entries(positive)) expect(offered(gem), gem).toContain('skill_' + skill)
    for (const [gem, skill] of Object.entries(negative)) expect(offered(gem), gem).not.toContain('skill_' + skill)
  },
)

it('preserves the original double power of a full-health first strike', () => {
  const move = 'skill_xianfazhiren'
  const d = duel(move, [], { target: [{ baseId: 'mark_shaoshang' }] })
  const base = index.getSkill(move).power
  d.use()
  expect(d.powers).toEqual([base * 2])
})

it('keeps echo after a KO and only repeats a later cast on the replacement', () => {
  const d = duel('skill_paida', ['echo'], { reserves: true })
  d.target.currentHp = 1
  d.use()
  expect(d.target.isAlive).toBe(false)
  expect(d.strikes).toEqual([1])
  const foe = d.battle.getOpponent(d.player)
  const move = new SwitchPetContext(new TurnContext(d.battle), foe, foe.team[1])
  expect(d.battle.phaseManager.run(new SwitchPetPhase(move)).success).toBe(true)
  expect(foe.activePet).toBe(foe.team[1])
  d.use()
  expect(d.strikes).toEqual([1, 1, 1])
})
