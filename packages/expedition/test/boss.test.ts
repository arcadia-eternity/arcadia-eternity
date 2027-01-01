import { expect, it } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { createContentCatalog, DurationType, Modifier, Signal } from '@arcadia-eternity/battle/engine'
import { LocalBattleSystem, createHostBattle } from '@arcadia-eternity/battle/host'
import {
  liberation,
  awakening,
  underworld,
  finalePlan,
  finalFighter,
} from '@arcadia-eternity/expedition-assets/battle/standard/finale'
import { nextFinisher } from '@arcadia-eternity/expedition-assets/battle/standard/scoring'
import { Category, individualValueSpread } from '@arcadia-eternity/const'
import { createCatalog, createEffects } from '@arcadia-eternity/data-pack-base/effects'
import { collect, createMember, depart, enterBattle, expeditionExtension, journeyBattleInput, newProfile } from '../src'
import { bossForecast, bossStatus } from '../src/standard/bosses'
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
it('scales live flat stat losses by recipient level in expedition, including after restore', async () => {
  const campaign = setup()
  campaign.run.team[0].level = 5
  const input = journeyBattleInput(content, campaign)
  const battle = createHostBattle(catalog, input)
  async function check(current: typeof battle) {
    try {
      const pet = current.playerA.activePet
      const enemy = current.playerB.activePet
      const loss = new Signal(-50)
      for (const key of ['atk', 'def', 'spa', 'spd', 'spe'] as const) {
        const base = pet.stat[key]
        const remove = pet.attributeSystem.addModifier(key, new Modifier(DurationType.binding, key, loss, 'delta', 0))
        expect(pet.stat[key]).toBe(base - 2)
        loss.next(0)
        expect(pet.stat[key]).toBe(base)
        loss.next(-100)
        expect(pet.stat[key]).toBe(base - 5)
        loss.next(30)
        expect(pet.stat[key]).toBe(base + 30)
        loss.next(-50)
        remove()
        expect(pet.stat[key]).toBe(base)
      }
      const speed = enemy.stat.spe
      enemy.attributeSystem.addModifier('spe', new Modifier(DurationType.binding, 'speed', loss, 'delta', 0))
      expect(enemy.stat.spe).toBe(speed - 50)
    } finally {
      await current.cleanup()
    }
  }
  const saved = JSON.parse(JSON.stringify(catalog.snapshot(battle)))
  await check(battle)
  await check(catalog.restore(saved))
})

