import {
  defaultPolicy,
  AddMarkContext,
  EffectContext,
  addMark,
  DamageContext,
  DamageType,
  dealDamage,
  collectEffectMarkRelations,
  effectAuthoring,
  resolveExperienceGain,
  AttackTargetOpinion,
  SkillPhase,
  TurnContext,
  UseSkillContext,
  EffectTrigger,
  IgnoreStageStrategy,
  StatTypeWithoutHp,
  AttributeSystem,
  BattleMessageType,
  BattleStatus,
  PhaseState,
  setGlobalLogger,
  type Battle,
  type BattleMessage,
  type baseMarkId,
  type baseSkillId,
} from '@arcadia-eternity/battle/engine'
import { createHostBattle, LocalBattleSystem } from '@arcadia-eternity/battle/host'
import { createOfficialContent, type OfficialPrototypeData } from '@arcadia-eternity/data-pack-base/effects'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { EnvironmentRulesSchema, resolveEnvironmentBattleOptions } from '@arcadia-eternity/const'
import classic from '../../../../packs/environment-training-120/package.json'
import randomBattle from '../../../../packs/environment-random-battle/package.json'
import standard from '../../../../packs/environment-default/package.json'
import input from '../fixtures/official-switch.input.json'
import { loadBasePrototypeData } from './base-metadata'
import { addStatStage } from '../../src/engine/phase/AddMarkPhase'
import { MarkUpdatePhase } from '../../src/engine/phase/MarkUpdatePhase'

const data: OfficialPrototypeData = loadBasePrototypeData()
const revision = 'official-native/test-build-1'
const content = () => createOfficialContent(data, revision)
const battles: Battle[] = []
const systems: LocalBattleSystem[] = []
let baseline = 0
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
beforeEach(() => {
  baseline = AttributeSystem.getGlobalMemoryStats().totalInstances
})
afterEach(async () => {
  for (const system of systems.splice(0)) await system.cleanup()
  for (const battle of battles.splice(0)) await battle.cleanup()
  expect(AttributeSystem.getGlobalMemoryStats().totalInstances).toBe(baseline)
  if (vi.isFakeTimers()) {
    expect(vi.getTimerCount()).toBe(0)
    vi.useRealTimers()
  }
})

it('finishes a native battle after 旋翼 reduces 迪兰 to zero defense', async () => {
  const directory = content()
  const stats = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
  const pet = (species: string, level: number, skills: string[]) => ({
    species,
    name: species,
    level,
    skills,
    nature: 'Hardy',
    ivs: stats,
    evs: stats,
  })
  const battle = createHostBattle(directory, {
    players: [
      { name: 'A', team: [pet('pet_temiti', 60, ['skill_xuanyi', 'skill_wuyixuan'])] },
      { name: 'B', team: [pet('pet_dilan', 10, ['skill_paida'])] },
    ],
    options: { rngSeed: 1, timerConfig: { enabled: false } },
  })
  const host = new LocalBattleSystem(battle, directory)
  systems.push(host)
  const winners: unknown[] = []
  host.BattleEvent(message => {
    if (message.type === BattleMessageType.BattleEnd) winners.push(message.data.winner)
  })
  const { playerA: a, playerB: b } = battle
  await host.ready()
  expect(b.activePet.actualStat.def).toBe(27)
  for (const slot of [0, 1]) {
    for (const player of [a, b]) {
      const skill = player.activePet.skills[player === a ? slot : 0]
      const choice = (await host.getAvailableSelection(player.id)).find(
        s => s.type === 'use-skill' && s.skill === skill.id,
      )
      expect(choice).toBeDefined()
      await host.submitAction(choice!)
    }
    if (slot === 0) {
      await host.waitForPendingDecision()
      expect(b.activePet.actualStat.def).toBe(0)
    }
  }
  await host.waitForCompletion()
  expect((await host.getState()).status).toBe(BattleStatus.Ended)
  expect(winners).toEqual([a.id])
  expect(battle.phaseManager.getPhasesByState(PhaseState.Failed)).toEqual([])
})

it('uses fusion gender for both rabbits even with legacy team selections', () => {
  const directory = content()
  const teams = structuredClone(input.teams)
  Object.assign(teams[0].team[0], { species: 'pet_fuxiaotu', gender: 'Female' })
  Object.assign(teams[1].team[0], { species: 'pet_bomutu', gender: 'Male' })
  const [a, b] = directory.parsePlayers(teams)
  battles.push(directory.createBattle(a, b, { timerConfig: { enabled: false } }))
  expect(a.activePet.gender).toBe('Fusion')
  expect(b.activePet.gender).toBe('Fusion')
})

it('loads every native definition and wires canonical metadata without mutating the input', () => {
  const raw = JSON.stringify(data)
  const directory = content()
  for (const prototype of [...directory.marks, ...directory.skills])
    for (const effect of prototype.effects) expect(directory.getEffect(effect.id)).toBe(effect)
  expect(directory.getSkill('skill_shuipao' as baseSkillId)).toBe(
    directory.skills.find(skill => skill.id === 'skill_shuipao'),
  )
  expect(Object.isFrozen(directory.marks)).toBe(true)
  expect(Object.isFrozen(directory.marks[0].effects)).toBe(true)
  expect(Object.isFrozen(directory.marks[0].config)).toBe(true)
  expect(JSON.stringify(data)).toBe(raw)
})

it('links all declared skill stack gains and costs to known base marks', () => {
  const directory = content()
  const ids = new Set<string>(directory.marks.map(mark => mark.id))
  for (const skill of directory.skills) {
    for (const parameter of effectAuthoring.skillParameters(skill)) {
      if (parameter.tags.some(tag => tag === 'skill_effect_stack' || tag === 'skill_effect_consume_stack'))
        expect(parameter.markId, parameter.address).toBeDefined()
      if (parameter.markId !== undefined) expect(ids.has(parameter.markId), parameter.address).toBe(true)
    }
  }
})

it('keeps direct operations discoverable across the entire base pack', () => {
  const directory = content()
  const { operationsOf, skillMarkRelations } = effectAuthoring
  const effects = new Set([...directory.skills, ...directory.marks].flatMap(source => source.effects))
  const stages = [...effects].flatMap(effect => operationsOf(effect, 'changeStatStage'))
  expect(stages.filter(row => !row.stat || !row.direction)).toEqual([])
  const withoutActions = [...effects].filter(effect => !operationsOf(effect).length)
  expect(
    withoutActions
      .filter(effect => !effect.consumesStacks)
      .map(effect => effect.id)
      .sort(),
  ).toEqual([
    'effect_ability_count_own_accuracy_misses_up_to_three',
    'effect_ability_gain_5_damage_per_active_turn_up_to_25',
    'effect_ability_record_owner_damage_last_turn',
    'effect_ability_request_three_state_cycle_reset_on_climax_hit',
    'effect_ability_reset_first_skill_sure_hit_on_switch_in',
    'effect_emblem_count_first_4_attack_damage_hits_dealt',
    'effect_emblem_evaluate_speed_bonus_35_when_slower_before_sort',
    'effect_mark_capture_repeat_enabler',
    'effect_mark_reset_round_damage_cap_100',
    'effect_mark_track_incoming_attack_damage_for_round_cap',
    'effect_skill_record_consecutive_attempts',
    'effect_skill_record_first_use_until_preparation',
    'effect_skill_record_previous_missed_skill',
  ])
  expect(
    withoutActions
      .filter(effect => effect.consumesStacks)
      .map(effect => effect.id)
      .sort(),
  ).toEqual(['effect_mark_anyingzhiguang_consume_stack_on_skill_use', 'effect_mark_consume_stack_on_skill_use'])
  const direct = {
    add: ['addMark'],
    remove: ['removeMark'],
    consume: ['consumeStacks', 'payDamageStacks'],
    transfer: ['transferMarks'],
  } as const
  const missing = []
  for (const skill of directory.skills) {
    const operations = operationsOf(skill)
    for (const relation of skillMarkRelations(skill)) {
      if (relation.operation === 'check' || relation.operation === 'modify') continue
      const names: readonly string[] = direct[relation.operation]
      if (
        !operations.some(
          row =>
            row.effectId === relation.effectId &&
            names.includes(row.operation) &&
            (!relation.target || row.target === relation.target),
        )
      )
        missing.push({ skill: skill.id, relation })
    }
  }
  expect(missing).toEqual([])
})

it('binds each official stage delta to one stat and tracks parameters inside formulas', () => {
  const directory = content()
  const { parametersOf, operationsOf } = effectAuthoring
  for (const source of [...directory.skills, ...directory.marks]) {
    const changes = parametersOf(source, { role: 'stageDelta' })
    if (!changes.length) continue
    const stats = new Set(operationsOf(source, 'changeStatStage').map(row => row.stat))
    const bound = [...stats].flatMap(stat =>
      parametersOf(source, { role: 'stageDelta', ofOperation: { operation: 'changeStatStage', stat } }),
    )
    expect(bound.map(entry => entry.address).sort(), source.id).toEqual(changes.map(entry => entry.address).sort())
  }
  const straw = directory.getSkill('skill_jiumingdaocao' as baseSkillId)
  expect(parametersOf(straw, { ofOperation: 'lifesteal', role: 'lifestealPercent' })).toMatchObject([
    { name: 'drainPerStraw', defaultValue: 10 },
  ])
  const sound = directory.getSkill('skill_tongganyindiao' as baseSkillId)
  expect(parametersOf(sound, { ofOperation: 'addRage', role: 'rageGain' })).toMatchObject([
    { name: 'rageBonus', defaultValue: 0 },
  ])
})

