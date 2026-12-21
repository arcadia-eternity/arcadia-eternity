import { expect, it } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { type BattlePolicy, type DecisionContext, createContentCatalog } from '@arcadia-eternity/battle/engine'
import { LocalBattleSystem, createHostBattle } from '@arcadia-eternity/battle/host'
import {
  liberation,
  awakening,
  finalePlan,
  finalFighter,
} from '@arcadia-eternity/expedition-assets/battle/standard/finale'
import { nextFinisher } from '@arcadia-eternity/expedition-assets/battle/standard/scoring'
import { Category, individualValueSpread } from '@arcadia-eternity/const'
import { createCatalog, createEffects } from '@arcadia-eternity/data-pack-base/effects'
import { collect, createMember, depart, enterBattle, expeditionExtension, journeyBattleInput, newProfile } from '../src'
import {
  bossPolicies,
  king,
  bossForecast,
  bossStatus,
  intent,
  kingPhase,
  sins,
  underworld,
} from '../src/standard/bosses'
import { guardianBoss } from '../src/standard/guardians'
import { nextIntent } from '../src/standard/bossEffects'
import { content, data } from './base'

const ext = expeditionExtension
const catalog = createContentCatalog(ext.extend(data), 'boss-test', ext.effects(createCatalog), ({ marks }) => ({
  nativeExports: createEffects({ sdk, marks, id: k => k }),
  policies: ext.policies,
  actions: ext.actions,
}))
function setup() {
  const starter = {
    name: '迪兰',
    family: 'dilan',
    skills: ['skill_paida'],
    nature: 'Hardy',
    ivs: individualValueSpread(31),
  }
  const profile = collect(content, newProfile('final'), starter, 'starter')
  const c = depart(content, { attempts: 0, profile, run: null }, 'king', [starter], {
    budget: 10,
    level: 100,
    stories: ['satan'],
  })
  c.run.wins = 59
  const enemy = createMember(content, 'boss', {
    ivs: starter.ivs,
    nature: starter.nature,
    species: 'pet_sadan',
    name: '撒旦',
    level: 100,
    skills: ['skill_shenpan_jiangtefang'],
  })
  enemy.ability = content.index.getSpecies(enemy.species).ability[0]
  return enterBattle(c, { kind: 'final', id: '撒旦', enemies: [enemy], capture: { baseChance: 0.25 } })
}
it('only grants expanded moves to the controlled opponent, independent of species', () => {
  const input = journeyBattleInput(content, setup())
  const boss = input.players[1] as { id: string; team: { species: string; skills: string[] }[] }
  const team = boss.team.map(member => ({ ...member, species: 'pet_dilan', level: 50 }))
  const raw = { ...boss, team, skillSlots: 'encounter' }
  const options = { individualValueMax: input.options?.individualValueMax }
  expect(team[0].skills.length).toBeGreaterThan(5)
  expect(() => catalog.parsePlayers([raw], options)).toThrow()
  expect(() => catalog.parsePlayers([raw], { ...options, aiPlayerIds: [boss.id] })).toThrow()
  const [parsed] = catalog.parsePlayers([raw], { ...options, controllers: input.controllers })
  expect(parsed.team[0].baseSkills.map(s => s.id)).toEqual(team[0].skills)
})

it('rotates all legal climax moves by loadout order and skips sealed moves', () => {
  const moves = ['normal', 'a', 'b', 'c']
  const legal = ['c', 'a', 'b'].map(baseId => ({ baseId, category: Category.Climax }))
  expect(nextFinisher(moves, 0, legal)).toBe('a')
  expect(nextFinisher(moves, 2, legal)).toBe('b')
  expect(nextFinisher(moves, 2, legal.slice(0, 2))).toBe('c')
  expect(nextFinisher(moves, 4, legal)).toBe('a')
  expect(nextFinisher(moves, 2, [])).toBeUndefined()
})

