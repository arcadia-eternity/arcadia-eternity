import { setEffectHp } from '../../src/engine/phase/damage'
import { SwitchPetPhase } from '../../src/engine/phase/switch'
import { SwitchPetContext, AddMarkContext, EffectContext } from '../../src/engine/context'
import { addMark } from '../../src/engine/phase/AddMarkPhase'
import { CreateStatStageMark } from '../../src/engine/mark'
import { StatTypeWithoutHp } from '@arcadia-eternity/const'
import type { FusionOptions, FusionBuilder } from '../../src/engine/content/authoring/contracts'
import { defineEffects } from '../../src/engine/content/authoring/define-effects'
import { ops, targets, conditions } from '../../src/engine/content/authoring/runtime'
import { DetermineSelectionsPhase } from '../../src/engine/phase/selection'
import { afterEach, expect, it, vi } from 'vitest'
import {
  BattleMessageType,
  effectiveElements,
  resolveEnvironmentBattleOptions,
  EffectTrigger,
  BattlePhase,
  BattleStatus,
} from '@arcadia-eternity/const'
import { createContentCatalog } from '../../src/engine/content/definition-catalog'
import { createContentIndex } from '../../src/engine/content/content-index'
import { BattleStartPhase, executeTurnOperation, TurnContext, UseSkillContext, type Battle } from '../../src/engine'

const battles: Battle[] = []
const runs: Promise<void>[] = []
afterEach(async () => {
  vi.restoreAllMocks()
  for (const battle of battles.splice(0)) await battle.cleanup()
  await Promise.all(runs.splice(0))
})

type Options = FusionOptions | FusionBuilder
const defaults = { skills: ['spark'], marks: ['timer'] }