it('indexes custom branches alongside sibling operations and retains their targets', () => {
  const directory = content()
  const { operationsOf, hasOperation } = effectAuthoring
  const skill = (id: string) => directory.getSkill(id as baseSkillId)
  expect(operationsOf(skill('skill_shibajitaifeng')).map(row => row.operation)).toEqual(
    expect.arrayContaining(['dealDamage', 'removeMark', 'addMark']),
  )
  expect(hasOperation({ operation: 'changeStatStage', target: 'self' })(skill('skill_wanshengjinghunye'))).toBe(true)
  expect(hasOperation({ operation: 'addMark', target: 'field' })(skill('skill_wanshengjinghunye'))).toBe(true)
  expect(
    hasOperation({ operation: 'disableSelections', target: 'selfPlayer' })(
      directory.getMark('mark_chenmo' as baseMarkId),
    ),
  ).toBe(true)
})

it('applies the experience bonus only to its owner and restores it with the battle', async () => {
  const directory = content()
  const teams = structuredClone(input.teams)
  Object.assign(teams[0].team[1], { species: 'pet_yite', ability: 'mark_ability_sucheng' })
  const [first, second] = directory.parsePlayers(teams)
  const battle = directory.createBattle(first, second, { timerConfig: { enabled: false } })
  battles.push(battle)
  const system = new LocalBattleSystem(battle, directory)
  systems.push(system)
  await system.ready()
  expect(resolveExperienceGain(battle, first.team[1], 101)).toBe(151)
  expect(resolveExperienceGain(battle, first.activePet, 101)).toBe(101)
  expect(resolveExperienceGain(battle, second.activePet, 101)).toBe(101)
  expect(() => resolveExperienceGain(battle, first.team[1], -1)).toThrow()
  const saved = directory.snapshot(battle)
  await system.cleanup()
  const restored = directory.restore(saved)
  battles.push(restored)
  const pet = restored.playerA.team[1]
  expect(resolveExperienceGain(restored, pet, 100)).toBe(150)
  expect(() => resolveExperienceGain(restored, first.team[1], 100)).toThrow()
  pet.marks.find(mark => mark.baseId === 'mark_ability_sucheng')!.isSuppressed = true
  expect(resolveExperienceGain(restored, pet, 100)).toBe(100)
})

it('discovers healing from damage, periodic actions and custom calculations', () => {
  const directory = content()
  const skill = directory.getSkill('skill_leilongzhixi' as baseSkillId)
  const { operationsOf, hasOperation, parametersOf } = effectAuthoring
  expect(parametersOf(skill, { role: 'heal' })).toEqual([])
  expect(parametersOf(skill, { role: 'lifestealPercent' })).toMatchObject([{ defaultValue: 25 }])
  expect(hasOperation({ operation: 'lifesteal', target: 'self' })(skill)).toBe(true)
  expect(operationsOf(skill, 'heal')).toEqual([
    { effectId: 'effect_skill_heal_25_percent_damage_dealt', operation: 'heal', target: 'self' },
  ])
  expect(hasOperation({ operation: 'heal', target: 'opponent' })(skill)).toBe(false)
  const healsSelf = hasOperation({ operation: 'heal', target: 'self' })
  for (const id of ['skill_duyanlianxi', 'skill_fengwenfushi', 'skill_guiyinanguadeng', 'skill_senzhiyuan'])
    expect(healsSelf(directory.getSkill(id as baseSkillId)), id).toBe(true)
  const mark = directory.getMark('mark_mohuaxingtai' as baseMarkId)
  expect(operationsOf(mark, 'heal').map(row => row.target)).toEqual(['self', 'opponent'])
})

it('infers mark relations once per effect, mark and operation across repeated skills', () => {
  const directory = content()
  const exchange = directory.getSkill('skill_zhengqihuishou' as baseSkillId)
  const effectId = exchange.effects[0].id
  expect(collectEffectMarkRelations([exchange, exchange])[effectId]).toEqual([
    { markId: 'mark_shuizhengqi', relationType: 'consumes', target: 'hitTarget' },
    { markId: 'mark_zhengliushui', relationType: 'adds', target: 'self', stackAmounts: [1] },
  ])
})

it('keeps payments, projected values, random branches and field operations tied to their direct targets', () => {
  const directory = content()
  const skill = (id: string) => directory.getSkill(id as baseSkillId)
  const { skillMarkRelations, hasMarkRelation, skillParameters } = effectAuthoring
  const burn = { operation: 'consume', target: 'opponent', markId: 'mark_shaoshang' } as const
  expect(hasMarkRelation(burn)(skill('skill_huohuayinbao'))).toBe(true)
  expect(hasMarkRelation(burn)(skill('skill_xuanmuhuoguang'))).toBe(false)
  expect(skillParameters(skill('skill_huohuayinbao'), { ...burn, role: 'cost' })).toEqual([])
  expect(skillParameters(skill('skill_judafengci'), { ...burn, markId: 'mark_fengwen', role: 'cost' })).toHaveLength(1)
  expect(skillMarkRelations(skill('skill_kongqipao'), { operation: 'consume' })).toMatchObject([
    { target: 'self', markId: 'mark_kongqichuliang' },
  ])
  expect(skillMarkRelations(skill('skill_feiliuzhixia'), { operation: 'check' })).toMatchObject([
    { target: 'self', markId: 'mark_shunliu' },
  ])
  expect(skillMarkRelations(skill('skill_qimiaotouzi'), { operation: 'add' }).map(row => row.markId)).toEqual([
    'mark_yidui',
    'mark_shunzi',
  ])
  expect(skillMarkRelations(skill('skill_taifengyubao'), { operation: 'add', target: 'self' })).toHaveLength(7)
  expect(skillMarkRelations(skill('skill_bingci'), { operation: 'check' }).map(row => row.markId)).toEqual([
    'mark_erjibingyao',
    'mark_sanjibingyao',
  ])
  expect(skillMarkRelations(skill('skill_yinjiu'), { operation: 'remove' }).map(row => row.markId)).toEqual([
    'mark_weizui',
  ])
  expect(
    skillMarkRelations(skill('skill_quezhiaige'), { operation: 'remove', markId: 'mark_kaiping' }).map(
      row => row.target,
    ),
  ).toEqual(['self', 'opponent'])
  const clear = skill('skill_kongbaishijie')
  expect(hasMarkRelation({ operation: 'remove', target: 'skillTarget', markId: 'mark_ranliao' })(clear)).toBe(true)
  expect(hasMarkRelation({ operation: 'remove', target: 'field', markId: 'mark_global_qingtian' })(clear)).toBe(true)
  expect(hasMarkRelation({ operation: 'remove', target: 'field', markId: 'mark_ranliao' })(clear)).toBe(false)
  expect(hasMarkRelation({ markId: 'mark_nuoji_dongfeng' })(skill('skill_wanshijubei'))).toBe(false)
})

it('expands inferred and declared categories against only the skill’s own catalog', () => {
  const original = content()
  const extra = [
    { id: 'community:shield', config: { isShield: true } },
    { id: 'community:poison', tags: ['exceptional'] },
    { id: 'community:field', scope: 'battle', tags: ['exceptional'] },
  ]
  const extended = createOfficialContent({ ...data, marks: [...data.marks, ...extra] }, 'extended')
  const { skillMarkRelations } = effectAuthoring
  for (const id of ['skill_qusedanji', 'skill_qipiankongjian']) {
    const filter = {
      operation: 'remove',
      target: 'skillTarget',
      mark: { isShield: true, idPrefix: 'community:' },
    } as const
    const skill = extended.getSkill(id as baseSkillId)
    expect(skillMarkRelations(skill, filter).map(row => row.markId)).toEqual(['community:shield'])
    expect(skillMarkRelations(original.getSkill(id as baseSkillId), filter)).toEqual([])
    expect(collectEffectMarkRelations([skill])[skill.effects[0].id]).toContainEqual({
      markId: 'community:shield',
      relationType: 'removes',
      target: 'skillTarget',
      isShield: true,
    })
  }
  const cleanse = extended.getSkill('skill_xiangjiaohuti' as baseSkillId)
  const rows = skillMarkRelations(cleanse, { operation: 'remove', target: 'self', mark: { idPrefix: 'community:' } })
  expect(rows.map(row => row.markId)).toEqual(['community:poison'])
})

it('validates a whole player creation batch before allocating instances', () => {
  const directory = content()
  for (const invalid of ['schema', 'reference'] as const) {
    const teams = structuredClone(input.teams)
    if (invalid === 'schema') teams[1].team[0].level = 101
    else teams[1].team[0].skills[0] = 'skill_unknown'
    const before = AttributeSystem.getGlobalMemoryStats().totalInstances
    expect(() => directory.parsePlayers(teams)).toThrow(invalid === 'schema' ? '100' : 'Unknown content skill')
    expect(AttributeSystem.getGlobalMemoryStats().totalInstances).toBe(before)
  }
  const [a, b] = directory.parsePlayers(input.teams)
  battles.push(directory.createBattle(a, b, { timerConfig: { enabled: false } }))
})