it('applies finale rules only to the matching story encounter and keeps ordinary leaders at two segments', () => {
  const c = setup()
  if (c.run.phase.kind !== 'battle') throw Error('Missing encounter')
  const { encounter } = c.run.phase
  const [foe] = encounter.enemies
  const input = journeyBattleInput(content, c)
  const rival = Object.keys(input.controllers!)[0]
  expect(input.controllers![rival]).toBe(awakening)
  expect(input.options?.opening?.players?.[rival]?.rage).toBe(30)
  expect(input.options?.opening?.pets?.[foe.id]).toMatchObject({
    life: { divisions: 5, protectAssignments: true },
    marks: [{ baseId: underworld }, { baseId: awakening }],
  })
  encounter.kind = 'leader'
  const ordinary = journeyBattleInput(content, c)
  expect(Object.values(ordinary.controllers!)).not.toContain(awakening)
  expect(ordinary.options?.opening?.pets?.[foe.id]).toMatchObject({ life: { divisions: 2 }, marks: [] })
  expect(ordinary.players[1]).toMatchObject({ team: [{ skills: foe.skills }] })
})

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
      status: bossStatus(c.run, pet, s.currentTurn),
      planned: finalePlan(awakening, pet.marks.find(m => m.baseId === awakening)!.stack).skill,
    }
  }
  try {
    await host.ready()
    const before = await state()
    expect(before.boundaries).toEqual([4, 3, 2, 1].map(id => ({ id, hp: id * 200, broken: false, stop: false })))
    expect(before.skills).toEqual(
      expect.arrayContaining([
        'skill_kuangbaozhiyi',
        'skill_yuwangzhiyi',
        'skill_baoshizhixin',
        'skill_tanlanzhiyi',
        'skill_xuruozhiyi',
        'skill_dujizhiyi',
        'skill_aomanzhiyi',
        'skill_mingwangmieshi',
      ]),
    )
    expect(before).toMatchObject({ level: 105, hp: 1000, cost: 0 })
    expect(content.index.getSkill('skill_mingwangmieshi').rage).toBe(100)
    expect(before.status).toEqual({ phase: 1, total: 2, segments: 5, title: '七宗炼狱' })
    expect(before.planned).toBeTruthy()
    expect(before.skills).toContain('skill_liuyimotianshan')
    const pending = await host.waitForPendingDecision()
    const move = pending.selections[0].find(m => m.type === 'use-skill')!
    await host.submitAction(move)
    const after = await state()
    expect(casts).toEqual([before.planned])
    expect(after.marks.map(m => m[0])).toContain(underworld)
    expect(after.skills).toEqual(before.skills)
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
it.each([true, false])(
  'keeps the half-health transformation through consecutive joint turns (reward %s)',
  async allowFaintSwitch => {
    const c = setup()
    if (c.run.phase.kind !== 'battle') throw Error('Missing encounter')
    c.run.phase.encounter.enemies[0].hp = 0.5
    c.run.team[0].hp = 0.002
    for (const [species, skill] of [
      ['pet_xiuxiu', 'skill_lizhua'],
      ['pet_laao', 'skill_zhongzibaodan'],
    ]) {
      c.run.team.push(
        createMember(content, species, {
          species,
          name: species,
          skills: [skill],
          level: 100,
          nature: 'Hardy',
          ivs: individualValueSpread(31),
        }),
      )
    }
    const input = journeyBattleInput(content, c)
    const battle = createHostBattle(catalog, {
      ...input,
      options: { ...input.options, allowFaintSwitch, simultaneousSwitchSkills: true },
    })
    const host = new LocalBattleSystem(battle, catalog)
    const casts: string[] = []
    battle.registerListener(m => {
      if (m.type === 'SKILL_USE' && m.data.user === battle.playerB.activePet.id) casts.push(m.data.baseSkill)
    })
    try {
      await host.ready()
      const first = await host.waitForPendingDecision()
      await host.submitAction(first.selections[0].find(a => a.type === 'use-skill')!)
      for (const move of ['skill_mingwangmieshi', 'skill_liuyimotianshan']) {
        const pending = await host.waitForPendingDecision()
        const locked = battle.playerB.selection
        if (locked?.type !== 'switch-skill' || !locked.skill) throw Error('Missing joint decision')
        expect(battle.getSkillByID(locked.skill).baseId).toBe(move)
        await host.submitAction(pending.selections[0].find(a => a.type === 'switch-skill')!)
      }
      await host.waitForPendingDecision()
      expect(casts).toEqual(['skill_kuangbaozhiyi', 'skill_mingwangmieshi', 'skill_liuyimotianshan'])
    } finally {
      await host.cleanup()
    }
  },
)

it('reveals the final boss thresholds at 40 wins', () => {
  const run = { ...setup().run, story: 'joseph', path: ['grass', 'water', 'ground', 'sand'], wins: 39 }
  expect(bossForecast(run)).toBeUndefined()
  run.wins++
  const reveal = bossForecast(run)!
  expect(reveal[0]).toContain('65%')
  expect(reveal[1]).toContain('30%')
  expect(bossForecast({ ...run, wins: 59, path: [...run.path, 'wind', 'bug'] })).toEqual(reveal)
})

it('transforms at half health without rage and grants bonus damage only on the first hit', async () => {
  const { TurnContext, EffectTrigger, UseSkillContext, DamageContext, DetermineSelectionsContext, SkillPhase } =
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
    const verdict = pet.skills.find(s => s.baseId === 'skill_mingwangmieshi')!
    pet.currentHp = 500
    side.currentRage = 0
    const transform = new UseSkillContext(turn, side, pet, verdict.target, verdict)
    transform.setSureHit()
    battle.phaseManager.run(new SkillPhase(transform))
    expect(pet.species.id).toBe('pet_baozousadan')
    expect(pet.currentHp).toBe(800)
    const attack = new UseSkillContext(turn, side, pet, pet.skills[0].target, pet.skills[0])
    const bonus = (hit: number) => {
      attack.landedHitCount = hit
      const event = new DamageContext(attack, attack.skill, enemy, 100)
      battle.applyEffects(event, EffectTrigger.OnBeforeCalculateDamage)
      return event.modified[1]
    }
    expect([bonus(1), bonus(2)]).toEqual([10, 0])
    side.currentRage = 0
    battle.applyEffects(turn, EffectTrigger.TurnEnd)
    expect(side.currentRage).toBe(30)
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