function makeCatalog(
  input: ReturnType<typeof data>,
  revision: string,
  options: Options = defaults,
  partner = targets.ownerPet
    .flatMap(actor => {
      const species = actor.base.id === 'alpha' ? 'beta' : 'alpha'
      return (
        actor.owner?.team.filter(p => p.isAlive && p.base.id === species && !actor.owner?.activePets.includes(p)) ?? []
      )
    })
    .first(),
) {
  return createContentCatalog(input, revision, () => {
    const join = typeof options === 'function' ? ops.fuse(partner, options) : ops.fuse(partner, 'joined', options)
    const effects = defineEffects({
      split_rage: {
        triggers: [EffectTrigger.OnMarkDurationEnd],
        apply: targets.ownerPet.apply(
          ops.separate((joined, first, second) => ({
            first: { rage: Math.min(first.maxRage, joined.rage - 1) },
            second: { rage: Math.min(second.maxRage, second.rage + 2) },
          })),
        ),
      },
      pulse: {
        triggers: [EffectTrigger.TurnEnd],
        apply: targets.ownerPet.apply(ops.executeKill()),
      },
      leave: {
        triggers: [EffectTrigger.OnOwnerSwitchOut],
        apply: targets.ownerPet.apply(ops.separate()),
      },
      expiry: {
        triggers: [EffectTrigger.OnMarkDurationEnd],
        apply: targets.ownerPet.apply(ops.executeKill()),
      },
      lock: {
        triggers: [EffectTrigger.OnDetermineSelections],
        when: ctx => ctx.parent.pet === ctx.read(targets.ownerPet.first()) && ctx.parent.pet.isAlive,
        apply: targets.selfPlayer.apply(ops.disableSelections(option => option.type === 'switch-pet')),
      },
      prevent: {
        triggers: [EffectTrigger.BeforeDefeat],
        when: conditions.ownerIsDefeated,
        apply: targets.ownerPet.apply(ops.separate({ first: { hp: 1 }, second: { hp: 1 } })),
      },
      after: {
        triggers: [EffectTrigger.OnDefeat],
        when: conditions.ownerIsDefeated,
        apply: targets.ownerPet.apply(ops.separate({ first: { hp: 0 }, second: { hp: 2 } })),
      },
      split: {
        triggers: [EffectTrigger.OnMarkDurationEnd],
        apply: targets.ownerPet.apply(
          ops.separate((joined, first, second) => ({
            first: { hp: Math.min(first.currentHp, joined.currentHp), marks: ['saved'], stages: 'clear' },
            second: { hp: second.currentHp - 1 },
            active: 'second',
          })),
        ),
      },
      check_partner: {
        triggers: [EffectTrigger.OnDetermineSelections, EffectTrigger.BeforeUseSkillCheck],
        apply: targets.sourceSkill.apply(ops.requireFusionPartner(partner)),
      },
      join_at_end: {
        triggers: [EffectTrigger.TurnEnd],
        apply: targets.ownerPet.apply(join),
      },
      join: {
        triggers: [EffectTrigger.SkillUseEnd],
        when: ctx => conditions.selfUsesSkill(ctx) && ctx.parent.landedHitCount > 0,
        apply: targets.ownerPet.apply(join),
      },
    })
    return { effects: new Map(Object.entries(effects)), parameters: new Map() }
  })
}
function data() {
  const stats = { hp: 200, atk: 100, def: 100, spa: 100, spd: 100, spe: 100 }
  const species = {
    num: 1,
    genderRatio: null,
    heightRange: [1, 2],
    weightRange: [1, 2],
    baseStats: stats,
    ability: [],
    emblem: [],
    learnable_skills: [],
  }
  const move = { category: 'Physical', power: 10, rage: 0, accuracy: 100, sureHit: true }
  return {
    marks: [
      { id: 'innate', effect: [] },
      {
        id: 'timer',
        effect: ['expiry', 'lock'],
        config: { duration: 2, persistent: false, durationClock: { kind: 'globalRound', start: 'nextRound' } },
      },
      { id: 'prevent', effect: ['prevent'] },
      { id: 'after', effect: ['after'] },
      {
        id: 'split',
        effect: ['split'],
        config: { duration: 2, persistent: false, durationClock: { kind: 'globalRound', start: 'nextRound' } },
      },
      { id: 'leave', effect: ['leave'] },
      {
        id: 'split_rage',
        effect: ['split_rage'],
        config: { duration: 1, persistent: false, durationClock: { kind: 'globalRound', start: 'nextRound' } },
      },
      { id: 'other', effect: ['pulse'] },
      {
        id: 'saved',
        effect: ['expiry'],
        config: { duration: 1, persistent: false, durationClock: { kind: 'globalRound', start: 'nextRound' } },
      },
    ],
    skills: [
      { ...move, id: 'merge', element: 'Normal', priority: 1, effect: ['check_partner', 'join'] },
      { ...move, id: 'spark', element: 'Electric' },
      { ...move, id: 'quake', element: 'Ground' },
      { ...move, id: 'wait', element: 'Normal', category: 'Status', power: 0 },
    ],
    species: [
      { ...species, id: 'alpha', elements: ['Fire', 'Electric'], ability: ['innate'] },
      { ...species, id: 'beta', element: 'Water' },
      {
        ...species,
        id: 'joined',
        element: 'Normal',
        elements: ['Fire', 'Electric'],
        battleOnly: true,
        ability: ['innate'],
      },
    ],
  }
}
const stats = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
function pet(species: string) {
  return {
    species,
    name: species,
    level: 100,
    nature: 'Hardy',
    evs: stats,
    ivs: stats,
    skills: ['merge', 'spark', 'quake', 'wait'],
  }
}
function setup(mechanics = { dualElements: true }, team = ['alpha', 'beta', 'alpha'], options: Options = defaults) {
  const catalog = makeCatalog(data(), 'fusion/v1', options)
  const [a, b] = catalog.parsePlayers([
    { name: 'A', team: team.map(pet) },
    { name: 'B', team: [pet('alpha')] },
  ])
  const battle = catalog.createBattle(a, b, {
    ...resolveEnvironmentBattleOptions({ mechanics }),
    rngSeed: 'fusion',
    timerConfig: { enabled: false },
  })
  battles.push(battle)
  return { catalog, battle, a, b }
}
function start(battle: Battle) {
  expect(battle.phaseManager.run(new BattleStartPhase(battle)).success).toBe(true)
  battle.currentPhase = BattlePhase.SelectionPhase
  for (const side of [battle.playerA, battle.playerB])
    for (const pet of side.activePets)
      expect(battle.phaseManager.run(new DetermineSelectionsPhase(battle, side, pet)).success).toBe(true)
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
}
function turn(battle: Battle, left?: string, right?: string) {
  const ctx = new TurnContext(battle)
  for (const side of [battle.playerA, battle.playerB]) {
    const choice = side === battle.playerA ? left : right
    const move = side.activePet.skills.find(s => s.baseId === choice)
    if (choice && !move) throw Error('Missing skill')
    side.selection = move
      ? { player: side.id, type: 'use-skill', skill: move.id, target: move.target }
      : { player: side.id, type: 'do-nothing' }
  }
  executeTurnOperation(ctx, battle)
  return ctx.appledContexts.filter((cast): cast is UseSkillContext => cast instanceof UseSkillContext)
}

it('没有环境开关时效果可以合体，素材和合体都按单属性回退', () => {
  expect(effectiveElements({ elements: ['Fire', 'Electric'] })).toEqual(['Fire'])
  expect(effectiveElements({ element: 'Normal', elements: ['Fire', 'Electric'] })).toEqual(['Normal'])
  const catalog = makeCatalog(data(), 'defaults')
  const [a, b] = catalog.parsePlayers([
    { name: 'A', team: [pet('alpha'), pet('beta')] },
    { name: 'B', team: [pet('beta')] },
  ])
  const battle = catalog.createBattle(a, b, { timerConfig: { enabled: false } })
  battles.push(battle)
  start(battle)
  expect(a.activePet.elements).toEqual(['Fire'])
  expect(a.canSelect(a.getAvailableSkills()[0])).toBe(true)
  const members = a.team.map(p => p.id)
  turn(battle, 'merge')
  expect(a.activePet.fusion?.members).toEqual(members)
  expect(a.activePet.elements).toEqual(['Normal'])
  expect(a.activePet.toMessage(a.id).elements).toBeUndefined()
})