it('assigns a controller to an ordinary player and accounts for its actual decisions', async () => {
  vi.useFakeTimers()
  const directory = content(),
    teams = input.teams.map((team, index) => ({
      ...structuredClone(team),
      id: String(index).repeat(21),
      team: team.team.map(pet => ({ ...structuredClone(pet), maxHp: 10_000, skills: ['skill_paida'] })),
    })),
    [a, b] = directory.parsePlayers(teams, { aiPlayerIds: [teams[1].id] }),
    battle = directory.createBattle(a, b, {
      rngSeed: 'native-ai/201',
      timerConfig: { enabled: true, turnTimeLimit: 30, totalTimeLimit: 100 },
    }),
    system = new LocalBattleSystem(battle, directory)
  battles.push(battle)
  systems.push(system)
  expect(a.controller).toBeUndefined()
  expect(b.constructor).toBe(a.constructor)
  expect(b.controller).toBe(defaultPolicy)
  await system.ready()
  expect(b.selection?.type).toBe('use-skill')
  expect(battle.getActionLog()).toMatchObject([{ turn: 0, selection: b.selection }])
  expect(await system.getPlayerTimerState(b.id)).toMatchObject({ state: 'paused', remainingTurnTime: 30 })
  await vi.advanceTimersByTimeAsync(1000)
  expect(await system.getPlayerTimerState(b.id)).toMatchObject({ state: 'paused', remainingTotalTime: 100 })
  expect(await system.getPlayerTimerState(a.id)).toMatchObject({ state: 'running', remainingTotalTime: 99 })
  await system.submitAction((await system.getAvailableSelection(a.id)).find(action => action.type === 'use-skill')!)
  await battle.waitForInputReady()
  expect(battle.currentTurn).toBe(1)
  expect(battle.isSnapshotBoundary()).toBe(true)
  expect(battle.getActionLog().map(entry => entry.selection.player)).toEqual([b.id, a.id, b.id])
  const saved = await system.createRuntimeSnapshot(),
    savedState = await system.getState(undefined, true),
    action = (await system.getAvailableSelection(a.id)).find(action => action.type === 'use-skill')!
  await system.submitAction(action)
  await battle.waitForInputReady()
  const rngState = async (system: LocalBattleSystem) => {
    const frame = JSON.parse((await system.createRuntimeSnapshot()).payload).battle
    return frame.nodes[frame.nodes[frame.root.ref].fields.rngState.ref].fields
  }
  const expected = await system.getState(undefined, true),
    expectedLog = battle.getActionLog(),
    expectedRng = await rngState(system)
  expect(expectedRng).toMatchObject({ algorithm: 'sfc32-v1' })
  expect(expected.currentTurn).toBe(2)
  await system.cleanup()
  const fresh = content(),
    [c, d] = fresh.parsePlayers(teams),
    placeholder = fresh.createBattle(c, d)
  battles.push(placeholder)
  let restored: Battle | undefined
  const target = new LocalBattleSystem(placeholder, {
    snapshot: fresh.snapshot,
    restore: data => (restored = fresh.restore(data)),
  })
  systems.push(target)
  await target.restoreRuntimeSnapshot(saved)
  expect(restored!.playerB.controller).toBe(defaultPolicy)
  await target.ready()
  expect(await target.getState(undefined, true)).toEqual(savedState)
  expect(restored!.getActionLog()).toHaveLength(3)
  await target.submitAction(action)
  await restored!.waitForInputReady()
  expect(await target.getState(undefined, true)).toEqual(expected)
  expect(restored!.getActionLog()).toEqual(expectedLog)
  expect(await rngState(target)).toEqual(expectedRng)
})

it('validates AI identities before allocating a native player batch', () => {
  const directory = content()
  expect(() => directory.parsePlayers(input.teams, { aiPlayerIds: ['foreign'] })).toThrow('Unknown AI player')
  expect(AttributeSystem.getGlobalMemoryStats().totalInstances).toBe(baseline)
})

for (const request of ['forced', 'faint'] as const)
  it(`records the existing AI's ${request} switch decision and pauses its clock`, async () => {
    vi.useFakeTimers()
    const directory = content(),
      teams = input.teams.map((team, index) => ({ ...structuredClone(team), id: String(index).repeat(21) })),
      [a, b] = directory.parsePlayers(teams, { aiPlayerIds: [teams[1].id] }),
      battle = directory.createBattle(a, b, {
        rngSeed: `native-ai/${request}`,
        allowFaintSwitch: true,
        timerConfig: { enabled: true, turnTimeLimit: 30, totalTimeLimit: 100 },
      }),
      system = new LocalBattleSystem(battle, directory)
    battles.push(battle)
    systems.push(system)
    if (request === 'forced') {
      b.activePet.currentHp = 0
      b.activePet.isAlive = false
    } else {
      a.activePet.currentHp = 0
      a.activePet.isAlive = false
      battle.lastKiller = b
    }
    await system.ready()
    const accepted = battle.getActionLog()[0]
    expect(accepted.selection.player).toBe(b.id)
    expect(request === 'forced' ? ['switch-pet'] : ['do-nothing', 'switch-pet']).toContain(accepted.selection.type)
    expect(await system.getPlayerTimerState(b.id)).toMatchObject({ state: 'paused' })
    if (request === 'faint') {
      await system.submitAction(
        (await system.getAvailableSelection(a.id)).find(action => action.type === 'switch-pet')!,
      )
      await battle.waitForInputReady()
    }
    expect(battle.currentTurn).toBe(0)
    expect(battle.getActionLog().at(-1)?.selection.player).toBe(b.id)
  })

for (const invalid of [
  'duplicate',
  'missing-dependency',
  'unknown-mark-effect',
  'unknown-skill-effect',
  'invalid-skill',
] as const)
  it(`rejects incomplete native content: ${invalid}`, () => {
    const changed = structuredClone(data) as {
      marks: { id: string; effect?: string[] }[]
      skills: { id: string; effect?: string[]; power?: number }[]
      species: unknown[]
    }
    if (invalid === 'duplicate') changed.marks.push(changed.marks[0])
    if (invalid === 'missing-dependency')
      changed.marks = changed.marks.filter(mark => mark.id !== 'mark_shuiwenpingzhang')
    if (invalid === 'unknown-mark-effect') changed.marks[0].effect = ['fixture/unknown-native']
    if (invalid === 'unknown-skill-effect') changed.skills[0].effect = ['fixture/unknown-native']
    if (invalid === 'invalid-skill') Reflect.set(changed.skills[0], 'power', 'invalid')
    expect(() => createOfficialContent(changed, revision)).toThrow()
  })

it('keeps prototype references and editable parameters local to independent directories and battles', () => {
  const first = content(),
    second = content()
  const worlds = [first, second].map(directory => {
    const [a, b] = input.teams.map(team => directory.parsePlayer(team))
    const battle = directory.createBattle(a, b, { timerConfig: { enabled: false } })
    battles.push(battle)
    expect(a.activePet.originalSpecies).toBe(directory.getSpecies(a.activePet.originalSpecies.id))
    expect(a.activePet.skills[0].base).toBe(directory.getSkill(a.activePet.skills[0].baseId))
    return battle
  })
  expect(first.getMark('mark_shuiwenpingzhang' as baseMarkId)).not.toBe(
    second.getMark('mark_shuiwenpingzhang' as baseMarkId),
  )
  const alias = 'effect_skill_add_mark_shuiwenpingzhang.multiply_value'
  first.parametersFor('effect_skill_add_mark_shuiwenpingzhang')!.set(worlds[0].configSystem, alias, 1.5)
  expect(first.parametersFor('effect_skill_add_mark_shuiwenpingzhang')!.read(worlds[0].configSystem, alias)).toBe(1.5)
  expect(second.parametersFor('effect_skill_add_mark_shuiwenpingzhang')!.read(worlds[1].configSystem, alias)).toBe(1)
  expect(() => second.snapshot(worlds[0])).toThrow('different content directory')
  expect(() => second.createBattle(worlds[0].playerA, worlds[0].playerB)).toThrow('Foreign content species')
})

async function play(checkpoint: boolean) {
  let directory = content()
  const [a, b] = input.teams.map(team => directory.parsePlayer(team))
  let battle = directory.createBattle(a, b, { rngSeed: 201, timerConfig: { enabled: false }, showHidden: true })
  battles.push(battle)
  const indexes = [0, 0],
    trace: unknown[] = [],
    errors: string[] = []
  let stopped!: () => void
  const boundary = new Promise<void>(resolve => {
    stopped = resolve
  })
  const alias = 'effect_skill_add_mark_shuiwenpingzhang.multiply_value'
  directory.parametersFor('effect_skill_add_mark_shuiwenpingzhang')!.set(battle.configSystem, alias, 1.5)
  const submit = (side: number) => {
    const player = [battle.playerA, battle.playerB][side]
    const plan = input.actions[side === 0 ? 'A' : 'B'][indexes[side]++]
    if (!plan) throw new Error('Official native action script exhausted')
    const selection = battle.getAvailableSelection(player.id).find(selection => {
      if (selection.type !== plan.type) return false
      if (selection.type === 'use-skill')
        return battle.getSkillByID(selection.skill).baseId === ('skill' in plan ? plan.skill : '')
      if (selection.type === 'switch-pet')
        return battle.getPetByID(selection.pet).name === ('pet' in plan ? plan.pet : '')
      return true
    })
    if (!selection || !battle.setSelection(selection))
      throw new Error(`Official native action rejected: ${JSON.stringify(plan)}`)
  }
  const observe = (pause: boolean) =>
    battle.registerListener((message: BattleMessage) => {
      trace.push(message.type)
      if (message.type === BattleMessageType.TurnEnd)
        trace.push({
          turn: battle.currentTurn,
          hp: [...battle.playerA.team, ...battle.playerB.team].map(pet => pet.currentHp),
          rage: [battle.playerA.currentRage, battle.playerB.currentRage],
        })
      if (([BattleMessageType.EffectApplyFail, BattleMessageType.Error] as BattleMessageType[]).includes(message.type))
        errors.push(message.type)
      try {
        if (message.type === BattleMessageType.TurnAction) {
          if (pause && battle.currentTurn === 2) {
            stopped()
            return
          }
          submit(0)
          submit(1)
        }
        if (message.type === BattleMessageType.ForcedSwitch)
          for (const id of message.data.player)
            submit([battle.playerA, battle.playerB].findIndex(player => player.id === id))
        if (message.type === BattleMessageType.FaintSwitch)
          submit([battle.playerA, battle.playerB].findIndex(player => player.id === message.data.player))
      } catch (error) {
        errors.push(error instanceof Error ? error.message : 'Unknown official native action error')
        void battle.cleanup()
      }
    })
  const cancelled = (error: Error) => {
    if (error.message !== 'Battle cancelled') throw error
  }
  observe(checkpoint)
  let running = battle.startBattle().catch(cancelled)
  try {
    if (checkpoint) {
      await Promise.race([
        boundary,
        running.then(() => {
          throw new Error('Official game ended before checkpoint')
        }),
      ])
      const saved = JSON.parse(JSON.stringify(directory.snapshot(battle)))
      await battle.cleanup()
      await running
      directory = content()
      battle = directory.restore(saved)
      battles.push(battle)
      expect(battle.playerA.activePet.skills[0].base).toBe(
        directory.getSkill(battle.playerA.activePet.skills[0].baseId),
      )
      expect(directory.parametersFor('effect_skill_add_mark_shuiwenpingzhang')!.read(battle.configSystem, alias)).toBe(
        1.5,
      )
      observe(false)
      running = battle.resumeBattle().catch(cancelled)
      submit(0)
      submit(1)
    }
    await running
    expect(errors).toEqual([])
    expect(battle.phaseManager.getPhasesByState(PhaseState.Failed)).toEqual([])
    expect(battle.status).toBe(BattleStatus.Ended)
    expect(battle.currentTurn).toBe(7)
    expect(battle.victor?.name).toBe('A')
    expect(indexes).toEqual([8, 8])
    return trace
  } finally {
    await battle.cleanup()
    await running
  }
}