it('keeps the scored move pool after restoring a native decision window', async () => {
  const c = setup()
  const original = structuredClone(c)
  const input = journeyBattleInput(content, c)
  expect(c).toEqual(original)
  expect(input.players[1]).toMatchObject({
    team: [{ emblem: 'mark_emblem_mingbian', ability: 'mark_ability_shuangming' }],
  })
  expect(input.actions).toBeUndefined()
  const casts: string[] = []
  const start = () => {
    const battle = createHostBattle(catalog, input)
    battle.registerListener(message => {
      if (message.type === 'SKILL_USE' && message.data.user === battle.playerB.activePet.id)
        casts.push(message.data.baseSkill)
    })
    return new LocalBattleSystem(battle, catalog)
  }
  let host = start()
  const state = async () => {
    await host.waitForPendingDecision()
    const s = await host.getState(undefined, true)
    const p = s.players[1]
    const pet = p.team![0]
    return {
      level: pet.level,
      hp: pet.maxHp,
      cost: pet.skills!.find(s => s.baseId === 'skill_mingwangmieshi')?.rage,
      boundaries: pet.boundaries,
      turn: s.currentTurn,
      marks: pet.marks.map(m => [m.baseId, m.stack]),
      skills: pet.skills!.map(s => s.baseId),
      status: bossStatus(c.run, pet, s.currentTurn, p.rage),
    }
  }
  try {
    await host.ready()
    const before = await state()
    expect(before.boundaries).toEqual([4, 3, 2, 1].map(id => ({ id, hp: id * 200, broken: false, stop: false })))
    expect(before.skills).toEqual(expect.arrayContaining(sins.map(([id]) => id)))
    expect(before).toMatchObject({ level: 105, hp: 1000, cost: 0 })
    expect(content.index.getSkill('skill_mingwangmieshi').rage).toBe(100)
    expect(before.status?.intent).toBe('半血后变身')
    expect(before.status?.skill).toBeTruthy()
    expect(before.skills).toContain('skill_liuyimotianshan')
    const pending = await host.waitForPendingDecision()
    const move = pending.selections[0].find(m => m.type === 'use-skill')!
    await host.submitAction(move)
    const after = await state()
    expect(casts).toEqual([before.status?.skill])
    expect(after.marks.map(m => m[0])).toContain(underworld)
    expect(after.skills).toEqual(before.skills)
    expect(after.skills).toEqual(expect.arrayContaining([sins[2][0], sins[6][0], 'skill_mingwangmieshi']))
    const snapshot = await host.createRuntimeSnapshot()
    await host.cleanup()
    host = start()
    await host.restoreRuntimeSnapshot(snapshot)
    await host.ready()
    expect(await state()).toEqual(after)
  } finally {
    await host.cleanup()
  }
})
it('reveals fixed thresholds at 40 wins and preserves legacy snapshot transitions', () => {
  const run = { ...setup().run, story: 'joseph', path: ['grass', 'water', 'ground', 'sand'], wins: 39 }
  expect(bossForecast(run)).toBeUndefined()
  run.wins++
  const reveal = bossForecast(run)!
  expect(reveal[0]).toContain('65%')
  expect(reveal[1]).toContain('30%')
  expect(reveal.join('')).not.toContain('王魄')
  expect(bossForecast({ ...run, wins: 59, path: [...run.path, 'wind', 'bug'] })).toEqual(reveal)
  expect([100, 80, 60, 40, 20].map(h => kingPhase(h, 100))).toEqual([1, 2, 3, 3, 4])
  expect(nextIntent(intent.idle, 3)).toBe(intent.first)
  expect(nextIntent(intent.secondSpent, 4)).toBe(intent.rest)
  expect(nextIntent(intent.rest, 4)).toBe(intent.idle)
  expect(nextIntent(intent.charging, 4)).toBe(intent.rest)
})