it('整次技能未命中时保留双方和原有印记', () => {
  const source = data()
  Object.assign(source.skills[0], { sureHit: false, accuracy: 0 })
  const catalog = makeCatalog(source, 'miss')
  const [a, b] = catalog.parsePlayers([
    { name: 'A', team: [pet('alpha'), pet('beta')] },
    { name: 'B', team: [pet('beta')] },
  ])
  const battle = catalog.createBattle(a, b, { timerConfig: { enabled: false } })
  battles.push(battle)
  start(battle)
  const lead = a.activePet
  const [cast] = turn(battle, 'merge')
  expect(cast.landedHitCount).toBe(0)
  expect(a.team).toHaveLength(2)
  expect(a.activePet).toBe(lead)
  expect(lead.marks.map(m => m.baseId)).toEqual(['innate'])
})

it.each([true, false])('双属性开关决定回退、本系和防守倍率 %s', dualElements => {
  const { battle, a, b } = setup({ dualElements })
  start(battle)
  expect(a.activePet.elements).toEqual(dualElements ? ['Fire', 'Electric'] : ['Fire'])
  expect(a.team[2].toMessage(b.id)).not.toHaveProperty('elements')
  const [hit] = turn(battle, 'spark')
  expect(hit.opponentEffectiveness).toBe(dualElements ? 0.5 : 1)
  // 10 base damage, times 1.5 for secondary STAB and 0.5 for resistance.
  expect(hit.baseDamage).toBe(dualElements ? 7 : 10)
  const [ground] = turn(battle, 'quake')
  expect(ground.opponentEffectiveness).toBe(dualElements ? 4 : 2)
  expect(ground.baseDamage).toBe(dualElements ? 40 : 20)
})

it.each([
  ['alpha', 'beta'],
  ['beta', 'alpha'],
])('从 %s 发动与 %s 的合体，后手打中新实体，满两回合才倒下', (lead, partner) => {
  const { battle, a, b } = setup({ dualElements: false }, [lead, partner, 'alpha'])
  start(battle)
  const members = a.team.slice(0, 2)
  const fainted: string[] = []
  battle.registerListener(m => {
    if (m.type === BattleMessageType.PetDefeated) fainted.push(m.data.pet)
  })
  const [, reply] = turn(battle, 'merge', 'quake')
  const joined = a.activePet
  expect(reply.actualTarget).toBe(joined)
  expect(joined.toMessage(b.id)).toMatchObject({
    speciesID: 'joined',
    element: 'Normal',
    fusion: { members: members.map(p => p.id) },
  })
  expect(joined.skills.map(s => s.baseId)).toEqual(['spark'])
  expect(joined.marks.map(m => m.baseId)).toEqual(['innate', 'timer'])
  expect(a.team).toHaveLength(2)
  expect(battle.phaseManager.run(new DetermineSelectionsPhase(battle, a)).success).toBe(true)
  expect(a.getAvailableSelection().filter(s => s.type === 'switch-pet')).toHaveLength(0)
  expect(fainted).toEqual([])
  turn(battle, 'spark')
  expect(joined.isAlive).toBe(true)
  turn(battle, 'spark')
  expect(fainted).toEqual([joined.id])
  expect(joined.currentHp).toBe(0)
  expect(a.getAvailableSwitch().map(s => s.pet)).toEqual([a.team[1].id])
})

it.each(['absent', 'fainted'])('合体不可用时不提供选项，强制请求不能造成伤害 %s', reason => {
  const { battle, a, b } = setup(undefined, reason === 'absent' ? ['alpha'] : ['alpha', 'beta'])
  start(battle)
  if (reason === 'fainted') {
    a.team[1].currentHp = 0
    a.team[1].isAlive = false
    battle.phaseManager.run(new DetermineSelectionsPhase(battle, a))
  }
  expect(a.canSelect(a.getAvailableSkills()[0])).toBe(false)
  turn(battle, 'merge')
  expect(b.activePet.currentHp).toBe(b.activePet.stat.maxHp)
  expect(a.activePet.species.id).toBe('alpha')
})

it('未配置期限和锁定时可以换下，合体生命按双方总量折算', () => {
  const { battle, a } = setup(undefined, undefined, {
    skills: defaults.skills,
  })
  start(battle)
  a.team[1].currentHp = 1
  const fraction = (a.team[0].currentHp + 1) / (a.team[0].stat.maxHp + a.team[1].stat.maxHp)
  turn(battle, 'merge')
  const joined = a.activePet
  expect(joined.currentHp).toBe(Math.ceil(joined.stat.maxHp * fraction))
  for (let i = 0; i < 5; i++) turn(battle)
  expect(joined.isAlive).toBe(true)
  expect(a.getAvailableSwitch().map(s => s.pet)).toEqual([a.team[1].id])
})

it('效果限定后备时排除出战者，同一只后备不能被重复选择', () => {
  const catalog = makeCatalog(data(), 'doubles/fusion')
  const [a, b] = catalog.parsePlayers([
    { name: 'A', team: ['alpha', 'alpha', 'beta'].map(pet) },
    { name: 'B', team: ['alpha', 'beta'].map(pet) },
  ])
  const battle = catalog.createBattle(a, b, { format: 'doubles', timerConfig: { enabled: false } })
  battles.push(battle)
  start(battle)
  const [first, second, reserve] = a.team
  expect(b.canSelect(b.getAvailableSkills()[0])).toBe(false)
  const merge = a.getAvailableSkills().find(s => s.skill === first.skills[0].id)!
  a.doubles!.firstSelection = a.getAvailableSwitch()[0]
  expect(a.getAvailableSkills().some(s => s.skill === second.skills[0].id)).toBe(false)
  a.doubles!.firstSelection = merge
  expect(a.getAvailableSwitch()).toEqual([])
  expect(a.getAvailableSkills().some(s => s.skill === second.skills[0].id)).toBe(false)
  a.selection = { type: 'do-nothing', player: a.id, actor: second.id }
  b.doubles!.firstSelection = { type: 'do-nothing', player: b.id, actor: b.team[0].id }
  b.selection = { type: 'do-nothing', player: b.id, actor: b.team[1].id }
  executeTurnOperation(new TurnContext(battle), battle)
  expect(a.doubles!.slots[0]!.fusion?.members).toEqual([first.id, reserve.id])
  expect(a.doubles!.slots[1]).toBe(second)
  expect(a.team).toHaveLength(2)
})