it('runs the complete native official game and resumes identical events with a fresh content directory', async () => {
  expect(await play(true)).toEqual(await play(false))
})

const training120 = {
  level: 50,
  nature: 'Hardy',
  gender: 'Male',
  evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
  ivs: { hp: 120, atk: 120, def: 120, spa: 120, spd: 120, spe: 120 },
}

function landFirstSkill(battle: Battle) {
  const attacker = battle.playerA
  attacker.currentRage = 100
  const pet = attacker.activePet
  const phase = new SkillPhase(
    new UseSkillContext(new TurnContext(battle), attacker, pet, AttackTargetOpinion.opponent, pet.skills[0]),
  )
  phase.initialize()
  phase.execute()
  const hit = phase.context!
  expect(hit.hitResult).toBe(true)
  return hit
}

it.each([
  [31, 15],
  [120, 58],
  [0, 0],
])('scales IVs from their saved basis at battle creation (cap %i)', (individualValueMax, expectedAttack) => {
  const catalog = content()
  const drafts = input.teams.map(player => ({
    ...player,
    team: player.team.map(pet => ({
      ...pet,
      ivs: { ...pet.ivs, hp: 31, atk: 15, spe: 0 },
      ivMax: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
    })),
  }))
  const [a, b] = catalog.parsePlayers(drafts, { individualValueMax })
  battles.push(catalog.createBattle(a, b))
  expect(a.team[0].ivs).toMatchObject({ hp: individualValueMax, atk: expectedAttack, spe: 0 })
  expect(drafts[0].team[0].ivs.atk).toBe(15)
})

it.each([
  { enhancementActive: false, maxHp: 210, extraDamage: 26 },
  { enhancementActive: true, maxHp: 240, extraDamage: 30 },
])(
  'Corrosive Pollen uses the 120-IV target’s battle max HP (enhancementActive=$enhancementActive)',
  async ({ enhancementActive, maxHp, extraDamage }) => {
    const catalog = await content().withSkillParameters({ profile: 'base:120' })
    const [attacker, defender] = catalog.parsePlayers(
      [
        {
          name: 'A',
          team: [{ ...training120, name: '荧光蝶', species: 'pet_yingguangdie', skills: ['skill_fushihuafen'] }],
        },
        {
          name: 'B',
          team: [
            {
              ...training120,
              name: '多摩',
              species: 'pet_duomo',
              skills: ['skill_chongfeng'],
              enhancement: 'base:evolve-1001',
            },
          ],
        },
      ],
      { enhancementActive },
    )
    const battle = catalog.createBattle(attacker, defender, { enhancementActive, rngSeed: 'corrosive-pollen-120' })
    battles.push(battle)
    const target = defender.activePet
    expect(target.stat.maxHp).toBe(maxHp)
    // Same remaining HP in both battles distinguishes max-HP scaling from current-HP scaling.
    const beforeHit = 150
    target.currentHp = beforeHit
    const hit = landFirstSkill(battle)
    const ordinaryDamage = Math.floor(hit.baseDamage * hit.randomFactor)
    expect(beforeHit - target.currentHp).toBe(ordinaryDamage + extraDamage)
  },
)

it.each([
  { hpEffort: 112, maxHp: 599, power: 70, damage: 82 },
  { hpEffort: 120, maxHp: 600, power: 70, damage: 82 },
  { hpEffort: 252, maxHp: 632, power: 102, damage: 121 },
])(
  'Frozen Gas Jet settles a hit from the user’s trained max HP of $maxHp in the 120 format',
  async ({ hpEffort, maxHp, power, damage }) => {
    const catalog = await content().withSkillParameters({ profile: 'base:120' })
    const turtle = {
      ...training120,
      level: 95,
      name: '寒冰龟',
      species: 'pet_hanbinggui',
      skills: ['skill_dongqipenshe'],
      evs: { ...training120.evs, hp: hpEffort },
    }
    const target = {
      ...training120,
      level: 95,
      name: '多摩桑',
      species: 'pet_duomosang',
      skills: ['skill_chongfeng'],
      enhancement: 'base:evolve-1001',
    }
    const [attacker, defender] = catalog.parsePlayers(
      [
        { name: 'A', team: [turtle] },
        { name: 'B', team: [target] },
      ],
      { enhancementActive: true },
    )
    const battle = catalog.createBattle(attacker, defender, { enhancementActive: true, rngSeed: 'frozen-gas-jet-120' })
    battles.push(battle)
    expect(attacker.activePet.stat.maxHp).toBe(maxHp)
    expect(defender.activePet.stat.maxHp).toBe(591)
    attacker.activePet.currentHp = 400
    defender.activePet.currentHp = 400
    const hit = landFirstSkill(battle)
    expect(hit.power).toBe(power)
    expect(400 - defender.activePet.currentHp).toBe(damage)
  },
)

it('reads the same per-use HP threshold for the Frozen Gas Jet trigger and power, including after restore', async () => {
  const base = content()
  const test = await base.withSkillParameters({ profile: 'base:120' })
  const exception = await base.withSkillParameters({
    profile: 'base:120',
    overrides: [{ skill: 'skill_dongqipenshe', useId: 'bonus', parameter: 'baseline', value: 550 }],
  })
  expect(new Set([base.revision, test.revision, exception.revision]).size).toBe(3)
  for (const [catalog, baseline] of [
    [base, 500],
    [test, 600],
    [exception, 550],
  ] as const) {
    for (const maximum of [baseline - 1, baseline, baseline + 1, baseline + 80]) {
      const teams = input.teams.map(team => ({
        ...team,
        team: [
          { ...team.team[0], ability: undefined, emblem: undefined, maxHp: maximum, skills: ['skill_dongqipenshe'] },
        ],
      }))
      const [first, second] = catalog.parsePlayers(teams)
      const battle = catalog.createBattle(first, second, { timerConfig: { enabled: false } })
      battles.push(battle)
      const saved = catalog.snapshot(battle)
      await battle.cleanup()
      if (catalog !== base) expect(() => base.restore(saved)).toThrow()
      const restored = catalog.restore(saved)
      battles.push(restored)
      {
        const current = restored
        const player = current.playerA
        const use = new UseSkillContext(
          new TurnContext(current),
          player,
          player.activePet,
          AttackTargetOpinion.opponent,
          player.activePet.skills[0],
        )
        use.updateActualTarget()
        current.applyEffects(use, EffectTrigger.BeforeHit)
        expect(use.power).toBe(70 + Math.min(catalog === base ? Infinity : 65, Math.max(0, maximum - baseline)))
      }
    }
  }
})

const formats = [
  { recipe: standard.arcadiaEnvironment, threshold: 500, classicRules: false },
  { recipe: classic.arcadiaEnvironment, threshold: 589, classicRules: true },
]

type FixtureRecipe = (typeof formats)[number]['recipe']
// Only the sealed catalog is shared. Each case still creates and restores its own battle.
const fixtureCatalogs = new WeakMap<FixtureRecipe, ReturnType<typeof content>>()

async function officialFixture(recipe: FixtureRecipe, skills: string[]) {
  const rules = EnvironmentRulesSchema.parse(recipe.rules)
  const catalog = fixtureCatalogs.get(recipe) ?? (await content().withSkillParameters(rules.skillParameters))
  fixtureCatalogs.set(recipe, catalog)
  const teams = input.teams.map(team => ({
    ...team,
    team: [{ ...team.team[0], ability: 'mark_ability_shasu', skills, maxHp: 700 }],
  }))
  const [first, second] = catalog.parsePlayers(teams)
  const initial = catalog.createBattle(first, second, {
    ...resolveEnvironmentBattleOptions(rules),
    individualValueMax: rules.mechanics!.individualValues!.max,
    rngSeed: 'official-mechanics',
    timerConfig: { enabled: false },
  })
  battles.push(initial)
  const snapshot = catalog.snapshot(initial)
  await initial.cleanup()
  const battle = catalog.restore(snapshot)
  battles.push(battle)
  const { playerA: a, playerB: b } = battle
  const actor = a.activePet
  const target = b.activePet
  function cast(index: number) {
    const skill = actor.skills[index]
    const use = new UseSkillContext(new TurnContext(battle), a, actor, skill.target, skill)
    use.updateActualTarget()
    return use
  }
  function giveMark(recipient: typeof actor, id = 'mark_shanbi', stack = 1) {
    const ctx = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, recipient.skills[0])
    addMark(new AddMarkContext(ctx, recipient, catalog.getMark(id as baseMarkId), stack))
  }
  return { battle, actor, target, cast, giveMark, catalog }
}