it('guards only one incoming status and retains the rage floor until the end of that soul turn', async () => {
  const {
    AddMarkContext,
    addMark,
    changeRage,
    DamageContext,
    EffectContext,
    EffectTrigger,
    RageContext,
    TurnContext,
    UseSkillContext,
  } = await import('@arcadia-eternity/battle/engine')
  const c = setup()
  const input = journeyBattleInput(content, c)
  const target = c.run.phase.kind === 'battle' && c.run.phase.encounter.enemies[0]
  if (!target) throw Error('Missing target')
  const battle = createHostBattle(catalog, {
    ...input,
    controllers: undefined,
    options: { ...input.options, opening: undefined },
    players: [
      input.players[0],
      { name: '王魄试炼', id: '012345678901234567890', team: [{ ...target, ability: king, maxHp: 1000 }] },
    ],
  })
  const host = new LocalBattleSystem(battle, catalog)
  try {
    await host.ready()
    await host.waitForPendingDecision()
    const { playerB: side, playerA: other } = battle
    const pet = side.activePet
    const ctx = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, other.activePet.skills[0])
    function apply(id: string) {
      const event = new AddMarkContext(ctx, pet, catalog.getMark(id as import('@arcadia-eternity/const').baseMarkId), 1)
      addMark(event)
      return event.available
    }
    function drain() {
      side.currentRage = 70
      changeRage(new RageContext(ctx, side, 'effect', 'reduce', 65))
      return side.currentRage
    }
    expect(drain()).toBe(5)
    pet.currentHp = 500
    battle.applyEffects(new TurnContext(battle), EffectTrigger.TurnEnd)
    expect(drain()).toBe(30)
    expect(apply('mark_ruodianjihao')).toBe(true)
    expect(apply('mark_shaoshang')).toBe(false)
    expect(apply('mark_shaoshang')).toBe(true)
    expect(drain()).toBe(30)
    battle.applyEffects(new TurnContext(battle), EffectTrigger.TurnEnd)
    expect(drain()).toBe(5)

    const turn = new TurnContext(battle)
    const enemy = other.activePet
    const attack = new UseSkillContext(turn, other, enemy, enemy.skills[0].target, enemy.skills[0])
    const hit = () => battle.applyEffects(new DamageContext(attack, attack.skill, pet, 1), EffectTrigger.OnDamage)
    pet.currentHp = 201
    hit()
    expect(side.currentRage).toBe(5)
    pet.currentHp = 200
    hit()
    expect(side.currentRage).toBe(100)
    expect(pet.marks.some(m => m.baseId === 'mark_shaoshang' && m.isActive)).toBe(false)
    expect(drain()).toBe(5)
    hit()
    expect(side.currentRage).toBe(5)
    const counter = new UseSkillContext(turn, side, pet, pet.skills[0].target, pet.skills[0])
    const priority = counter.priority
    battle.applyEffects(counter, EffectTrigger.BeforeSort)
    expect(counter.priority).toBe(priority + 1)
    battle.applyEffects(turn, EffectTrigger.TurnEnd)
    expect(side.currentRage).toBe(55)
  } finally {
    await host.cleanup()
  }
})

it('changes scoring with each phase and limits blood rage to the opening of phase two', () => {
  const policies: Record<string, BattlePolicy> = bossPolicies
  const kingPolicy = policies[[king, 'shengmingtongdao', 'wangzhedizhen'].join('/')]
  const satan = bossPolicies[underworld]
  let effective = ''
  function pick(
    policy: BattlePolicy,
    rage: number,
    ids: string[],
    hp = 1000,
    stack: number = intent.idle,
    enraged = false,
  ) {
    const active = {
      id: 'a',
      level: 100,
      element: 'Normal',
      marks: [{ baseId: king, stack }],
      currentHp: hp,
      maxHp: 1000,
      speciesID: policy === kingPolicy ? 'joseph-community:pet_yuese' : enraged ? 'pet_baozousadan' : 'pet_sadan',
    }
    const actions = ids.map(skill => ({ type: 'use-skill', skill }))
    const choice = policy.decide({
      self: { active, team: [active], rage },
      opponent: { active: { ...active, currentHp: 900 }, rage: 30 },
      actions,
      turn: 1,
      skill: ({ skill }: { skill: string }) => ({
        id: skill,
        baseId: skill,
        power: 90,
        accuracy: 100,
        effectiveness: skill === effective ? 2 : 1,
        multihit: 1,
        priority: 0,
        rage: 20,
        operations: [],
        markRelations: [],
      }),
      randomInt: () => 0,
    } as unknown as DecisionContext)
    return 'skill' in choice ? choice.skill : undefined
  }
  const slash = 'joseph-community:skill_huankongshengzhan'
  const blood = 'joseph-community:skill_wangzhexueni'
  const wave = 'joseph-community:skill_zhenshinikongbo'
  expect(pick(kingPolicy, 100, [slash, blood, wave])).toBe(wave)
  expect(pick(kingPolicy, 30, [blood, slash])).toBe(slash)
  const window = nextIntent(intent.idle, 2)
  expect(pick(kingPolicy, 30, [slash, blood], 800, window)).toBe(blood)
  expect(pick(kingPolicy, 70, [blood, slash], 800, window)).toBe(slash)
  const spent = nextIntent(window, 2)
  expect(nextIntent(spent, 2)).toBe(spent)
  expect(pick(kingPolicy, 30, [blood, slash], 700, spent)).toBe(slash)
  const first = 'joseph-community:skill_shengmingtongdao'
  const second = 'joseph-community:skill_wangzhedizhen'
  const pool = [blood, slash, first, second]
  for (const hp of [600, 400, 201]) {
    const phase = kingPhase(hp, 1000)
    expect(phase).toBe(3)
    for (effective of [first, second]) {
      expect(pick(kingPolicy, 30, pool, hp, nextIntent(spent, phase))).toBe(effective)
      expect(pick(kingPolicy, 30, pool, hp, intent.rest)).toBe(effective)
    }
  }
  effective = ''
  expect(pick(kingPolicy, 100, [...pool, wave], 200)).toBe(wave)
  expect(pick(satan, 30, [sins[0][0], sins[6][0]], 800, intent.idle, true)).toBe(sins[6][0])
  expect(pick(satan, 30, [sins[6][0], sins[0][0]])).toBe(sins[0][0])
  for (const id of ['skill_mingwangmieshi', 'skill_liuyimotianshan'])
    expect(pick(satan, 100, [sins[0][0], id])).toBe(id)
})