it('只读索引和运行目录拒绝非法属性，合体结果不可直接上阵', () => {
  for (const id of ['Fire', 'unknown']) {
    const invalid = data()
    Object.assign(invalid.species[0], { elements: ['Fire', id] })
    expect(() =>
      createContentIndex(invalid, 'invalid', {
        effectIds: [
          'check_partner',
          'join',
          'expiry',
          'lock',
          'prevent',
          'after',
          'split',
          'leave',
          'pulse',
          'split_rage',
        ],
      }),
    ).toThrow()
    expect(() => makeCatalog(invalid, 'invalid')).toThrow()
  }
  expect(() => setup(undefined, ['joined'])).toThrow(/只能在战斗中/)
  expect(() => ops.fuse(targets.selfTeam.first(), 'joined', { skills: [] })).toThrow()
  expect(() => ops.fuse(targets.selfTeam.first(), 'joined', { skills: ['spark', 'spark'] })).toThrow()
})

it('特性可以在回合结束独立触发合体，双方都不使用技能', () => {
  const source = data()
  Object.assign(source.marks[0], { effect: ['join_at_end'] })
  const catalog = makeCatalog(source, 'passive')
  const [a, b] = catalog.parsePlayers([
    { name: 'A', team: [pet('alpha'), pet('beta')] },
    { name: 'B', team: [pet('alpha')] },
  ])
  const battle = catalog.createBattle(a, b, { timerConfig: { enabled: false } })
  battles.push(battle)
  start(battle)
  turn(battle)
  expect(a.activePet.species.id).toBe('joined')
  expect(b.activePet.species.id).toBe('alpha')
  expect(a.activePet.marks.find(mark => mark.baseId === 'timer')?.duration).toBe(2)
})

it('普通攻击只挂合体效果时没有搭档也能正常结算', () => {
  const source = data()
  Object.assign(source.skills[0], { effect: ['join'] })
  const catalog = makeCatalog(source, 'optional')
  const [a, b] = catalog.parsePlayers([
    { name: 'A', team: [pet('alpha')] },
    { name: 'B', team: [pet('beta')] },
  ])
  const battle = catalog.createBattle(a, b, { timerConfig: { enabled: false } })
  battles.push(battle)
  start(battle)
  expect(a.canSelect(a.getAvailableSkills()[0])).toBe(true)
  turn(battle, 'merge')
  expect(b.activePet.currentHp).toBeLessThan(b.activePet.stat.maxHp)
  expect(a.activePet.fusion).toBeUndefined()
})

it('真实选招后快照恢复保留双方来源、属性、技能和剩余期限', async () => {
  const { battle, catalog, a, b } = setup()
  const running = battle.startBattle().catch(error => {
    if (error.message !== 'Battle cancelled') throw error
  })
  try {
    await battle.waitForInputReady()
    const before = JSON.parse(JSON.stringify(catalog.snapshot(battle)))
    for (const [player, index] of [
      [a, 0],
      [b, 1],
    ] as const) {
      const action = battle
        .getAvailableSelection(player.id)
        .find(s => s.type === 'use-skill' && s.skill === player.activePet.skills[index].id)
      expect(battle.setSelection(action!)).toBe(true)
    }
    await battle.waitForInputReady()
    const initialMarks = a.activePet.marks.map(m => m.id)
    const saved = JSON.parse(JSON.stringify(catalog.snapshot(battle)))
    turn(battle, 'spark')
    turn(battle, 'spark')
    expect(a.activePet.isAlive).toBe(false)
    const hp = b.activePet.currentHp
    await battle.cleanup()
    await running
    // Previously saved battles may still carry the retired flag.
    before.nodes[before.root.ref].fields.fusion = false
    const replay = catalog.restore(before)
    try {
      turn(replay, 'merge', 'spark')
      const joined = replay.playerA.activePet
      expect(joined.id).toBe(a.activePet.id)
      expect(joined.skills.map(s => s.id)).toEqual(a.activePet.skills.map(s => s.id))
      expect(joined.marks.map(m => m.id)).toEqual(initialMarks)
    } finally {
      await replay.cleanup()
    }
    const corrupt = structuredClone(saved)
    const node = corrupt.nodes.find(
      (node: { kind: string; fields: Record<string, unknown> }) =>
        node.kind === 'Pet' && node.fields.id === a.activePet.id,
    )
    const members = corrupt.nodes[corrupt.nodes[node.fields.fusion.ref].fields.members.ref]
    members.fields[1] = members.fields[0]
    expect(() => catalog.restore(corrupt)).toThrow(/fusion members/)
    const restored = catalog.restore(saved)
    battles.push(restored)
    const joined = restored.playerA.activePet
    expect(joined.fusion?.members).toHaveLength(2)
    expect(joined.elements).toEqual(['Fire', 'Electric'])
    expect(restored.getSkillByID(joined.skills[0].id)).toBe(joined.skills[0])
    turn(restored, 'spark')
    turn(restored, 'spark')
    expect(joined.isAlive).toBe(false)
    expect(restored.playerB.activePet.currentHp).toBe(hp)
  } finally {
    await battle.cleanup()
    await running
  }
})