it.each([true, false])('种子能量在命中结果为 %s 时均给使用者四层能量', async hit => {
  const { battle, actor, target, cast } = await officialFixture(standard.arcadiaEnvironment, ['skill_zhongzinengliang'])
  actor.currentRage = 100
  const use = cast(0)
  if (hit) use.setSureHit()
  else use.setSureMiss(1001)
  battle.phaseManager.run(new SkillPhase(use))
  expect(use.hitResult).toBe(hit)
  expect(actor.marks.find(mark => mark.baseId === 'mark_zhongzinengliang')?.stack).toBe(4)
  expect(target.marks.some(mark => mark.baseId === 'mark_zhongzinengliang')).toBe(false)
})

it('引爆种子直接引爆寄生炸弹，不需要也不消耗种子能量', async () => {
  const { battle, actor, target, cast, giveMark } = await officialFixture(standard.arcadiaEnvironment, [
    'skill_yinbaozhongzi',
  ])
  for (const stack of [0, 4]) {
    if (stack) giveMark(actor, 'mark_zhongzinengliang', stack)
    giveMark(target, 'mark_jishengzhadan')
    actor.currentRage = 100
    target.currentHp = target.stat.maxHp
    const use = cast(0)
    use.setSureHit()
    expect(battle.phaseManager.run(new SkillPhase(use)).success).toBe(true)
    expect(target.marks.some(mark => mark.baseId === 'mark_jishengzhadan')).toBe(false)
    expect(target.currentHp).toBe(target.stat.maxHp - 300)
    expect(actor.marks.find(mark => mark.baseId === 'mark_zhongzinengliang')?.stack ?? 0).toBe(stack)
  }
})

it.each([
  { marks: ['mark_zhongdu', 'mark_shihua'], bonus: 85 },
  { marks: ['mark_zhongdu', 'mark_haipa'], bonus: 0 },
  { marks: ['mark_zhongdu'], bonus: 0 },
  { marks: ['mark_shihua'], bonus: 0 },
])('致命之钳对手具有 $marks 时暴击率增加 $bonus 个百分点', async ({ marks, bonus }) => {
  const { battle, target, cast, giveMark } = await officialFixture(standard.arcadiaEnvironment, [
    'skill_zhimingzhiqian',
  ])
  for (const mark of marks) giveMark(target, mark)
  const use = cast(0)
  const initial = use.critRate
  battle.applyEffects(use, EffectTrigger.AfterUseSkillCheck)
  expect(use.critRate).toBe(initial + bonus)
})

it.each([
  { hypnotized: false, accuracy: 40 },
  { hypnotized: true, accuracy: 60 },
])('睡眠光线命中率为 $accuracy% 时只判定一次，命中即睡眠', async ({ hypnotized, accuracy }) => {
  const { battle, actor, target, cast, giveMark } = await officialFixture(standard.arcadiaEnvironment, [
    'skill_shuimianguangxian',
  ])
  if (hypnotized) giveMark(target, 'mark_cuimian')
  const random = vi.spyOn(battle, 'random').mockReturnValue(0.99)
  for (const hits of [false, true]) {
    actor.currentRage = 100
    const use = cast(0)
    use.setSureNoCrit()
    random.mockClear().mockReturnValueOnce(accuracy / 100 + (hits ? 0 : 0.001))
    expect(battle.phaseManager.run(new SkillPhase(use)).success).toBe(true)
    expect(use.accuracy).toBe(accuracy)
    expect(use.hitResult).toBe(hits)
    expect(target.marks.some(mark => mark.baseId === 'mark_shuimian')).toBe(hits)
    expect(random).toHaveBeenCalledTimes(1)
  }
})

it('credits 定时炸弹 to its caster without triggering the skill again on expiry', async () => {
  const { battle, actor, target, cast } = await officialFixture(standard.arcadiaEnvironment, ['skill_dingshizhadan'])
  const use = cast(0)
  const hits: BattleMessage[] = []
  battle.on(BattleMessageType.Damage, event => hits.push(event))
  dealDamage(new DamageContext(use, use.skill, target, 1, DamageType.Physical))
  const bomb = target.marks.find(mark => mark.baseId === 'mark_dingshizhadan')!
  expect(bomb.appliedBy?.petId).toBe(actor.id)
  bomb.duration = 1
  battle.phaseManager.run(new MarkUpdatePhase(battle, new TurnContext(battle), bomb))
  expect(hits).toHaveLength(2)
  expect(hits[1].data).toMatchObject({ actorId: actor.id, source: bomb.id, hpLoss: 50 })
  expect(target.marks.some(mark => mark.baseId === bomb.baseId)).toBe(false)
})

it.each(formats)(
  'uses one attack threshold for priority, sure hit and excess damage without 强攻 at $threshold',
  async ({ recipe, threshold }) => {
    const { battle, actor, target, cast } = await officialFixture(recipe, [
      'skill_yutuyishi',
      'skill_yutulingshi',
      'skill_yutubaibashi',
    ])
    for (const extra of [-1, 0, 1, 73]) {
      actor.attributeSystem.updateBaseValue('atk', threshold + extra)
      const priority = cast(0)
      battle.applyEffects(priority, EffectTrigger.BeforeSort)
      expect(priority.priority).toBe(extra > 0 ? 1 : 0)
      const sure = cast(1)
      sure.accuracy = 0
      battle.applyEffects(sure, EffectTrigger.AfterUseSkillCheck)
      sure.updateHitResult()
      expect(sure.hitResult).toBe(extra > 0)
      const strike = cast(2)
      const damage = new DamageContext(strike, strike.skill, target, 100, DamageType.Physical)
      dealDamage(damage)
      expect(damage.result?.hpLoss).toBe(100 + Math.max(extra, 0))
    }
  },
)

it.each(formats)('羽突按含强攻的物攻判断门槛，忽略能力等级并支持恢复 $recipe.id', async ({ recipe, threshold }) => {
  const { battle, actor, target, cast, giveMark, catalog } = await officialFixture(recipe, [
    'skill_yutuyishi',
    'skill_yutulingshi',
    'skill_yutubaibashi',
  ])
  const running = battle.startBattle().catch(error => {
    if (error.message !== 'Battle cancelled') throw error
  })
  await battle.waitForInputReady()
  const setup = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, actor.skills[0])
  actor.attributeSystem.updateBaseValue('atk', threshold - 20)
  addStatStage(setup, actor, StatTypeWithoutHp.atk, 6)
  expect(actor.stat.atk).toBeGreaterThan(threshold)
  const priority = cast(0)
  battle.applyEffects(priority, EffectTrigger.BeforeSort)
  expect(priority.priority).toBe(0)
  const sure = cast(1)
  sure.accuracy = 0
  battle.applyEffects(sure, EffectTrigger.AfterUseSkillCheck)
  sure.updateHitResult()
  expect(sure.hitResult).toBe(false)
  function damage() {
    const strike = cast(2)
    const hit = new DamageContext(strike, strike.skill, target, 100, DamageType.Physical)
    dealDamage(hit)
    return hit.result?.hpLoss
  }
  expect(damage()).toBe(100)
  giveMark(actor, 'mark_qianggong')
  expect(damage()).toBe(115)
  addStatStage(setup, actor, StatTypeWithoutHp.atk, -6)
  addStatStage(setup, actor, StatTypeWithoutHp.atk, -6)
  expect(actor.stat.atk).toBeLessThan(threshold)
  expect(damage()).toBe(115)
  const boosted = cast(0)
  battle.applyEffects(boosted, EffectTrigger.BeforeSort)
  expect(boosted.priority).toBe(1)
  const weakened = actor.stat.atk
  const saved = catalog.snapshot(battle)
  await battle.cleanup()
  await running
  const restored = catalog.restore(saved)
  battles.push(restored)
  const pet = restored.playerA.activePet
  expect(pet.stat.atk).toBe(weakened)
  expect(pet.getEffectiveStat(false, IgnoreStageStrategy.all).atk).toBe(threshold + 15)
  const strike = new UseSkillContext(
    new TurnContext(restored),
    restored.playerA,
    pet,
    AttackTargetOpinion.opponent,
    pet.skills[2],
  )
  strike.updateActualTarget()
  const hit = new DamageContext(strike, strike.skill, restored.playerB.activePet, 100, DamageType.Physical)
  dealDamage(hit)
  expect(hit.result?.hpLoss).toBe(115)
})

it.each(formats)('复苏大地和撕裂沙暴在命中与落空时按未计等级的能力值结算 $recipe.id', async ({ recipe }) => {
  const { battle, actor, target, cast } = await officialFixture(recipe, ['skill_fusudadi', 'skill_silieshabao'])
  const setup = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, actor.skills[0])
  actor.attributeSystem.updateBaseValue('def', 403)
  actor.attributeSystem.updateBaseValue('spa', 365)
  addStatStage(setup, actor, StatTypeWithoutHp.def, 6)
  addStatStage(setup, actor, StatTypeWithoutHp.spa, -6)
  for (const trigger of [EffectTrigger.OnMiss, EffectTrigger.OnHit] as const) {
    actor.currentHp = 1
    battle.applyEffects(cast(0), trigger)
    expect(actor.currentHp).toBe(101)
  }
  const before = target.currentHp
  battle.applyEffects(cast(1), EffectTrigger.OnMiss)
  expect(before - target.currentHp).toBe(60)
  const strike = cast(1)
  const hit = new DamageContext(strike, strike.skill, target, 100, DamageType.Special)
  dealDamage(hit)
  expect(hit.result?.hpLoss).toBe(160)
})