it('keeps pre-expansion guardian forecasts readable across both save formats', () => {
  const boss = guardianBoss('southern-soul-beasts-community:pet_tonghunshou')!
  // Legacy base six, slot four. Rotation saves used seven for the six-move wind pool.
  const legacy = 1 + 2 * (1 + 6 * (4 + 6 * 0))
  const rotation = 2 ** 36 + 1 + 2 * (5 + 7 * (2 + 7 * (6 + 7 * 100)))
  expect(boss.plannedSkill(legacy)).toBe('southern-soul-beasts-community:skill_yizhao')
  expect(boss.plannedSkill(rotation)).toBe('southern-soul-beasts-community:skill_tongshen')
  expect(boss.status(rotation)).toMatchObject({ phase: 2, intent: '瞳神 · 伤害下限 200 · 100 怒' })
})

it('pins both finale spreads and keeps the transformation independent of rage after crossing half health', async () => {
  const { TurnContext, EffectTrigger, UseSkillContext, DamageContext, DetermineSelectionsContext } =
    await import('@arcadia-eternity/battle/engine')
  expect(finalFighter(250, liberation)).toMatchObject({
    nature: 'Hardy',
    maxHp: 1150,
    ivs: { hp: 31, atk: 16, def: 31, spa: 16, spd: 31, spe: 16 },
    evs: { hp: 252 },
  })
  const input = journeyBattleInput(content, setup())
  const battle = createHostBattle(catalog, input)
  const host = new LocalBattleSystem(battle, catalog)
  try {
    await host.ready()
    await host.waitForPendingDecision()
    const side = battle.playerB,
      pet = side.activePet,
      enemy = battle.playerA.activePet
    const mark = pet.marks.find(m => m.baseId === awakening)!
    const turn = new TurnContext(battle)
    const hit = new UseSkillContext(turn, battle.playerA, enemy, enemy.skills[0].target, enemy.skills[0])
    const damage = () => battle.applyEffects(new DamageContext(hit, hit.skill, pet, 1), EffectTrigger.OnDamage)
    side.currentRage = 0
    pet.currentHp = 501
    damage()
    expect(finalePlan(awakening, mark.stack).stage).toBe(1)
    pet.currentHp = 500
    damage()
    pet.currentHp = 710
    battle.applyEffects(
      new DetermineSelectionsContext(battle, side, side.getSelectionCandidates()),
      EffectTrigger.OnDetermineSelections,
    )
    expect(finalePlan(awakening, mark.stack)).toEqual({ stage: 2, skill: 'skill_mingwangmieshi' })
    expect(side.currentRage).toBe(0)
    const sealed = new DetermineSelectionsContext(battle, side, side.getSelectionCandidates())
    sealed.disable(o => o.type === 'use-skill' && battle.getSkillByID(o.skill).baseId === 'skill_mingwangmieshi')
    battle.applyEffects(sealed, EffectTrigger.OnDetermineSelections)
    expect(finalePlan(awakening, mark.stack)).toEqual({ stage: 2, skill: 'skill_shenpan_jiangtefang' })
    sealed.disable(o => o.type === 'use-skill' && battle.getSkillByID(o.skill).baseId === 'skill_shenpan_jiangtefang')
    battle.applyEffects(sealed, EffectTrigger.OnDetermineSelections)
    expect(finalePlan(awakening, mark.stack)).toEqual({ stage: 2, skill: undefined })
    side.currentRage = 100
    battle.applyEffects(
      new DetermineSelectionsContext(battle, side, side.getSelectionCandidates()),
      EffectTrigger.OnDetermineSelections,
    )
    expect(finalePlan(awakening, mark.stack).skill).toBe('skill_mingwangmieshi')
  } finally {
    await host.cleanup()
  }
})