it.each(['prevent', 'after'])('解体与击败分别结算 %s', policy => {
  const { battle, a } = setup(undefined, ['alpha', 'beta'], { skills: ['spark'], marks: [policy], currentHp: 1 })
  start(battle)
  const members = [...a.team]
  const defeated: string[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.PetDefeated) defeated.push(message.data.pet)
  })
  turn(battle, 'merge')
  const joined = a.activePet
  expect(joined.currentHp).toBe(1)
  const [cast] = turn(battle, undefined, 'quake')
  expect(defeated).toEqual(policy === 'after' ? [joined.id] : [])
  expect(!!cast.defeated).toBe(policy === 'after')
  expect(a.team).toEqual(members)
  expect(a.team.map(p => p.currentHp)).toEqual(policy === 'after' ? [0, 2] : [1, 1])
  expect(a.activePet).toBe(members[policy === 'after' ? 1 : 0])
  expect(members.every(p => !p.frozenBy)).toBe(true)
})

it('合体回调选择形态并冻结两只素材，限时解体按各自策略恢复', async () => {
  const { battle, a, b, catalog } = setup(undefined, undefined, (first, second) => ({
    species: 'joined',
    skills: [first.skills[1], second.skills[2]],
    baseStats: { atk: first.baseStats.atk + second.baseStats.atk },
    element: 'Water',
    elements: [second.element, first.element],
    maxHp: first.maxHp + second.maxHp,
    currentHp: first.currentHp + second.currentHp,
    ability: second.ability,
    emblem: first.ability,
    marks: ['split'],
  }))
  const [first, second, third] = a.team
  const source = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, first.skills[0])
  addMark(new AddMarkContext(source, first, battle.lookupMark!('saved')))
  addMark(new AddMarkContext(source, first, battle.lookupMark!('other')))
  addMark(new AddMarkContext(source, first, CreateStatStageMark(StatTypeWithoutHp.atk, 2)))
  addMark(new AddMarkContext(source, second, CreateStatStageMark(StatTypeWithoutHp.def, 1)))
  const saved = first.marks.find(m => m.baseId === 'saved')!
  const originalSkills = first.skills
  const boosted = second.stat.def
  const totalHp = first.stat.maxHp + second.stat.maxHp
  first.currentHp = 80
  second.currentHp = 50
  const running = battle.startBattle().catch(error => {
    if (error.message !== 'Battle cancelled') throw error
  })
  try {
    await battle.waitForInputReady()
    const move = battle.getAvailableSelection(a.id).find(s => s.type === 'use-skill' && s.skill === first.skills[0].id)!
    expect(battle.setSelection(move)).toBe(true)
    expect(
      battle.setSelection(
        battle.getAvailableSelection(b.id).find(s => s.type === 'use-skill' && s.skill === b.activePet.skills[3].id)!,
      ),
    ).toBe(true)
    await battle.waitForInputReady()
    const joined = a.activePet
    expect(joined.baseStats.atk).toBe(200)
    expect(joined.species.baseStats.atk).toBe(100)
    expect(joined.elements).toEqual(['Water', 'Fire'])
    expect(joined.stat.maxHp).toBe(totalHp)
    expect(joined.currentHp).toBe(130)
    expect(joined.ability).toBeUndefined()
    expect(joined.emblem).toBe(first.ability)
    expect(joined.skills.map(s => s.baseId)).toEqual(['spark', 'quake'])
    expect(first.frozenBy).toBe(joined.id)
    expect(second.frozenBy).toBe(joined.id)
    expect(battle.getAllMarks()).not.toContain(saved)
    const snapshot = JSON.parse(JSON.stringify(catalog.snapshot(battle)))
    function verify(match: Battle) {
      const side = match.playerA
      expect(side.activePet.baseStats.atk).toBe(200)
      expect(side.activePet.elements).toEqual(['Water', 'Fire'])
      side.activePet.currentHp = 15
      turn(match)
      expect(match.petMap.get(first.id)!.marks.find(m => m.id === saved.id)?.duration).toBe(1)
      turn(match)
      expect(side.team.map(p => p.id)).toEqual([first.id, second.id, third.id])
      expect(side.activePet.id).toBe(second.id)
      expect(side.team.slice(0, 2).map(p => p.currentHp)).toEqual([15, 49])
      expect(side.team[0].marks.map(m => m.baseId)).toEqual(['innate', 'saved'])
      expect(side.team[0].stat.atk).toBe(side.team[2].stat.atk)
      expect(side.team[1].stat.def).toBe(boosted)
      expect(side.team[1].marks).toHaveLength(1)
    }
    verify(battle)
    expect(first.skills).toBe(originalSkills)
    expect(first.marks[1]).toBe(saved)
    expect(saved.isSuppressed).toBe(false)
    expect(first.frozenBy).toBeUndefined()
    await battle.cleanup()
    await running
    const copy = catalog.restore(snapshot)
    battles.push(copy)
    verify(copy)
  } finally {
    await battle.cleanup()
    await running
  }
})