it.each([
  [StatTypeWithoutHp.def, 'skill_jiancichongzhuang', 'skill_licitujin', 'skill_jiancifangun', 'skill_licifangun'],
  [StatTypeWithoutHp.spd, 'skill_linghunzhifa', 'skill_lihunsuiji', 'skill_linghunlianda', 'skill_lihunlianda'],
] as const)('按%s换算的附伤、威力和连击不受等级影响', async (stat, ...skills) => {
  const { battle, actor, target, cast } = await officialFixture(standard.arcadiaEnvironment, skills)
  actor.attributeSystem.updateBaseValue(stat, 397)
  const setup = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, actor.skills[0])
  addStatStage(setup, actor, stat, 6)
  const strike = cast(0)
  const hit = new DamageContext(strike, strike.skill, target, 100, DamageType.Physical)
  dealDamage(hit)
  expect(hit.result?.hpLoss).toBe(179)
  const attack = cast(1)
  const initial = attack.power
  battle.applyEffects(attack, EffectTrigger.AfterUseSkillCheck)
  expect(attack.power).toBe(initial + 39)
  for (const index of [2, 3]) {
    const multi = cast(index)
    battle.applyEffects(multi, EffectTrigger.AfterUseSkillCheck)
    expect(multi.multihit).toBe(3)
  }
})

it.each([
  [StatTypeWithoutHp.def, 'mark_ability_qiuding', DamageType.Physical],
  [StatTypeWithoutHp.spd, 'mark_ability_badu', DamageType.Special],
] as const)('%s 的 500 点减伤门槛排除强化和弱化', async (stat, ability, type) => {
  const { battle, target, cast, giveMark } = await officialFixture(standard.arcadiaEnvironment, ['skill_paida'])
  giveMark(target, ability)
  const setup = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, target.skills[0])
  for (const level of [6, -6] as const) {
    addStatStage(setup, target, stat, level)
    for (const defense of [500, 501]) {
      target.attributeSystem.updateBaseValue(stat, defense)
      const strike = cast(0)
      const hit = new DamageContext(strike, strike.skill, target, 100, type)
      dealDamage(hit)
      expect(hit.result?.hpLoss).toBe(defense > 500 ? 90 : 100)
    }
    if (level > 0) addStatStage(setup, target, stat, -6)
  }
})

it('七星连珠和神圣附伤按未计等级的能力值结算，普通攻击仍受强化影响', async () => {
  const { battle, actor, target, cast, giveMark } = await officialFixture(standard.arcadiaEnvironment, [
    'skill_paida',
    'skill_qixinglianzhu',
    'skill_chengjiezhiguang',
    'skill_shenpanguangchong',
  ])
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  actor.attributeSystem.updateBaseValue('atk', 300)
  actor.attributeSystem.updateBaseValue('spa', 400)
  actor.attributeSystem.updateBaseValue('def', 320)
  target.attributeSystem.updateBaseValue('def', 500)
  const ordinary = landFirstSkill(battle).baseDamage
  const setup = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, actor.skills[0])
  for (const stat of [StatTypeWithoutHp.atk, StatTypeWithoutHp.spa, StatTypeWithoutHp.def])
    addStatStage(setup, actor, stat, 2)
  expect(landFirstSkill(battle).baseDamage).toBeGreaterThan(ordinary)
  giveMark(actor, 'mark_xingban', 7)
  giveMark(actor, 'mark_shensheng')
  for (const [index, amount] of [
    [1, 80],
    [2, 60],
    [3, 45],
  ] as const) {
    const strike = cast(index)
    const hit = new DamageContext(strike, strike.skill, target, 100, DamageType.Physical)
    dealDamage(hit)
    expect(hit.result?.modifiedDamage).toBe(100 + amount)
  }
})

it.each(formats)('applies the selected damage rule after restore in $recipe.id', async ({ recipe, classicRules }) => {
  const { target, cast } = await officialFixture(recipe, ['skill_paida'])
  const use = cast(0)
  const damage = new DamageContext(use, use.skill, target, 101, DamageType.Physical)
  damage.addModified(50, 7)
  damage.addModified(50, 0)
  damage.addModified(-20, 0)
  damage.addModified(-10, 0)
  dealDamage(damage)
  expect(damage.result?.modifiedDamage).toBe(classicRules ? 166 : 178)
  expect(damage.result?.trace[1].after).toBe(classicRules ? 234 : 209)
})

it.each(formats)(
  'keeps 气力 on the caster and assigns evasion and 沙速 to the opponent in $recipe.id',
  async ({ recipe, classicRules }) => {
    const { battle, actor, target, cast, giveMark } = await officialFixture(recipe, ['skill_qili'])
    const missed: BattleMessage[] = []
    battle.registerListener(message => {
      if (message.type === BattleMessageType.SkillMiss) missed.push(message)
    })
    actor.currentRage = 100
    target.attributeSystem.updateBaseValue('evasion', 100)
    const use = cast(0)
    battle.phaseManager.run(new SkillPhase(use))
    expect(use.actualTarget).toBe(actor)
    expect(use.hitTarget).toBe(classicRules ? target : undefined)
    expect(actor.marks.some(mark => mark.baseId === 'stat_stage_spe_up')).toBe(false)
    expect(use.hitResult).toBe(!classicRules)
    expect(actor.marks.some(mark => mark.baseId === 'stat_stage_atk_up')).toBe(!classicRules)
    expect(target.marks.some(mark => mark.baseId === 'stat_stage_spe_up')).toBe(classicRules)
    expect(missed.map(m => m.data)).toEqual(
      classicRules ? [expect.objectContaining({ user: actor.id, target: target.id })] : [],
    )
    target.attributeSystem.updateBaseValue('evasion', 0)
    actor.attributeSystem.updateBaseValue('evasion', 100)
    giveMark(actor)
    const ownEvasion = cast(0)
    battle.phaseManager.run(new SkillPhase(ownEvasion))
    expect(ownEvasion.hitResult).toBe(true)
    expect(ownEvasion.evasion).toBe(0)
    expect(actor.marks.some(mark => mark.baseId === 'stat_stage_atk_up')).toBe(true)
    expect(target.marks.some(mark => mark.baseId === 'stat_stage_atk_up')).toBe(false)
    expect(actor.marks.some(mark => mark.baseId === 'mark_shanbi')).toBe(true)
    giveMark(target)
    actor.attributeSystem.updateBaseValue('evasion', 0)
    const dodge = cast(0)
    battle.phaseManager.run(new SkillPhase(dodge))
    expect(dodge.hitResult).toBe(!classicRules)
    expect(target.marks.some(mark => mark.baseId === 'mark_shanbi')).toBe(!classicRules)
    const guaranteed = cast(0)
    guaranteed.setSureHit(2)
    target.attributeSystem.updateBaseValue('evasion', 100)
    battle.phaseManager.run(new SkillPhase(guaranteed))
    expect(guaranteed.hitResult).toBe(true)
    expect(actor.marks.some(mark => mark.baseId === 'stat_stage_atk_up')).toBe(true)
  },
)

it.each(formats)(
  'recomputes both targets when redirecting or replacing 气力 in $recipe.id',
  async ({ recipe, classicRules }) => {
    const { actor, target, cast } = await officialFixture(recipe, ['skill_qili', 'skill_paida'])
    const use = cast(0)
    use.setActualTarget(target)
    expect(use.actualTarget).toBe(target)
    expect(use.hitTarget).toBe(target)
    use.setSkill(actor.skills[0], true)
    expect(use.actualTarget).toBe(actor)
    expect(use.hitTarget).toBe(classicRules ? target : undefined)
    use.setSkill(actor.skills[1], true)
    expect(use.actualTarget).toBe(target)
    expect(use.hitTarget).toBe(target)
  },
)

it.each(formats)(
  'checks 灵巧 on the hit target but 回春 and 毒素 on the recipient in $recipe.id',
  async ({ recipe, classicRules }) => {
    const { battle, actor, target, cast, giveMark } = await officialFixture(recipe, ['skill_qili', 'skill_moguduci'])
    vi.spyOn(battle, 'random').mockReturnValue(0)
    actor.currentRage = 100
    giveMark(actor, 'mark_ability_tiaotiaoshu')
    giveMark(actor, 'mark_ability_dusu')
    giveMark(actor, 'mark_emblem_huichun')
    const self = cast(0)
    battle.phaseManager.run(new SkillPhase(self))
    expect(self.accuracy).toBe(100)
    expect(actor.marks.some(mark => mark.baseId === 'mark_huichun')).toBe(true)
    expect(actor.marks.some(mark => mark.baseId === 'mark_zhongdu')).toBe(false)
    expect(target.marks.some(mark => mark.baseId === 'mark_zhongdu')).toBe(false)
    giveMark(target, 'mark_ability_tiaotiaoshu')
    const buff = cast(0)
    battle.phaseManager.run(new SkillPhase(buff))
    expect(buff.accuracy).toBe(classicRules ? 90 : 100)
    const hostile = cast(1)
    battle.phaseManager.run(new SkillPhase(hostile))
    expect(hostile.accuracy).toBe(90)
    expect(target.marks.some(mark => mark.baseId === 'mark_zhongdu')).toBe(true)
  },
)

it.each(formats)('checks 音之网 and 绊倒 immunity on the defender in $recipe.id', async ({ recipe }) => {
  const { battle, actor, target, cast, giveMark } = await officialFixture(recipe, ['skill_paida', 'skill_bandao'])
  actor.currentRage = 100
  vi.spyOn(battle, 'random').mockReturnValue(0)
  const strike = (index: number) => {
    const use = cast(index)
    battle.phaseManager.run(new SkillPhase(use))
    return use.hitResult
  }
  giveMark(actor, 'mark_emblem_zhongxin')
  expect(strike(1)).toBe(true)
  giveMark(target, 'mark_emblem_zhongxin')
  const hp = target.currentHp
  expect(strike(1)).toBe(false)
  expect(target.currentHp).toBe(hp)
  target.attributeSystem.updateBaseValue('evasion', 100)
  giveMark(actor, 'mark_yinzhiwang')
  expect(strike(0)).toBe(false)
  giveMark(target, 'mark_yinzhiwang')
  expect(strike(0)).toBe(true)
})