it('liberates once across both thresholds, removes dispellable marks and keeps the rage floor', async () => {
  const {
    TurnContext,
    EffectTrigger,
    UseSkillContext,
    DamageContext,
    EffectContext,
    AddMarkContext,
    addMark,
    changeRage,
    RageContext,
  } = await import('@arcadia-eternity/battle/engine')
  const c = setup()
  const input = journeyBattleInput(content, c)
  if (c.run.phase.kind !== 'battle') throw Error('Missing encounter')
  const target = c.run.phase.encounter.enemies[0]
  // Use a base-pack carrier to test the encounter ability without the community pack.
  const battle = createHostBattle(catalog, {
    ...input,
    controllers: undefined,
    options: { ...input.options, opening: undefined },
    players: [
      input.players[0],
      { name: '试炼', id: '012345678901234567890', team: [{ ...target, ability: liberation, maxHp: 1150 }] },
    ],
  })
  const host = new LocalBattleSystem(battle, catalog)
  try {
    await host.ready()
    await host.waitForPendingDecision()
    const side = battle.playerB,
      pet = side.activePet,
      enemy = battle.playerA.activePet
    const turn = new TurnContext(battle)
    const ctx = new EffectContext(turn, EffectTrigger.TurnStart, enemy.skills[0])
    const attack = new UseSkillContext(turn, battle.playerA, enemy, enemy.skills[0].target, enemy.skills[0])
    const hit = () => battle.applyEffects(new DamageContext(attack, attack.skill, pet, 1), EffectTrigger.OnDamage)
    const mark = pet.marks.find(m => m.baseId === liberation)!
    const apply = (id: string) =>
      addMark(new AddMarkContext(ctx, pet, catalog.getMark(id as import('@arcadia-eternity/const').baseMarkId), 1))
    const drain = () => changeRage(new RageContext(ctx, side, 'effect', 'reduce', 100))
    side.currentRage = 70
    drain()
    expect(side.currentRage).toBe(30)
    apply('mark_shaoshang')
    apply('mark_ruodianjihao')
    expect(pet.marks.some(m => m.baseId === 'mark_shaoshang')).toBe(true)
    const { CreateStatStageMark, StatTypeWithoutHp } = await import('@arcadia-eternity/battle/engine')
    addMark(new AddMarkContext(ctx, pet, CreateStatStageMark(StatTypeWithoutHp.def, 2), 2))
    addMark(new AddMarkContext(ctx, pet, CreateStatStageMark(StatTypeWithoutHp.spa, -1), -1))
    const stages = () => pet.marks.filter(m => m.isActive && m.tags.includes('statStage'))
    expect(stages()).toHaveLength(2)
    pet.currentHp = 345
    hit()
    expect(mark.isActive).toBe(true)
    expect(finalePlan(liberation, mark.stack).stage).toBe(3)
    expect(stages()).toHaveLength(0)
    expect(side.currentRage).toBe(100)
    expect(
      pet.marks.filter(m => m.isActive && ['mark_shaoshang', 'mark_ruodianjihao'].includes(m.baseId)),
    ).toHaveLength(0)
    drain()
    apply('mark_ruodianjihao')
    pet.currentHp = 800
    hit()
    pet.currentHp = 300
    hit()
    expect(pet.marks.some(m => m.isActive && m.baseId === 'mark_ruodianjihao')).toBe(true)
    expect(side.currentRage).toBe(30)
    const counter = new UseSkillContext(turn, side, pet, pet.skills[0].target, pet.skills[0])
    const priority = counter.priority
    battle.applyEffects(counter, EffectTrigger.BeforeSort)
    expect(counter.priority).toBe(priority + 1)
    battle.applyEffects(turn, EffectTrigger.TurnEnd)
    expect(side.currentRage).toBe(50)
  } finally {
    await host.cleanup()
  }
})