it('换下时解体不占用新出战位置，未指定策略时恢复冻结状态', () => {
  const { battle, a } = setup(undefined, undefined, { skills: ['spark'], marks: ['leave'] })
  start(battle)
  const [first, second, reserve] = a.team
  first.currentHp = 32
  second.currentHp = 19
  turn(battle, 'merge')
  const joined = a.activePet
  const switches: string[] = []
  battle.registerListener(m => {
    if (m.type === BattleMessageType.PetSwitch) switches.push(m.data.toPet)
  })
  const change = new SwitchPetContext(new TurnContext(battle), a, reserve, joined)
  expect(battle.phaseManager.run(new SwitchPetPhase(change)).success).toBe(true)
  expect(a.activePet).toBe(reserve)
  expect(switches).toEqual([reserve.id])
  expect(a.team.map(p => p.id)).toEqual([first.id, second.id, reserve.id])
  expect(a.team.slice(0, 2).map(p => p.currentHp)).toEqual([32, 19])
  expect(first.marks[0].baseId).toBe('innate')
  expect(a.getAvailableSwitch().map(s => s.pet)).toEqual([first.id, second.id])
})

it('双打两组合体分别解体，恢复原顺序且不影响另一格', () => {
  const catalog = makeCatalog(
    data(),
    'double-pairs',
    { skills: ['spark'], marks: ['prevent'] },
    targets.ownerPet
      .flatMap(actor => {
        const partners = actor.owner?.team.filter(p => p.base.id === 'beta') ?? []
        return actor.owner?.team[0] === actor ? partners.slice(-1) : partners
      })
      .first(),
  )
  const [a, b] = catalog.parsePlayers([
    { name: 'A', team: ['alpha', 'alpha', 'beta', 'beta'].map(pet) },
    { name: 'B', team: ['alpha', 'beta'].map(pet) },
  ])
  const battle = catalog.createBattle(a, b, { format: 'doubles', timerConfig: { enabled: false } })
  battles.push(battle)
  start(battle)
  const original = [...a.team]
  a.doubles!.firstSelection = a.getAvailableSkills().find(s => s.skill === original[0].skills[0].id)!
  a.selection = a.getAvailableSkills().find(s => s.skill === original[1].skills[0].id)!
  b.doubles!.firstSelection = { type: 'do-nothing', player: b.id, actor: b.team[0].id }
  b.selection = { type: 'do-nothing', player: b.id, actor: b.team[1].id }
  executeTurnOperation(new TurnContext(battle), battle)
  const [left, right] = a.doubles!.slots.map(p => p!)
  const ids = original.map(p => p.id)
  expect(left.fusion?.members).toEqual([ids[0], ids[3]])
  expect(right.fusion?.members).toEqual([ids[1], ids[2]])
  const source = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, b.activePet.skills[0])
  // A stale reference to a frozen member cannot execute it.
  const hp = original[0].currentHp
  setEffectHp(source, original[0], 0)
  expect(original[0].currentHp).toBe(hp)
  setEffectHp(source, left, 0)
  expect(a.doubles!.slots[0]).toBe(original[0])
  expect(a.doubles!.slots[1]).toBe(right)
  setEffectHp(source, right, 0)
  expect(a.team.map(p => p.id)).toEqual(ids)
  expect(a.team.map(p => p.currentHp)).toEqual([1, 1, 1, 1])
  expect(a.doubles!.slots.map(p => p?.id)).toEqual(ids.slice(0, 2))
})

function fieldGame(options: Options = { skills: ['spark', 'wait'] }, team = ['alpha', 'beta'], input = data()) {
  const partner = targets.ownerPet
    .flatMap(actor => actor.owner?.activePets.filter(p => p.id !== actor.id && p.base.id !== actor.base.id) ?? [])
    .first()
  const catalog = makeCatalog(input, 'field', options, partner)
  const members = team.map(pet)
  const [a, b] = catalog.parsePlayers([
    { name: 'A', team: members },
    { name: 'B', team: [pet('alpha'), pet('alpha')] },
  ])
  const battle = catalog.createBattle(a, b, {
    format: 'doubles',
    timerConfig: { enabled: false },
    rngSeed: 201,
  })
  battles.push(battle)
  return { a, b, battle, catalog }
}
async function openField(battle: Battle) {
  const task = battle.status === BattleStatus.Unstarted ? battle.startBattle() : battle.resumeBattle()
  runs.push(
    task.catch(err => {
      if (err.message !== 'Battle cancelled') throw err
    }),
  )
  await battle.waitForInputReady()
}
function play(side: Battle['playerA'], name = 'wait') {
  const battle = side.battle!
  const skill = side.selectionPet.skills.find(s => s.baseId === name)!
  const action = battle.getAvailableSelection(side.id).find(c => c.type === 'use-skill' && c.skill === skill.id)
  if (!action) throw new Error('Cannot select ' + name)
  expect(battle.setSelection(action)).toBe(true)
}
async function reply(battle: Battle, move = 'wait') {
  play(battle.playerB, move)
  play(battle.playerB, move)
  await battle.waitForInputReady()
}