for (const heart of ['mark_wuzhezhixin', 'mark_renzhezhixin']) {
  it.each(formats)(
    `transfers the opponent's ${heart} only when 气力 hits them in $recipe.id`,
    async ({ recipe, classicRules }) => {
      const { battle, actor, target, cast, giveMark } = await officialFixture(recipe, ['skill_qili', 'skill_paida'])
      const stacks = (pet: typeof actor) => pet.marks.find(mark => mark.baseId === heart)?.stack ?? 0
      const use = (evasion: number) => {
        target.attributeSystem.updateBaseValue('evasion', evasion)
        const skill = cast(0)
        battle.phaseManager.run(new SkillPhase(skill))
        expect(skill.actualTarget).toBe(actor)
        return skill.hitResult
      }
      actor.currentRage = 100
      giveMark(target, heart)
      expect(use(100)).toBe(!classicRules)
      expect([stacks(actor), stacks(target)]).toEqual([0, 1])
      expect(use(0)).toBe(true)
      expect(actor.marks.some(mark => mark.baseId === 'stat_stage_atk_up')).toBe(true)
      expect([stacks(actor), stacks(target)]).toEqual(classicRules ? [2, 0] : [0, 1])
      if (!classicRules) {
        const attack = cast(1)
        attack.setSureHit(1)
        battle.phaseManager.run(new SkillPhase(attack))
      }
      expect([stacks(actor), stacks(target)]).toEqual([2, 0])
      // Self-buffs cannot send the caster's own heart back across the field.
      expect(use(0)).toBe(true)
      expect([stacks(actor), stacks(target)]).toEqual([2, 0])
    },
  )
}

it.each([0, 5])('restores a configured base evasion of %i for every pet', async baseEvasion => {
  const base = classic.arcadiaEnvironment
  const recipe = { ...base, rules: { ...base.rules, mechanics: { ...base.rules.mechanics, baseEvasion } } }
  const { battle, actor, target, cast } = await officialFixture(recipe, ['skill_paida', 'skill_qili'])
  for (const pet of [actor, target]) {
    expect(pet.stat.evasion).toBe(baseEvasion)
    expect(pet.getEffectiveStat(true).evasion).toBe(baseEvasion)
  }
  const roll = vi.spyOn(battle, 'random')
  for (const index of [0, 1]) {
    const use = cast(index)
    use.accuracy = 100
    roll.mockReturnValue(0.96)
    use.updateHitResult()
    expect(use.hitResult).toBe(baseEvasion === 0)
    roll.mockReturnValue(0.94)
    use.updateHitResult()
    expect(use.hitResult).toBe(true)
  }
})

const officialFormats = [...formats, { recipe: randomBattle.arcadiaEnvironment }]

it.each(officialFormats)('rolls each 音波飞弹 strike independently in $recipe.id', async ({ recipe }) => {
  const { actor, target, battle, cast } = await officialFixture(recipe, ['skill_yinbofeidan'])
  actor.currentRage = 50
  const use = cast(0)
  use.accuracy = 50
  use.critRate = 50
  const rolls = [0.9, 0.1, 0.1, 0.1, 0.5, 0.1, 0.9, 0.5, 0.9, 0.1]
  const draw = vi.spyOn(battle, 'random').mockImplementation(() => rolls.shift()!)
  const strikes: string[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.SkillMiss) strikes.push(`miss ${message.data.strike}`)
    if (message.type === BattleMessageType.Damage) strikes.push(message.data.isCrit ? 'crit' : 'hit')
    if (message.type === BattleMessageType.SkillUseEnd) strikes.push(`end ${message.data.landedHitCount}`)
  })
  battle.phaseManager.run(new SkillPhase(use))
  expect(draw).toHaveBeenCalledTimes(10)
  expect(strikes).toEqual(['miss 1', 'crit', 'hit', 'miss 4', 'end 2'])
  expect(use.currentHitCount).toBe(5)
  expect(use.hitResult).toBe(true)
  expect(use.crit).toBe(true)
  expect(use.damageSummary?.hits).toHaveLength(2)
  expect(target.marks.find(mark => mark.baseId === 'mark_yinbo')?.stack).toBe(20)
  expect(actor.currentRage).toBe(50 - 20 + 15)
})

const base = classic.arcadiaEnvironment
it('replays mixed strikes from the same snapshot with identical damage and remaining RNG', async () => {
  const { battle, catalog, actor } = await officialFixture(base, ['skill_yinbofeidan'])
  actor.currentRage = 50
  const saved = catalog.snapshot(battle)
  function play(current: Battle) {
    const owner = current.playerA
    const pet = owner.activePet
    const skill = pet.skills[0]
    const use = new UseSkillContext(new TurnContext(current), owner, pet, skill.target, skill)
    use.accuracy = 50
    use.critRate = 50
    const strikes: string[] = []
    current.registerListener(message => {
      if (message.type === BattleMessageType.SkillMiss) strikes.push('miss')
      if (message.type === BattleMessageType.Damage) strikes.push(message.data.isCrit ? 'crit' : 'hit')
    })
    expect(current.phaseManager.run(new SkillPhase(use)).success).toBe(true)
    return { strikes, summary: use.damageSummary, rage: owner.currentRage, next: current.random() }
  }
  const original = play(battle)
  expect(original.strikes).toEqual(['miss', 'hit', 'crit', 'miss'])
  await battle.cleanup()
  const restored = catalog.restore(saved)
  battles.push(restored)
  expect(play(restored)).toEqual(original)
})

it('tracks speed as 弱点记号 stacks are added, consumed and reapplied', async () => {
  const { actor, target, battle, cast } = await officialFixture(base, [
    'skill_ruodiangongji',
    'skill_haixiaolianji',
    'skill_ruodianbiaoji',
  ])
  const speed = target.actualStat.spe
  function hit(index: number) {
    actor.currentRage = 100
    const use = cast(index)
    use.setSureHit()
    use.setSureNoCrit()
    expect(battle.phaseManager.run(new SkillPhase(use)).success).toBe(true)
  }
  for (const stacks of [1, 2, 2]) {
    hit(0)
    expect(target.marks.find(mark => mark.baseId === 'mark_ruodianjihao')?.stack).toBe(stacks)
    expect(target.actualStat.spe).toBe(speed - 25 * stacks)
  }
  hit(1)
  expect(target.marks.some(mark => mark.baseId === 'mark_ruodianjihao')).toBe(false)
  expect(target.actualStat.spe).toBe(speed)
  hit(2)
  expect(target.actualStat.spe).toBe(speed - 50)
})

it('uses weakness stacks before 海啸连击 and refunds 泉水 once on the first landed strike', async () => {
  const { actor, target, battle, cast, giveMark } = await officialFixture(base, ['skill_haixiaolianji'])
  actor.currentRage = 50
  giveMark(actor, 'mark_quanshui')
  giveMark(target, 'mark_ruodianjihao', 2)
  const use = cast(0)
  use.accuracy = 50
  use.setSureNoCrit()
  vi.spyOn(battle, 'random').mockReturnValueOnce(0.9).mockReturnValue(0.1)
  expect(battle.phaseManager.run(new SkillPhase(use)).success).toBe(true)
  expect(use.multihitResult).toBe(3)
  expect(use.landedHitCount).toBe(2)
  expect(target.marks.some(mark => mark.baseId === 'mark_ruodianjihao')).toBe(false)
  expect(actor.currentRage).toBe(65)
})

it('applies the first-move crit bonus before the first strike without stacking it per hit', async () => {
  const { actor, battle, cast, giveMark } = await officialFixture(base, ['skill_yinbofeidan'])
  actor.currentRage = 50
  giveMark(actor, 'mark_emblem_xianzhi')
  const use = cast(0)
  use.critRate = 0
  use.setSureHit()
  vi.spyOn(battle, 'random').mockReturnValueOnce(0.04).mockReturnValue(0.06)
  expect(battle.phaseManager.run(new SkillPhase(use)).success).toBe(true)
  expect(use.critRate).toBe(5)
  expect(use.damageSummary?.hits.map(hit => hit.intent.crit)).toEqual([true, false, false, false])
})

it.each(['skill_heicilianji', 'skill_dugulianji', 'skill_xixuelianji', 'skill_fushilianji'])(
  'resolves three-strike effects of %s only on landed strikes',
  async skill => {
    const { actor, target, battle, cast } = await officialFixture(base, [skill])
    actor.currentRage = 100
    actor.currentHp = 100
    const failed = cast(0)
    failed.multihit = 3
    failed.setSureMiss()
    expect(battle.phaseManager.run(new SkillPhase(failed)).success).toBe(true)
    expect(target.marks.some(mark => mark.baseId === 'mark_zhongdu')).toBe(false)
    expect(actor.marks.some(mark => mark.baseId === 'stat_stage_spa_up')).toBe(false)
    expect(actor.currentHp).toBe(100)
    const use = cast(0)
    use.multihit = 3
    use.accuracy = 50
    use.setSureNoCrit()
    vi.spyOn(battle, 'random').mockReturnValueOnce(0.9).mockReturnValue(0.1)
    expect(battle.phaseManager.run(new SkillPhase(use)).success).toBe(true)
    const hits = use.damageSummary!.hits
    expect(hits).toHaveLength(2)
    expect(hits.map(hit => hit.origin.hitCount)).toEqual([3, 3])
    if (skill === 'skill_heicilianji')
      expect(actor.marks.find(mark => mark.baseId === 'stat_stage_spa_up')?.stack).toBe(1)
    if (skill === 'skill_dugulianji') expect(target.marks.find(mark => mark.baseId === 'mark_zhongdu')?.stack).toBe(1)
    if (skill === 'skill_xixuelianji')
      expect(actor.currentHp).toBe(100 + hits.reduce((sum, hit) => sum + Math.floor(hit.hpLoss / 2), 0))
    if (skill === 'skill_fushilianji')
      expect(hits.map(hit => hit.modifiedDamage - hit.originalDamage)).toEqual([25, 25])
  },
)