it('场上合体只占一格，无后备时单独行动，选招和合体后的快照均能恢复', async () => {
  const { battle, catalog, a } = fieldGame((first, second) => ({
    species: 'joined',
    skills: ['wait'],
    rage: first.rage + second.rage,
    marks: ['split'],
  }))
  await openField(battle)
  const original = a.team.map(p => p.id)
  play(a, 'merge')
  expect(a.selectionPet).toBe(a.team[1])
  const partial = JSON.parse(JSON.stringify(catalog.snapshot(battle)))
  const partnerSkill = a.team[1].skills[1]
  play(a, 'spark')
  await reply(battle)
  expect(partnerSkill.appeared).toBe(false)
  const joined = a.activePet
  expect(a.team).toHaveLength(1)
  expect(a.doubles!.slots.map(p => p?.id)).toEqual([joined.id, undefined])
  expect(a.activePets).toEqual([joined])
  expect(a.fieldPets).toEqual([joined])
  expect(a.replacementPets).toEqual([])
  expect(joined.currentRage).toBe(20 + 15 + 20 + 15)
  expect(battle.getState().players[0].activePets).toHaveLength(1)
  const expected = battle.getState()
  const log = battle.getActionLog()
  const saved = JSON.parse(JSON.stringify(catalog.snapshot(battle)))
  await battle.cleanup()
  const replay = catalog.restore(partial)
  battles.push(replay)
  await openField(replay)
  play(replay.playerA, 'spark')
  await reply(replay)
  expect(replay.getState()).toEqual(expected)
  expect(replay.getActionLog()).toEqual(log)
  await replay.cleanup()
  const restored = catalog.restore(saved)
  battles.push(restored)
  await openField(restored)
  const side = restored.playerA
  expect(side.activePets).toHaveLength(1)
  play(side)
  expect(restored.getAvailableSelection(a.id)).toEqual([])
  await reply(restored)
  expect(side.activePet.currentRage).toBe(85)
  play(side)
  await reply(restored)
  expect(side.doubles!.slots.map(p => p?.id)).toEqual(original)
  expect(side.activePet.id).toBe(original[1])
  expect(side.doubles!.slots.map(p => p?.currentRage)).toEqual([35 + 15, 20 + 15])
  expect(side.decisionPets).toHaveLength(2)
})
it('后手立即打中新实体，致命伤解体恢复双打', async () => {
  const { battle, a } = fieldGame({ skills: ['wait'], marks: ['prevent'] })
  await openField(battle)
  const ids = a.team.map(p => p.id)
  const attacker = battle.playerB.activePet
  const move = attacker.skills[1]
  const targeted = a.team.slice(0, 2).map(p => {
    const event = new UseSkillContext(new TurnContext(battle), battle.playerB, attacker, move.target, move)
    event.setActualTarget(p)
    expect(event.actualTarget).toBe(p)
    return event
  })
  play(a, 'merge')
  play(a)
  await reply(battle, 'spark')
  for (const event of targeted) {
    event.updateActualTarget()
    expect(event.actualTarget).toBe(a.activePet)
    expect(event.hitTarget).toBe(a.activePet)
  }
  const joined = a.activePet
  expect(joined.currentHp).toBeLessThan(joined.stat.maxHp)
  expect(a.getAvailableSwitch()).toEqual([])
  expect(a.replacementPets).toEqual([])
  joined.currentHp = 1
  play(a)
  play(battle.playerB, 'spark')
  play(battle.playerB)
  await battle.waitForInputReady()
  expect(a.team.map(p => p.id)).toEqual(ids)
  expect(a.activePets.map(p => p.currentHp)).toEqual([1, 1])
})
it('空位正常补入后备，恢复补位快照后解体不挤走队友', async () => {
  const { a, battle, catalog } = fieldGame({ skills: ['wait'], marks: ['split', 'leave'] }, ['alpha', 'beta', 'beta'])
  await openField(battle)
  const [actor, partner, bench] = a.team
  play(a, 'merge')
  play(a)
  await reply(battle)
  expect(battle.currentPhase).toBe(BattlePhase.SwitchPhase)
  expect(a.activePet.fusion?.members).toEqual([actor.id, partner.id])
  const saved = JSON.parse(JSON.stringify(catalog.snapshot(battle)))
  await battle.cleanup()
  const restored = catalog.restore(saved)
  battles.push(restored)
  await openField(restored)
  const side = restored.playerA
  const joined = side.activePet
  const rage = joined.currentRage
  const choices = restored.getAvailableSelection(side.id)
  expect(choices).toMatchObject([{ type: 'switch-pet', pet: bench.id }, { type: 'surrender' }])
  const entries: unknown[] = []
  restored.registerListener(message => {
    if (message.type === BattleMessageType.PetSwitch) entries.push(message.data)
  })
  expect(restored.setSelection(choices[0])).toBe(true)
  await restored.waitForInputReady()
  expect(entries).toMatchObject([{ filling: true, toPet: bench.id, fromPet: joined.id }])
  expect(side.activePets.map(p => p.id)).toEqual([joined.id, bench.id])
  expect(joined.currentRage).toBe(rage + 15)
  for (let round = 0; round < 2; round++) {
    play(side)
    play(side)
    await reply(restored)
  }
  expect(side.doubles!.slots.map(p => p?.id)).toEqual([partner.id, bench.id])
  expect(side.getAvailableSwitch().map(s => s.pet)).toEqual([actor.id])
})
it('补位后可正常换下，换下效果解体时两只素材都回到后备', async () => {
  const { a, battle } = fieldGame({ skills: ['wait'], marks: ['leave'] }, ['alpha', 'beta', 'alpha', 'beta'])
  const [first, second, fill, substitute] = a.team
  await openField(battle)
  play(a, 'merge')
  play(a)
  await reply(battle)
  const choose = (id: string) => {
    const change = battle.getAvailableSelection(a.id).find(s => s.type === 'switch-pet' && s.pet === id)
    expect(battle.setSelection(change!)).toBe(true)
  }
  choose(fill.id)
  await battle.waitForInputReady()
  expect(a.activePet.fusion?.members).toEqual([first.id, second.id])
  choose(substitute.id)
  play(a)
  await reply(battle)
  expect(a.doubles!.slots.map(p => p?.id)).toEqual([substitute.id, fill.id])
  expect(a.getAvailableSwitch().map(s => s.pet)).toEqual([first.id, second.id])
})