const multihitFormats = [
  ...officialFormats.map(({ recipe }) => ({ recipe, combined: false })),
  {
    recipe: {
      ...base,
      id: 'custom-combined',
      rules: { ...base.rules, mechanics: { ...base.rules.mechanics, combineMultihitPower: true } },
    },
    combined: true,
  },
]

it.each(multihitFormats)(
  'awards no hit rage or critical hits if every strike misses in $recipe.id',
  async ({ recipe, combined }) => {
    const { actor, battle, cast } = await officialFixture(recipe, ['skill_yinbofeidan'])
    actor.currentRage = 50
    const use = cast(0)
    use.setSureMiss()
    use.setSureCrit()
    const misses: number[] = []
    battle.registerListener(message => {
      if (message.type === BattleMessageType.SkillMiss) misses.push(use.currentHitCount)
    })
    battle.phaseManager.run(new SkillPhase(use))
    expect(misses).toEqual(combined ? [1] : [1, 2, 3, 4])
    expect(use.currentHitCount).toBe(5)
    expect(use.landedHitCount).toBe(0)
    expect(use.hitResult).toBe(false)
    expect(use.crit).toBe(false)
    expect(use.damageSummary?.hits).toHaveLength(0)
    expect(actor.currentRage).toBe(50 - 20)
  },
)

it.each(multihitFormats)('settles 音波飞弹 and its stacks in $recipe.id', async ({ recipe, combined }) => {
  const { actor, target, battle, cast } = await officialFixture(recipe, ['skill_yinbofeidan'])
  actor.currentRage = 100
  const use = cast(0)
  use.setSureHit(1)
  use.setSureCrit(1)
  const draw = vi.spyOn(battle, 'random').mockReturnValue(0.5)
  battle.phaseManager.run(new SkillPhase(use))
  expect(draw).toHaveBeenCalledTimes(combined ? 1 : 4)
  expect(use.crit).toBe(true)
  expect(use.landedHitCount).toBe(combined ? 1 : 4)
  expect(use.power).toBe(combined ? 100 : 25)
  expect(use.multihitResult).toBe(4)
  expect(use.damageSummary?.hits.map(hit => hit.origin.hitCount)).toEqual(combined ? [4] : [4, 4, 4, 4])
  expect(target.marks.find(mark => mark.baseId === 'mark_yinbo')?.stack).toBe(combined ? 50 : 40)
  expect(use.skill.power).toBe(25)
})

it.each(multihitFormats)(
  'resolves 大风车 once at 50% or per hit at 15% in $recipe.id',
  async ({ recipe, combined }) => {
    const { actor, target, battle, cast } = await officialFixture(recipe, ['skill_dafengche'])
    actor.currentRage = 100
    const use = cast(0)
    use.setSureHit(1)
    use.multihit = 3
    vi.spyOn(battle, 'random').mockReturnValue(0.3)
    battle.phaseManager.run(new SkillPhase(use))
    expect(target.marks.some(mark => mark.baseId === 'stat_stage_def_down')).toBe(combined)
    expect(use.power).toBe(combined ? 90 : 30)
  },
)

it.each([
  ['skill_fasilianshe', 3, 0.052732, ['atk_down'], 1],
  ['skill_yingzhaolianji', 3, 0.034511, ['def_down'], 1],
  ['skill_heiyalianbozhan', 2, 0.105573, ['atk_down', 'def_down'], 2],
  ['skill_baiyalianbozhan', 2, 0.105573, ['spa_up', 'spd_up'], 2],
  ['skill_podibaolongzhan', 2, 0.105573, ['atk_up', 'def_up'], 2],
  ['skill_chaoshenjunengbo', 2, 0.105573, ['spe_up'], 1],
  ['skill_techaoshenzhanbo', 3, 0.071682, ['spa_up', 'def_up'], 1],
] as const)('%s 按连击次数换算每击概率，命中可重复升降级', async (id, hits, threshold, stages, rolls) => {
  for (const success of [false, true]) {
    const { actor, target, battle, cast } = await officialFixture(base, [id])
    actor.currentRage = 100
    const use = cast(0)
    use.setSureHit()
    use.setSureNoCrit()
    const draw = vi.spyOn(battle, 'random').mockReturnValue(threshold + (success ? -0.000001 : 0.000001))
    expect(battle.phaseManager.run(new SkillPhase(use)).success).toBe(true)
    expect(use.landedHitCount).toBe(hits)
    expect(draw).toHaveBeenCalledTimes(hits * (1 + rolls))
    for (const stage of stages) {
      const recipient = stage.endsWith('_up') ? actor : target
      const mark = recipient.marks.find(entry => entry.baseId === `stat_stage_${stage}`)
      expect(mark?.stack ?? 0).toBe(success ? hits : 0)
    }
  }
})

it.each(multihitFormats)('发丝连射加一击后按四击分摊，合并时保留15% $recipe.id', async ({ recipe, combined }) => {
  const { actor, target, battle, cast, giveMark } = await officialFixture(recipe, ['skill_fasilianshe'])
  actor.currentRage = 100
  giveMark(actor, 'mark_lianji')
  const use = cast(0)
  use.setSureNoCrit()
  use.accuracy = 50
  const random = vi.spyOn(battle, 'random').mockReturnValue(0.05)
  if (!combined) random.mockReturnValueOnce(0.9)
  expect(battle.phaseManager.run(new SkillPhase(use)).success).toBe(true)
  expect(use.multihitResult).toBe(4)
  expect(use.landedHitCount).toBe(combined ? 1 : 3)
  expect(random).toHaveBeenCalledTimes(combined ? 3 : 10)
  expect(target.marks.some(mark => mark.baseId === 'stat_stage_atk_down')).toBe(combined)
})

it.each([
  ['skill_erliandingquan', 2, 0.2],
  ['skill_sanliandingquan', 3, 0.3],
  ['skill_wuliandingquan', 5, 0.5],
  ['skill_shiliandingquan', 10, 0.75],
] as const)('%s 每击10%降防，合并时只按原概率判定一次', async (id, hits, combinedRate) => {
  for (const { recipe, combined } of multihitFormats) {
    const { actor, target, battle, cast } = await officialFixture(recipe, [id])
    const threshold = combined ? combinedRate : 0.1
    const random = vi.spyOn(battle, 'random')
    for (const draw of [threshold, threshold - 0.001]) {
      actor.currentRage = 100
      target.currentHp = target.stat.maxHp
      const use = cast(0)
      use.setSureHit()
      use.setSureNoCrit()
      random.mockClear().mockReturnValue(draw)
      expect(battle.phaseManager.run(new SkillPhase(use)).success).toBe(true)
      expect(use.landedHitCount).toBe(combined ? 1 : hits)
      expect(random).toHaveBeenCalledTimes(2 * use.landedHitCount)
      const stage = target.marks.find(mark => mark.baseId === 'stat_stage_def_down')
      expect(stage?.stack ?? 0).toBe(draw === threshold ? 0 : Math.min(use.landedHitCount, 6))
    }
  }
})

it.each([
  [2, 0.0513, true],
  [2, 0.0514, false],
  [3, 0.0345, true],
  [3, 0.0346, false],
] as const)('灵魂沉寂判定为 %i 击时按每击概率判定沉默 %f', async (hits, draw, expected) => {
  const { actor, target, battle, cast } = await officialFixture(base, ['skill_linghunchenji'])
  actor.currentRage = 100
  const use = cast(0)
  use.multihit = hits
  use.setSureHit()
  use.setSureNoCrit()
  vi.spyOn(battle, 'random').mockReturnValue(draw)
  expect(battle.phaseManager.run(new SkillPhase(use)).success).toBe(true)
  expect(target.marks.some(mark => mark.baseId === 'mark_chenmo')).toBe(expected)
})

it.each([0.2062, 0.2064])('电闪雷鸣对已麻痹目标按三击分摊昏迷概率 %f', async draw => {
  const { actor, target, battle, cast, giveMark } = await officialFixture(base, ['skill_dianshanleiming'])
  giveMark(target, 'mark_mabi')
  actor.currentRage = 100
  const use = cast(0)
  use.setSureNoCrit()
  vi.spyOn(battle, 'random').mockReturnValue(draw)
  expect(battle.phaseManager.run(new SkillPhase(use)).success).toBe(true)
  expect(target.marks.some(mark => mark.baseId === 'mark_hunmi')).toBe(draw === 0.2062)
})

it.each(multihitFormats)(
  'counts the extra hit from 连击 before resolving 腐蚀连击 in $recipe.id',
  async ({ recipe, combined }) => {
    const { actor, battle, cast, giveMark } = await officialFixture(recipe, ['skill_fushilianji'])
    actor.currentRage = 100
    for (const count of [2, 3]) {
      if (count === 3) giveMark(actor, 'mark_lianji')
      const use = cast(0)
      use.multihit = 2
      use.setSureHit(1)
      battle.phaseManager.run(new SkillPhase(use))
      expect(use.multihitResult).toBe(count)
      expect(use.power).toBe(combined ? 35 * count : 35)
      const hits = use.damageSummary!.hits
      expect(hits).toHaveLength(combined ? 1 : count)
      for (const hit of hits) {
        expect(hit.origin.hitCount).toBe(count)
        expect(hit.modifiedDamage - hit.originalDamage).toBe(count === 2 ? 0 : combined ? 70 : 25)
      }
      expect(actor.marks.some(mark => mark.baseId === 'mark_lianji')).toBe(false)
    }
  },
)