it('同一回合合体又解体，不重新执行搭档原来的指令', async () => {
  const input = data()
  Object.assign(input.skills[2], { priority: -1 })
  const { a, battle } = fieldGame({ skills: ['wait'], currentHp: 1, marks: ['prevent'] }, ['alpha', 'beta'], input)
  const [first, second] = a.team
  await openField(battle)
  play(a, 'merge')
  play(a, 'quake')
  play(battle.playerB, 'spark')
  play(battle.playerB)
  await battle.waitForInputReady()
  expect(a.activePets.map(p => p.id)).toEqual([first.id, second.id])
  expect(second.skills[2].appeared).toBe(false)
})

it('合体倒下不解体时两格都能依次补位', async () => {
  const { a, battle } = fieldGame({ skills: ['wait'], currentHp: 1 }, ['alpha', 'beta', 'alpha', 'beta'])
  await openField(battle)
  const ids = a.team.slice(2).map(p => p.id)
  play(a, 'merge')
  play(a)
  await reply(battle, 'spark')
  for (const id of ids) {
    expect(battle.currentPhase).toBe(BattlePhase.SwitchPhase)
    const action = battle.getAvailableSelection(a.id).find(s => s.type === 'switch-pet' && s.pet === id)!
    expect(battle.setSelection(action)).toBe(true)
    await battle.waitForInputReady()
  }
  expect(a.activePets.map(p => p.id).sort()).toEqual(ids.sort())
  expect(battle.currentPhase).toBe(BattlePhase.SelectionPhase)
})
it('副手发起时保留搭档先前的行动，合体使用副手位置', async () => {
  const input = data()
  Object.assign(input.skills[0], { priority: -1 })
  const { a, battle } = fieldGame(undefined, ['alpha', 'beta'], input)
  await openField(battle)
  const [first, second] = a.team
  play(a, 'spark')
  play(a, 'merge')
  await reply(battle)
  expect(first.skills[1].appeared).toBe(true)
  expect(a.activePet.fusion?.members).toEqual([second.id, first.id])
  expect(a.doubles!.slots).toEqual([null, a.activePet])
})

it.each(['ko', 'switch'])('出手前搭档失效，不改用同种后备，不扣怒、不攻击 %s', reason => {
  const { a, b, battle } = fieldGame(undefined, ['alpha', 'beta', 'beta'])
  start(battle)
  const [actor, partner] = a.team
  const hp = b.activePet.currentHp
  a.selection = a.getAvailableSkills()[0]
  b.doubles!.firstSelection = { type: 'do-nothing', player: b.id, actor: b.team[0].id }
  b.selection = { type: 'do-nothing', player: b.id, actor: b.team[1].id }
  if (reason === 'ko') {
    partner.currentHp = 0
    partner.isAlive = false
  } else if (reason === 'switch') {
    const change = new SwitchPetContext(new TurnContext(battle), a, a.team[2], partner)
    expect(battle.phaseManager.run(new SwitchPetPhase(change)).success).toBe(true)
    a.doubles!.firstSelection = a.selection
    a.selection = { type: 'do-nothing', player: a.id, actor: a.team[2].id }
  }
  executeTurnOperation(new TurnContext(battle), battle)
  expect(a.activePet).toBe(actor)
  expect(actor.currentRage).toBe(20)
  expect(b.activePet.currentHp).toBe(hp)
})
it('双打特性可以直接找场上搭档，解体回调可按各自怒气上限重新分配', async () => {
  const input = data()
  Object.assign(input.marks[0], { effect: ['join_at_end'] })
  const { battle, a } = fieldGame(
    { skills: ['wait'], marks: ['split_rage'], rage: 40, ability: null },
    ['alpha', 'beta'],
    input,
  )
  await openField(battle)
  play(a)
  play(a)
  await reply(battle)
  expect(a.activePet.fusion?.members).toHaveLength(2)
  expect(a.currentRage).toBe(55)
  play(a)
  await reply(battle)
  expect(a.doubles!.slots.map(p => p?.currentRage)).toEqual([69, 37])
})
