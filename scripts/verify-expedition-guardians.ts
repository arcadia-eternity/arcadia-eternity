import assert from 'node:assert/strict'
import {
  Category,
  BattleMessageType,
  EffectTrigger,
  IgnoreStageStrategy,
  StatTypeWithoutHp,
  individualValueSpread,
} from '@arcadia-eternity/const'
import { addStatStage, EffectContext } from '@arcadia-eternity/battle/engine'
import { LocalBattleSystem, createHostBattle } from '@arcadia-eternity/battle/host'
import type { SandboxContent } from '@arcadia-eternity/battle/sandbox/effects'
import {
  battleInput,
  bossStatus,
  createMember,
  journeyBattleInput,
  launch,
  observeBattle,
  roadWindow,
  standardCampaign,
  starterOptions,
  type ExpeditionContent,
  type Journey,
} from '../packages/expedition/src'
import { guardian, guardianTraits, guardianBoss, guardianWarning } from '../packages/expedition/src/standard/guardians'
import { regionalTrial } from '../packages/expedition/src/world/regionalTrial'
import { exits, firstTrialChapter, schedule } from '../packages/expedition/src/world/schedule'

import { fieldNotice, guardianBreak, recentlyFrozen } from '../packs/expedition-assets/src/standard/guardianBreaks'
import { awakening, finalePlan, liberation } from '../packs/expedition-assets/src/standard/finale'
const parasite = 'southern-soul-beasts-community:mark_shifuchong'
const north = 'northern-spirit-beasts-community:mark_'

// Follow the seeded clue and accept the invitation before staging the test team.
function scenario(content: ExpeditionContent, region: string, evolved = false) {
  const world = content.world!
  const campaign = standardCampaign(content, 'guardian')
  const first = starterOptions(content, campaign.profile, 'xiuxiu').choice
  for (let n = 0; n < 512; n++) {
    const seed = 'guardian-' + n
    const path: string[] = []
    for (let i = 0; i < 6; i++) {
      const next = exits(world, seed, path)
      const choices = i < firstTrialChapter ? next.filter(key => key !== region) : next
      if (!choices.length) break
      path.push(choices.includes(region) ? region : choices[n % choices.length])
      if (path[i] !== region) continue
      const c = launch(content, campaign, seed, [first])
      const trialPlan = regionalTrial(content, c.run, path)?.plan
      if (!trialPlan) break
      const clue = roadWindow(content, { ...c, run: { ...c.run, path, wins: trialPlan.at, trialPlan } })
      assert.equal(clue.event?.id, 'trace-' + region)
      clue.actions.execute(clue.choose('track'))
      const booked = clue.actions.checkpoint.state
      assert.equal(booked.run.trialBooking?.stages[0].at, trialPlan.battle)
      // The intervening encounter consumes next-battle rage bonuses and costs.
      const arrival = roadWindow(content, {
        ...booked,
        run: {
          ...booked.run,
          wins: trialPlan.battle,
          modifiers: { ...booked.run.modifiers, rally: undefined, fatigue: undefined },
        },
      })
      arrival.actions.execute(arrival.choose('accept'))
      const battle = arrival.actions.checkpoint.state
      const { run } = battle
      assert(run.phase.kind === 'battle')
      const species = world.region(region).trial!.species
      const foe = run.phase.encounter.enemies[0]
      assert.equal(foe.species, species)
      assert(guardianWarning(species))
      const partner = createMember(content, seed + 'switch', {
        species: 'pet_dilan',
        name: '迪兰',
        skills: ['skill_paida'],
        level: 100,
        nature: 'Hardy',
        ivs: individualValueSpread(31),
      })
      const lead = evolved
        ? createMember(content, seed + 'lead', {
            species: 'pet_xiuluosi',
            name: '休罗斯',
            skills: ['skill_qili', 'skill_lizhua'],
            level: 100,
            nature: 'Hardy',
            ivs: individualValueSpread(31),
          })
        : { ...run.team[0], level: 100, skills: ['skill_qili', 'skill_lizhua'] }
      run.team = [lead, partner]
      run.lead = lead.id
      const companion = createMember(content, seed + 'partner', {
        name: foe.name,
        species: foe.species,
        level: foe.level,
        skills: foe.skills,
        nature: foe.nature,
        ivs: foe.ivs,
      })
      run.team.push(companion)
      const original = structuredClone(battle)
      const input = journeyBattleInput(content, battle)
      assert.deepEqual(battle, original)
      assert.equal(input.actions, undefined)
      const divisions = guardianBoss(species)!.divisions
      assert.equal(input.options?.opening?.pets?.[foe.id]?.life?.divisions, divisions)
      assert.equal(input.options?.opening?.players?.[Object.keys(input.controllers!)[0]]?.rage, 20)
      assert.equal(Object.values(input.controllers!)[0], [guardian, species, 105].join('/'))
      assert(!input.options?.opening?.pets?.[companion.id]?.marks?.some(m => m.baseId === guardian))
      const marks = input.options?.opening?.pets?.[foe.id]?.marks ?? []
      assert.equal(
        marks.filter(m => guardianTraits.some(id => id === m.baseId)).length,
        ['fly', 'wind'].includes(region) ? 0 : 1,
      )
      assert(
        !input.options?.opening?.pets?.[companion.id]?.marks?.some(m => guardianTraits.some(id => id === m.baseId)),
      )
      assert.deepEqual(companion.skills, foe.skills)
      assert.equal(companion.ability, content.index.getSpecies(foe.species).ability[0])
      return { input, foe, run: battle.run, campaign: battle }
    }
  }
  throw Error('Missing invitation ' + region)
}

export async function verifyGuardians(host: SandboxContent, content: ExpeditionContent) {
  const cases = content.world!.spec.regions.filter(r => r.trial && guardianBoss(r.trial.species))
  assert.equal(cases.length, 11)
  for (const { id: region } of cases) {
    const { input, foe, run, campaign } = scenario(content, region)
    await verifyJointPlan(host, content, campaign, guardian)
    const opening = input.options!.opening!
    const opponent = Object.keys(input.controllers!)[0]
    const [player] = Object.keys(opening.players!)
    const openings: Array<[1 | 2, number, number?]> = [
      [1, 20],
      [2, 45],
      [1, 100],
    ]
    if (region === 'water') openings.push([2, 100])
    if (foe.species.endsWith(':pet_huanlingshou')) openings.push([1, 100, 100])
    if (foe.species.endsWith(':pet_yuanhunshou')) openings.push([1, 45, 1], [1, 45, 4])
    for (const [phase, rage, stacks] of openings) {
      host.beginSession()
      const start = () => {
        // Full-rage rotation is tested outside cheap guaranteed knockout range.
        const challenger = structuredClone(input.players[0])
        assert(challenger && typeof challenger === 'object' && 'team' in challenger && Array.isArray(challenger.team))
        if (rage === 100 || (region === 'psychic' && stacks)) challenger.team[0].maxHp = 5000
        const battle = createHostBattle(host.content, {
          ...input,
          players: [challenger, input.players[1]],
          options: {
            ...input.options,
            // The detonation check needs a landed split, independent of the route seed.
            ...(region === 'bug' && phase === 2 && { rngSeed: 'parasite-split-hit' }),
            opening: {
              players: {
                ...opening.players,
                [player]: { ...opening.players![player], rage: 100 },
                [opponent]: { rage },
              },
              pets: {
                ...opening.pets,
                [run.lead]: { marks: phase === 2 && region === 'bug' ? [{ baseId: parasite, stack: 2 }] : [] },
                [foe.id]: {
                  hp: region === 'water' && phase === 2 && rage === 100 ? 1 : { ratio: phase === 1 ? 1 : 0.45 },
                  marks: [
                    ...opening.pets![foe.id].marks!,
                    ...(stacks
                      ? [
                          {
                            baseId:
                              rage === 100 ? north + 'chucunnuqi' : 'southern-soul-beasts-community:mark_fuhelichang',
                            stack: stacks,
                          },
                        ]
                      : []),
                    ...(phase === 2 && region === 'fly'
                      ? [{ baseId: north + 'shengkong', stack: 2 }, { baseId: north + 'tengfei' }]
                      : []),
                  ],
                },
              },
            },
          },
        })
        return new LocalBattleSystem(battle, host.content)
      }
      let system = start()
      const state = () => system.getState(undefined, true)
      const active = async (i: number) => {
        const side = (await state()).players[i]
        return side.team!.find(p => p.id === side.activePet)!
      }
      const view = async () => {
        await system.waitForPendingDecision()
        const current = await state()
        const status = bossStatus(run, await active(1), current.currentTurn)
        assert(status, region + ' phase ' + phase)
        assert.equal(status.phase, phase, region)
        assert(status.field)
        assert.equal(status.segments, guardianBoss(foe.species)!.divisions)
        assert.equal(!!status.trait, !['fly', 'wind'].includes(region))
        assert.match(status.title, status.trait ? /^(坚守|追势|蓄谋) · / : /俯冲踩踏|瞳神/)
        const conditional = /坚守/.test(status.title)
        if (status.trait) assert.equal(status.trait.active, !conditional || phase === 2)
        if (conditional) assert.match(status.title, phase === 1 ? /50%/ : /已生效/)
        assert(!('intent' in status) && !('skill' in status), region + ' exposed its selection')
        return status
      }
      const act = async (switchOut = false) => {
        const lead = await active(0)
        const moves = lead.skills!
        const move = lead.id === run.lead ? 'skill_qili' : 'skill_paida'
        const pending = await system.waitForPendingDecision()
        const a = pending.selections[0].find(a =>
          switchOut
            ? a.type === 'switch-pet'
            : a.type === 'use-skill' && moves.some(s => s.id === a.skill && s.baseId === move),
        )
        assert(a, 'Missing action for ' + region)
        await view()
        const enemy = await active(1)
        const mark = enemy.marks.find(m => m.baseId === guardian)!
        const expected = guardianBoss(foe.species)!.plannedSkill(mark.stack)
        const selected = enemy.skills!.find(skill => skill.baseId === expected)
        assert(selected)
        const actions: string[] = []
        const costs: number[] = []
        const off = system.BattleEvent(e => {
          if (e.type === BattleMessageType.SkillUse && e.data.user === foe.id) {
            actions.push(e.data.baseSkill)
            costs.push(e.data.rage)
          }
        })
        try {
          await system.submitAction(a)
          await system.waitForPendingDecision()
          assert.deepEqual(costs, [selected.rage], region + ' skill cost')
          assert.deepEqual(actions, [expected], region + ' phase ' + phase)
        } finally {
          off()
        }
      }
      try {
        await system.ready()
        const before = await view()
        const decision = (await active(1)).marks.find(m => m.baseId === guardian)!.stack
        const snapshot = await system.createRuntimeSnapshot()
        await system.cleanup()
        system = start()
        await system.restoreRuntimeSnapshot(snapshot)
        await system.ready()
        assert.deepEqual(await view(), before)
        const enemy = await active(1)
        assert.equal(enemy.marks.find(m => m.baseId === guardian)!.stack, decision)
        assert.equal(enemy.level, 105)
        assert.equal(
          enemy.maxHp,
          guardianBoss(foe.species)!.fighter(content.index.getSpecies(foe.species).baseStats.hp, 105, run.path!.length)
            .maxHp,
        )
        const finishers = enemy.skills!.filter(s => s.category === Category.Climax)
        assert.equal(finishers.length, 2)
        const mark = enemy.marks.find(m => m.baseId === guardian)!
        const move = guardianBoss(foe.species)!.plannedSkill(mark.stack)
        assert(move)
        if (rage === 100 && region === 'water')
          assert.equal(move, 'northern-spirit-beasts-community:skill_' + (phase === 1 ? 'xueyi' : 'shenmai'))
        else if (rage === 100) {
          assert(
            finishers.some(skill => skill.baseId === move),
            region + ' full rage: ' + move,
          )
          if (foe.species.endsWith(':pet_huanlingshou'))
            assert(move.endsWith(stacks ? 'skill_fenhuotianqu' : 'skill_shenhuan'), move)
        }
        if (stacks && rage === 45) assert(move.endsWith(stacks === 1 ? 'skill_cichangli' : 'skill_dianchangli'), move)
        if (region === 'shadow' && rage < 100) {
          assert.equal(move, 'expedition-phantom:skill_gouhunlueduo')
          assert(!enemy.marks.some(m => m.baseId === 'expedition-phantom:mark_yinggou'))
        }
        if (phase === 2 && region === 'bug') assert(move.endsWith('skill_shichongfenlie'))
        if (phase === 2 && region === 'fly') assert(move.endsWith('skill_fuchongcaita'))
        await act()
        if (phase === 2) {
          // Resolve a knockout before checking the next decision.
          if ((await active(0)).currentHp === 0) {
            const replacement = (await system.waitForPendingDecision()).selections[0].find(a => a.type === 'switch-pet')
            assert(replacement, region + ' missing replacement')
            await system.submitAction(replacement)
            await system.waitForPendingDecision()
            assert.notEqual((await active(0)).id, run.lead)
          }
          const after = await view()
          if (region === 'grass') {
            const pet = await active(1)
            assert(pet.currentHp > pet.maxHp / 2, 'Restored HP must not rewind the trial')
            assert.equal(after.trait?.active, true)
          }
          if (region === 'fly')
            assert(
              !(await active(1)).marks.some(m => m.baseId === north + 'shengkong' || m.baseId === north + 'tengfei'),
            )
          if (region === 'bug') assert.equal((await active(0)).marks.find(m => m.baseId === parasite)?.stack, 5)
          await act(region === 'bug')
          if (region === 'water' && rage === 100) {
            const pet = await active(1)
            assert.equal(pet.currentHp, 1)
            assert(pet.marks.some(m => m.baseId === 'mark_mianyiyichang'))
          }
          if (region === 'bug') {
            const replacement = await active(0)
            assert.notEqual(replacement.id, run.lead)
            assert.equal(replacement.currentHp, replacement.maxHp, 'Detonation must resolve against the new target')
          }
        }
      } finally {
        await system.cleanup()
      }
    }
  }
  await verifyShadow(host, content)
  await verifyCrossing(host, content)
  await verifyAdaptiveChoices(host, content)
  await verifyChains(host, content)
  console.log('Verified guardian moves, native costs, phases and restored decision windows', cases.length)
}

async function verifyShadow(host: SandboxContent, content: ExpeditionContent) {
  const hooks = 'expedition-phantom:mark_yinggou'
  const pursuit = 'expedition-phantom:mark_anyingzhuizong'
  for (const [name, count, layers, expected, boost, playerRage = 20] of [
    ['anyingbianta', 0, 0, 0, 0],
    ['anyingzhuizong', 5, 0, 5, 1],
    // Same two stages and four hooks. Only the challenger's rage changes.
    ['anyingzhuizong', 4, 0, 4, 2, 20],
    ['jingxianghongmo', 4, 0, 0, 2, 80],
    ['shenanqixing', 6, 5, 0, 0],
    ['shenanqixing', 7, 0, 0, 4],
    ['jingxianghongmo', 6, 6, 2, 4],
    ['anyingzhimao', 6, 5, 5, 4],
    ['shenying', 0, 0, 0, 0],
  ] as const) {
    const { input, foe } = scenario(content, 'shadow', true)
    const trial = guardianBoss(foe.species)!
    const side = input.players[0]
    assert(side && typeof side === 'object' && 'team' in side && Array.isArray(side.team))
    assert('id' in side && typeof side.id === 'string')
    side.team[0].maxHp = 5000
    const opening = input.options!.opening!
    const finisher = name === 'anyingzhimao' || name === 'shenying'
    const opponent = Object.keys(input.controllers!)[0]
    const battleInput = {
      ...input,
      options: {
        ...input.options,
        opening: {
          players: {
            ...opening.players,
            [side.id]: { ...opening.players![side.id], rage: playerRage },
            [opponent]: { rage: finisher ? 100 : name === 'anyingbianta' ? 5 : 45 },
          },
          pets: {
            ...opening.pets,
            [foe.id]: {
              ...opening.pets![foe.id],
              hp: { ratio: name === 'anyingzhimao' ? 0.4 : 1 },
              marks: [
                ...opening.pets![foe.id].marks!,
                ...(count ? [{ baseId: hooks, stack: count }] : []),
                ...(layers ? [{ baseId: pursuit, stack: layers }] : []),
              ],
            },
          },
        },
      },
    }
    host.beginSession()
    const start = () => {
      const battle = createHostBattle(host.content, battleInput)
      battle.registerListener(e => {
        if (!boost || e.type !== BattleMessageType.BattleStart) return
        const pet = battle.playerA.activePet
        const ctx = new EffectContext(battle, EffectTrigger.OnBattleStart, pet.skills[0])
        addStatStage(ctx, pet, StatTypeWithoutHp.atk, boost)
      })
      return new LocalBattleSystem(battle, host.content)
    }
    let system = start()
    try {
      const view = async () => {
        await system.waitForPendingDecision()
        const state = await system.getState(undefined, true)
        const [player, rival] = state.players
        const pet = rival.team!.find(p => p.id === foe.id)!
        const target = player.team!.find(p => p.id === player.activePet)!
        const plan = pet.marks.find(m => m.baseId === guardian)!.stack
        return { pet, target, skill: trial.plannedSkill(plan) }
      }
      await system.ready()
      const before = await view()
      assert.equal(before.pet.skills!.length, 10)
      assert(before.pet.marks.some(m => m.baseId === 'expedition-phantom:mark_jianlingyu'))
      assert.equal(
        before.pet.marks.some(m => m.baseId === 'expedition-phantom:mark_dark_guard'),
        name === 'anyingzhimao',
      )
      assert.equal(before.skill, 'expedition-phantom:skill_' + name)
      const snapshot = await system.createRuntimeSnapshot()
      await system.cleanup()
      system = start()
      await system.restoreRuntimeSnapshot(snapshot)
      await system.ready()
      assert.equal((await view()).skill, before.skill)
      const hits: number[] = []
      const casts: string[] = []
      system.BattleEvent(e => {
        if (e.type === BattleMessageType.SkillUse && e.data.user === foe.id) casts.push(e.data.baseSkill)
        if (e.type === BattleMessageType.SkillUseEnd && e.data.user === foe.id) hits.push(e.data.landedHitCount ?? 0)
      })
      const action = (await system.waitForPendingDecision()).selections[0].find(a =>
        name === 'anyingzhuizong'
          ? a.type === 'switch-pet'
          : a.type === 'use-skill' && before.target.skills!.some(s => s.id === a.skill && s.baseId === 'skill_qili'),
      )
      assert(action)
      await system.submitAction(action)
      const after = await view()
      assert.deepEqual(casts, [before.skill])
      assert.equal(after.pet.marks.find(m => m.baseId === pursuit)?.stack ?? 0, expected, name)
      if (name === 'anyingzhuizong') {
        assert.notEqual(after.target.id, before.target.id)
        assert.equal(after.skill, 'expedition-phantom:skill_shenanqixing')
      }
      if (name === 'jingxianghongmo') {
        assert.equal(after.pet.marks.find(m => m.baseId === hooks)?.stack ?? 0, count - 4)
        assert((after.pet.marks.find(m => m.baseId === 'stat_stage_spa_up')?.stack ?? 0) >= boost)
        assert.notEqual(after.skill, before.skill)
      }
      if (name === 'shenanqixing') {
        assert.deepEqual(hits, [count])
        assert(!after.pet.marks.some(m => m.baseId === hooks))
      }
    } finally {
      await system.cleanup()
      host.endSession()
    }
  }
}

// Repeat the same knockout with two different player choices. The plan must
// already exist before either is submitted and remain unchanged through reveal.
async function verifyJointPlan(
  host: SandboxContent,
  content: ExpeditionContent,
  journey: Journey,
  key: typeof guardian | typeof awakening | typeof liberation,
) {
  const team = [
    ['pet_xiuxiu', 'skill_qili'],
    ['pet_dilan', 'skill_paida'],
    ['pet_laao', 'skill_zhongzibaodan'],
  ].map(([species, skill], i) =>
    createMember(content, 'joint-' + i, {
      species,
      name: species,
      level: 100,
      nature: 'Hardy',
      ivs: individualValueSpread(24),
      skills: [skill],
    }),
  )
  const run = { ...journey.run, team, lead: team[0].id }
  assert(run.phase.kind === 'battle')
  const foe = run.phase.encounter.enemies[0]
  const input = journeyBattleInput(content, { ...journey, run })
  const opening = input.options!.opening!
  opening.pets![run.lead].hp = 1
  opening.players![Object.keys(input.controllers!)[0]].rage = 100
  if (key === awakening) opening.pets![foe.id].hp = { ratio: 0.5 }
  let expected: string | undefined
  for (const reserve of team.slice(1)) {
    host.beginSession()
    const battle = createHostBattle(host.content, {
      ...input,
      options: { ...input.options, simultaneousSwitchSkills: true },
    })
    const system = new LocalBattleSystem(battle, host.content)
    const boss = battle.playerB.activePet
    const planned = () => {
      const stack = boss.marks.find(m => m.baseId === key)!.stack
      return key === guardian ? guardianBoss(foe.species)!.plannedSkill(stack) : finalePlan(key, stack).skill
    }
    const casts: string[] = []
    battle.registerListener(e => {
      if (e.type === BattleMessageType.SkillUse && e.data.user === boss.id) {
        assert.equal(e.data.baseSkill, planned(), foe.species)
        casts.push(e.data.baseSkill)
      }
    })
    try {
      await system.ready()
      let pending = await system.waitForPendingDecision()
      while (battle.playerA.activePet.isAlive && pending.turn < 8) {
        const action = pending.selections[0].find(a => a.type === 'use-skill')
        assert(action, foe.species)
        await system.submitAction(action)
        pending = await system.waitForPendingDecision()
      }
      const locked = battle.playerB.selection
      assert(locked?.type === 'switch-skill' && locked.skill, foe.species)
      const move = battle.getSkillByID(locked.skill).baseId
      expected ??= move
      assert.equal(move, expected, foe.species)
      assert.equal(planned(), move, foe.species)
      const choice = pending.selections[0].find(a => a.type === 'switch-skill' && a.pet === reserve.id)
      assert(choice, foe.species)
      casts.length = 0
      await system.submitAction(choice)
      await system.waitForPendingDecision()
      assert.deepEqual(casts, [move], foe.species)
    } finally {
      await system.cleanup()
      host.endSession()
    }
  }
}

export async function verifyCounterplay(host: SandboxContent, content: ExpeditionContent, fixtures: Journey[]) {
  for (const [story, key] of [
    ['joseph', liberation],
    ['satan', awakening],
  ] as const) {
    const final = fixtures.find(c => c.run.story === story && c.run.wins === 59)
    assert(final)
    await verifyJointPlan(host, content, final, key)
  }
  const { atk, def, spa, spd } = StatTypeWithoutHp
  interface Setup {
    boost?: [StatTypeWithoutHp, 1 | 2 | 3 | 5]
    drop?: [StatTypeWithoutHp, -1 | -3 | -5]
    dive?: boolean
    turns?: number
    train?: boolean
    rage?: number
    bossRage?: number
  }
  // A durable challenger keeps the decision open through the setup and the payoff.
  async function play(region: string, { boost, drop, dive, turns = 1, train, rage = 30, bossRage = 55 }: Setup) {
    const journey =
      region === 'joseph' || region === 'satan'
        ? fixtures.find(c => c.run.story === region && c.run.wins === 59)
        : scenario(content, region, true).campaign
    assert(journey)
    const challenger = createMember(content, 'counterplay', {
      species: 'pet_xiuluosi',
      name: '休罗斯',
      level: 100,
      nature: 'Hardy',
      ivs: individualValueSpread(24),
      skills: [train ? 'skill_qili' : 'skill_bianfei'],
    })
    const run = { ...journey.run, team: [challenger], lead: challenger.id }
    assert(run.phase.kind === 'battle')
    const foe = run.phase.encounter.enemies[0]
    const input = journeyBattleInput(content, { ...journey, run })
    const [side] = input.players
    assert(side && typeof side === 'object' && 'team' in side && Array.isArray(side.team))
    assert('id' in side && typeof side.id === 'string')
    side.team[0].maxHp = 4000
    const opening = input.options!.opening!
    const enemy = opening.pets![foe.id]
    // Leave enough HP for Blood Sacrifice to avoid the automatic quarter-bar defense boost.
    enemy.hp = { ratio: region === 'joseph' ? 0.5 : region === 'bug' ? 0.88 : 0.8 }
    if (dive) enemy.marks!.push({ baseId: north + 'tengfei' }, { baseId: north + 'shengkong', stack: 3 })
    opening.players![side.id].rage = rage
    opening.players![Object.keys(input.controllers!)[0]].rage = bossRage
    host.beginSession()
    const battle = createHostBattle(host.content, input)
    const casts: string[] = []
    battle.registerListener(e => {
      if (e.type === BattleMessageType.BattleStart) {
        const lead = battle.playerA.activePet
        const ctx = new EffectContext(battle, EffectTrigger.OnBattleStart, lead.skills[0])
        if (boost) addStatStage(ctx, lead, boost[0], boost[1])
        if (drop) addStatStage(ctx, battle.playerB.activePet, drop[0], drop[1])
      }
      if (e.type === BattleMessageType.SkillUse && e.data.user === foe.id)
        casts.push(e.data.baseSkill.split('_').at(-1)!)
    })
    const system = new LocalBattleSystem(battle, host.content)
    try {
      await system.ready()
      const stacks = (pet: typeof battle.playerA.activePet) =>
        new Map<string, number>(pet.marks.filter(m => m.isActive && !m.isSuppressed).map(m => [m.baseId, m.stack]))
      const log = []
      for (let i = 0; i < turns; i++) {
        const pending = await system.waitForPendingDecision()
        const action = pending.selections[0].find(a => a.type === 'use-skill')
        assert(action)
        await system.submitAction(action)
        await system.waitForPendingDecision()
        log.push({ player: stacks(battle.playerA.activePet), boss: stacks(battle.playerB.activePet) })
      }
      return { casts, log }
    } finally {
      await system.cleanup()
      host.endSession()
    }
  }

  const joseph = await play('joseph', { train: true, turns: 8 })
  const first = joseph.casts.indexOf('qingtianxiuluo')
  assert(first >= 3 && joseph.casts.slice(0, first).includes('baolihuangquan'), joseph.casts.join(' '))
  assert(!joseph.casts.slice(first + 1, first + 3).includes('qingtianxiuluo'))

  const sand = await play('sand', { boost: [spa, 1], drop: [atk, -3], turns: 2, train: true })
  assert.deepEqual(sand.casts, ['shabaotunshi', 'baolishaquan'])
  assert(!sand.log[0].boss.has('stat_stage_atk_down'))
  assert.equal(sand.log[0].boss.get(north + 'shabaotunshi'), 3)
  assert(!sand.log[1].boss.has(north + 'shabaotunshi'))
  for (const dive of [false, true]) {
    const { casts, log } = await play('fly', { boost: [spa, 3], drop: [atk, -3], dive, train: true })
    if (dive) {
      assert.equal(casts[0], 'fuchongcaita')
      assert(!log[0].boss.has(north + 'shengkong'))
    } else {
      assert.equal(casts[0], 'caihongxili')
      assert(!log[0].boss.has('stat_stage_atk_down'))
      assert(!log[0].player.has('stat_stage_spa_up'))
    }
  }

  // Test the actual effect on stages as well as the choice. A single drop
  // leaves the opening intact even when the response is affordable.
  for (const [region, opener, response] of [
    ['sand', 'lingzhaofazhou', 'shabaotunshi'],
    ['fly', 'kongzhizhuzai', 'caihongxili'],
    ['grass', 'shengmingtongdao', 'chunjingzhiye'],
    ['fire', 'huankonghuo', 'shiyanlian'],
    ['ground', 'nuyi', 'lingyuejinghua'],
    ['ice', 'qinlingjuexing', 'qinlingzhixi'],
    ['bug', 'xuejichong', 'tunshifuchong'],
    ['satan', 'mingzhiyinian', 'shenyuanchanhui'],
  ]) {
    // Ice and Satan boost attack on their own, so observe a defense drop.
    const stat = ['bug', 'ice', 'satan'].includes(region) ? def : atk
    const small = await play(region, { boost: [spa, 1], drop: [stat, -1] })
    assert.equal(small.casts[0], opener, region)
    assert(small.log[0].boss.has('stat_stage_' + stat + '_down'), region)
    if (region === 'sand' || region === 'fly') continue
    const heavy = await play(region, { drop: [stat, -5] })
    assert.equal(heavy.casts[0], response, region)
    const { boss, player } = heavy.log[0]
    if (region === 'bug') {
      assert.equal(boss.get('stat_stage_def_down'), 4)
      assert.equal(boss.get('stat_stage_spd_up'), 1)
    } else {
      assert(!boss.has('stat_stage_' + stat + '_down'), region)
      if (region === 'satan') assert.equal(player.get('stat_stage_def_down'), 5)
    }
  }

  // At the same +2, high rage can make a response worth breaking the opening.
  for (const [region, stat, response] of [
    ['water', atk, 'xuemaixijing'],
    ['wind', atk, 'jingfengjuan'],
    ['psychic', def, 'yinianquan'],
    ['psychic', spd, 'yiniandan'],
  ] as const) {
    const turns = region === 'water' ? 2 : 1
    for (const [boost, rage] of [
      [1, 85],
      [2, 30],
      [2, 85],
    ] as const) {
      const { casts, log } = await play(region, { boost: [stat, boost], rage, turns })
      const { boss, player } = log[turns - 1]
      const key = 'stat_stage_' + stat + '_up'
      if (boost === 2 && rage === 85) {
        assert.equal(casts[turns - 1], response, region)
        assert(!player.has(key), region)
        if (region === 'psychic') assert.equal(boss.get(key), boost)
      } else {
        assert(!casts.includes(response), region)
        assert.equal(player.get(key), boost, region)
      }
    }
  }
  const water = await play('water', { train: true, turns: 6 })
  assert.deepEqual(water.casts.slice(0, 3), ['xueyi', 'xueyong', 'penyong'])
  assert(water.casts.filter(id => id === 'xuemaixijing').length <= 1, water.casts.join(' '))
  const wind = await play('wind', { train: true, turns: 3 })
  assert.deepEqual(wind.casts, ['qiangjingxi', 'niliufeng', 'shunshiqiangxi'])
  const fire = await play('fire', { drop: [def, -3], bossRage: 100, turns: 2 })
  assert.deepEqual(fire.casts, ['shenhuan', 'shiyanlian'])
  assert(!fire.log[1].boss.has('stat_stage_def_down'))
  const field = await play('psychic', { boost: [atk, 5] })
  assert.equal(field.casts[0], 'niuqulichang')
  assert.equal(field.log[0].player.get('stat_stage_atk_up'), 5)
  assert(field.log[0].player.has('southern-soul-beasts-community:mark_niuqulichang'))
  const satan = await play('satan', { train: true, turns: 8 })
  const envy = satan.casts.indexOf('dujizhiyi')
  assert(envy >= 0 && envy < 6, satan.casts.join(' '))
  assert(!satan.casts.slice(envy + 1, envy + 3).includes('dujizhiyi'))
}

// Exercise a real crossing, not just the half-health openings above. A lethal
// hit on the same rules must go directly to recruitment without a free action.
async function verifyCrossing(host: SandboxContent, content: ExpeditionContent) {
  for (const lethal of [false, true]) {
    host.beginSession()
    const { input, foe, run, campaign } = scenario(content, lethal ? 'grass' : 'wind', true)
    const opening = input.options!.opening!
    // Keep the challenger alive through the crossing and the next turn.
    const [challenger] = input.players
    if (!lethal) {
      assert(challenger && typeof challenger === 'object' && 'team' in challenger && Array.isArray(challenger.team))
      challenger.team[0].maxHp = 5000
    }
    const battle = createHostBattle(host.content, {
      ...input,
      options: {
        ...input.options,
        opening: {
          ...opening,
          pets: { ...opening.pets, [foe.id]: { ...opening.pets![foe.id], hp: lethal ? 1 : { ratio: 0.51 } } },
        },
      },
    })
    const system = new LocalBattleSystem(battle, host.content)
    const observer = observeBattle(content, run, system)
    try {
      await system.ready()
      const pending = await system.waitForPendingDecision()
      const move = pending.selections[0].find(
        a => a.type === 'use-skill' && battle.getSkillByID(a.skill).baseId === 'skill_lizhua',
      )
      assert(move)
      const side = battle.playerB
      const show = () => bossStatus(run, side.activePet.toMessage(side.id, true), battle.currentTurn)
      assert.equal(show()?.phase, lethal ? 2 : 1)
      const attacks: string[] = []
      const damageHp: number[] = []
      let restored = 0
      const off = system.BattleEvent(e => {
        if (e.type === BattleMessageType.Damage && e.data.target === foe.id) damageHp.push(e.data.currentHp)
        if (damageHp.length && e.type === BattleMessageType.Heal && e.data.target === foe.id)
          restored += e.data.actualAmount ?? e.data.amount
        if (e.type === BattleMessageType.SkillUse && e.data.user === foe.id) attacks.push(e.data.baseSkill)
      })
      try {
        await system.submitAction(move)
        await system.waitForPendingDecision()
        if (lethal) {
          assert.equal(side.activePet.currentHp, 0)
          assert.deepEqual(attacks, [])
          const result = await observer.settle(campaign)
          const phase = result.campaign.run.phase
          assert(phase.kind === 'recruit')
          assert.equal(phase.attempt, 0)
          const level = schedule(content.world!, run, run.path!)[0].level
          assert.deepEqual(phase.target, { ...foe, level })
        } else {
          const normal = attacks.filter(id => /skill_(tafeng|qiangjingxi|jufengxiao|yizhao)$/.test(id))
          assert.equal(normal.length, 1, attacks.join(','))
          assert.deepEqual(
            attacks.filter(id => id !== normal[0]).map(id => id.split('skill_')[1]),
            [],
          )
          // Hurricane can heal the guardian back above half after the crossing hit.
          assert.equal(damageHp.length, 1)
          assert(damageHp[0] > 0 && damageHp[0] * 2 <= side.activePet.stat.maxHp)
          assert.equal(side.activePet.currentHp, damageHp[0] + restored)
          assert.equal(show()?.phase, 2)
          const snapshot = await system.createRuntimeSnapshot()
          const follow = async (hostSystem: LocalBattleSystem) => {
            const pending = await hostSystem.waitForPendingDecision()
            const next = pending.selections[0].find(a => a.type === 'use-skill')
            assert(next)
            const moves: string[] = []
            const stop = hostSystem.BattleEvent(e => {
              if (e.type === BattleMessageType.SkillUse && e.data.user === foe.id) moves.push(e.data.baseSkill)
            })
            try {
              await hostSystem.submitAction(next)
              await hostSystem.waitForPendingDecision()
              return moves
            } finally {
              stop()
            }
          }
          const planned = guardianBoss(foe.species)!.plannedSkill(
            side.activePet.marks.find(m => m.baseId === guardian)!.stack,
          )
          assert.match(planned, /skill_(qiangjingxi|jufengxiao|jufenglongjuan|tongshen)$/)
          const continued = await follow(system)
          assert.deepEqual(continued, [planned])
          await system.cleanup()
          host.beginSession()
          const resumed = new LocalBattleSystem(createHostBattle(host.content, input), host.content)
          try {
            await resumed.restoreRuntimeSnapshot(snapshot)
            await resumed.ready()
            assert.deepEqual(await follow(resumed), continued)
          } finally {
            await resumed.cleanup()
          }
        }
      } finally {
        off()
      }
    } finally {
      observer.dispose()
      await system.cleanup()
    }
  }
}

// Compare the same hits on either side of a decision boundary. Route selection
// must not change these rolls, and the challenger must survive the whole probe.
async function verifyAdaptiveChoices(host: SandboxContent, content: ExpeditionContent) {
  for (const [region, hp, rage] of [
    ['fly', 0.5, 20],
    ['fly', 1, 20],
    ['psychic', 1, 20],
    ['psychic', 1, 30],
  ] as const) {
    const { foe, campaign } = scenario(content, region, true)
    const boss = guardianBoss(foe.species)!
    const challenger = createMember(content, 'chain-' + region + '-pet_bingyite', {
      species: 'pet_bingyite',
      name: content.world!.name('pet_bingyite'),
      level: 100,
      nature: 'Hardy',
      ivs: individualValueSpread(20),
      skills: ['skill_lizhua', 'skill_qili'],
    })
    const run = { ...campaign.run, team: [{ ...challenger, hp }], lead: challenger.id }
    host.beginSession()
    const input = journeyBattleInput(content, { ...campaign, run })
    const side = input.players[0]
    assert(side && typeof side === 'object' && 'team' in side && Array.isArray(side.team))
    side.team[0].maxHp = 5000
    const rival = Object.keys(input.controllers!)[0]
    const opening = input.options!.opening!
    const battle = createHostBattle(host.content, {
      ...input,
      options: {
        ...input.options,
        rngSeed: region === 'fly' ? 'wing-ascent' : 'psychic-field',
        opening: { ...opening, players: { ...opening.players, [rival]: { rage } } },
      },
    })
    const system = new LocalBattleSystem(battle, host.content)
    const casts: string[] = []
    const applied = new Set<string>()
    const off = system.BattleEvent(e => {
      if (e.type === BattleMessageType.SkillUse && e.data.user === foe.id) casts.push(e.data.baseSkill)
      if (e.type === BattleMessageType.MarkApply && (e.data.target === challenger.id || e.data.target === foe.id))
        applied.add(e.data.baseMarkId)
    })
    try {
      await system.ready()
      const pet = battle.playerB.activePet
      const target = battle.playerA.activePet
      const mark = (id: string) => pet.marks.find(m => m.baseId === id && m.isActive && !m.isSuppressed)
      const fieldId = 'southern-soul-beasts-community:mark_fuhelichang'
      const play = async (name: string) => {
        const pending = await system.waitForPendingDecision()
        const plan = mark(guardian)!
        const planned = boss.plannedSkill(plan.stack)
        assert.equal(
          planned,
          foe.species.split(':')[0] + ':skill_' + name,
          `${region} hp=${hp} rage=${rage} turn=${battle.currentTurn + 1}`,
        )
        const move = region === 'fly' ? 'skill_lizhua' : 'skill_qili'
        const action = pending.selections[0].find(
          a => a.type === 'use-skill' && battle.getSkillByID(a.skill).baseId === move,
        )
        assert(action)
        casts.length = 0
        await system.submitAction(action)
        await system.waitForPendingDecision()
        assert.deepEqual(casts, [planned])
        if (region === 'psychic') {
          const field = mark(fieldId)
          assert(field?.config.persistent && field.stack >= 0 && field.stack <= 4)
        }
      }
      if (region === 'fly') {
        const altitude = () => mark(north + 'shengkong')?.stack ?? 0
        await play('kongzhizhuzai')
        assert(applied.has(north + 'tengfei') && applied.has(north + 'shengkong'))
        assert(mark(north + 'tengfei'))
        assert.equal(altitude(), 1)
        await play('wucailingbo')
        assert.equal(altitude(), 2)
        assert(pet.currentHp * 2 > pet.stat.maxHp)
        assert.equal(target.currentHp * 2 <= target.stat.maxHp, hp === 0.5)
        if (target.currentHp * 2 > target.stat.maxHp) {
          await play('wucailingbo')
          assert.equal(altitude(), 3)
          assert(target.currentHp * 2 > target.stat.maxHp)
        }
        await play('fuchongcaita')
        assert(!mark(north + 'tengfei') && !mark(north + 'shengkong'))
      } else {
        assert(applied.has(fieldId))
        const strength = mark(fieldId)!.stack
        assert(strength >= 2 && strength <= 4)
        await play('dianchangli')
        assert(applied.has('mark_mabi'))
        const numb = target.marks.find(m => m.baseId === 'mark_mabi' && m.isActive)
        assert.equal(numb?.duration, strength * 2 - 1)
        assert.equal(battle.playerB.currentRage, rage + 10)
        const cost = content.index.getSkill('southern-soul-beasts-community:skill_xiangweiwenluan').rage
        assert.equal(battle.playerB.currentRage >= cost, rage === 30)
        if (battle.playerB.currentRage >= cost) {
          await play('xiangweiwenluan')
          assert(applied.has('mark_hunluan'))
        }
        await play('gaoyachang')
        assert.equal(mark('stat_stage_atk_up')?.stack, 1)
        const before = battle.playerB.currentRage
        await play('yinianquan')
        assert(battle.playerB.currentRage > before)
      }
    } finally {
      off()
      await system.cleanup()
    }
  }
}

// No forced boss actions, extra rage or preloaded combo marks. Control only the
// challenger so the complete sequence can be checked against the native events.
async function verifyChains(host: SandboxContent, content: ExpeditionContent) {
  // Preserve the hit and freeze rolls for multi-turn sequences across route changes.
  const samples = new Map([
    ['ice', { level: 66, rngSeed: '485494c2e66025c1aa52e' }],
    ['wind', { level: 96, rngSeed: '6b0b5273e545af773a330' }],
    ['bug', { level: 100, rngSeed: '1b36e2f1e2326ed26b7d0' }],
  ])
  const cases = [
    ['grass', 'shengminghongliu boduo', 'hongliu wuli'],
    ['water', 'xueyi xueyong', 'xueyi', 'pet_xiuluosi', 'break'],
    ['water', 'xueyi xueyong penyong', 'xueyi nishui'],
    ['fire', 'nuyanzhao', 'chucunnuqi', 'pet_bingyite', 'burst'],
    ['fire', 'nuyanzhao fenhuotianqu', 'chucunnuqi'],
    ['sand', 'lingzhaofazhou shabaoquan', 'fazhou'],
    ['ground', 'nuyi dizhen', 'nuyi'],
    ['ground', 'nuyi juedituxi', 'nuyi qiangliliuxie', 'pet_feiyite'],
    [
      'ice',
      'qinlingjuexing hanbingxueci qinlingzhiying qinlingdongjie hanbingjienan shenqin qinlingjuexing hanbingjienan hanbingxueci qinlingdongjie hanbingjienan shenqin qinlingdongjie hanbingjienan shenqin hanbingzhui',
      'qiangliliuxie bingdong dongshang',
      'pet_xiuluosi',
    ],
    ['wind', 'niliufeng shunshiqiangxi kuangfengchao', 'niliufeng'],
    [
      'wind',
      'niliufeng shunshiqiangxi kuangfengchao shunshiqiangxi kuangfengchao shunshiqiangxi kuangfengchao',
      'niliufeng',
      'pet_bingyite',
      'skill_lizhua',
    ],
    ['bug', 'xuejichong shichongfenlie chonghuanshajie', 'shifuchong'],
  ]
  for (const [region, chain, marks, species = 'pet_bingyite', attack] of cases) {
    const { foe, campaign } = scenario(content, region, true)
    const sample = samples.get(region)
    const lead = createMember(content, 'chain-' + region + '-' + species, {
      species,
      name: content.world!.name(species),
      level: sample?.level ?? foe.level,
      nature: 'Hardy',
      ivs: individualValueSpread(20),
      skills: ['skill_qili', attack === 'break' ? 'skill_yanggong' : 'skill_lizhua'],
    })
    const run = { ...campaign.run, team: region === 'bug' ? [lead, campaign.run.team[1]] : [lead], lead: lead.id }
    host.beginSession()
    const input = journeyBattleInput(content, { ...campaign, run })
    if (sample) input.options!.rngSeed = sample.rngSeed
    // Give the target enough HP for a full field cycle outside immediate KO range.
    if (['water', 'ice', 'bug', 'fire'].includes(region)) {
      const side = input.players[0]
      assert(side && typeof side === 'object' && 'team' in side && Array.isArray(side.team))
      side.team[0].maxHp = region === 'ice' ? 15000 : 5000
    }
    const battle = createHostBattle(host.content, input)
    const system = new LocalBattleSystem(battle, host.content)
    const applied = new Set<string>()
    const actions: string[] = []
    const hits: number[] = []
    let bloodShield = 0,
      critical = false
    const off = system.BattleEvent(e => {
      if (e.type === BattleMessageType.SkillUse && e.data.user === foe.id) actions.push(e.data.baseSkill)
      if (e.type === BattleMessageType.MarkUpdate && e.data.target === foe.id && e.data.mark.baseId === north + 'xueyi')
        bloodShield = e.data.mark.stack
      if (e.type === BattleMessageType.MarkApply) applied.add(e.data.baseMarkId.split('mark_').at(-1)!)
      if (e.type === BattleMessageType.Damage && e.data.target === lead.id) {
        hits.push(e.data.damage)
        critical ||= !!e.data.isCrit
      }
    })
    try {
      await system.ready()
      for (const name of chain.split(' ')) {
        const pending = await system.waitForPendingDecision()
        const pet = battle.playerB.activePet
        const plan = pet.marks.find(m => m.baseId === guardian)!
        const expected = guardianBoss(foe.species)!.plannedSkill(plan.stack)
        assert(expected?.endsWith('skill_' + name), region + ' expected ' + name + ', got ' + expected)
        // Isolate a first, nonlethal shield break before the guardian acts.
        const breaking = attack === 'break' && name !== 'xueyi'
        if (breaking) pet.marks.find(m => m.baseId === north + 'xueyi')!.stack = 1
        if (attack === 'burst') pet.marks.find(m => m.baseId === guardianBreak)!.stack += 50
        const move =
          attack === 'burst'
            ? 'skill_qili'
            : attack === 'break'
              ? breaking
                ? 'skill_yanggong'
                : 'skill_qili'
              : (attack ?? 'skill_qili')
        const action = pending.selections[0].find(
          a => a.type === 'use-skill' && battle.getSkillByID(a.skill).baseId === move,
        )
        assert(action, region + ' missing ' + move + ' against ' + name)
        const speed = pet.getEffectiveStat(false, IgnoreStageStrategy.all).spe
        actions.length = hits.length = 0
        await system.submitAction(action)
        await system.waitForPendingDecision()
        assert.deepEqual(actions, breaking ? ['northern-spirit-beasts-community:skill_xuemaipenzhang'] : [expected])
        if (attack === 'burst') {
          // The faster guardian spends the burst before the slower challenger adds 10 heat.
          const cast = battle.playerB.activePet.marks.find(m => m.baseId === guardianBreak)!
          assert.equal(fieldNotice('fire', battle.currentTurn, cast.stack, pet.stat.maxHp), '炎爆 10/100')
          assert(critical)
        } else if (region === 'fire')
          assert.equal(
            fieldNotice(
              'fire',
              battle.currentTurn,
              pet.marks.find(m => m.baseId === guardianBreak)!.stack,
              pet.stat.maxHp,
            ),
            name === 'nuyanzhao' ? '炎爆 60/100' : '炎爆 70/100',
          )
        if (region === 'ice' && [11, 16].includes(battle.currentTurn)) {
          const history = pet.marks.find(m => m.baseId === guardianBreak)!
          // The turn-ten freeze cost the challenger its action. Skip the next field freeze only.
          assert.equal(recentlyFrozen(history.stack, battle.currentTurn), battle.currentTurn === 11)
          assert.equal(
            battle.playerA.activePet.marks.some(m => m.baseId === 'mark_bingdong' && m.isActive),
            battle.currentTurn === 16,
          )
        }
        if (name === 'xueyi') {
          const expectedShield = Math.floor(pet.currentHp * 2.5)
          assert.equal(pet.marks.find(m => m.baseId === north + 'xueyi')?.stack, expectedShield)
          assert.equal(bloodShield, expectedShield)
        }
        if (name === 'juedituxi') assert.deepEqual(hits, [100, 50])
        if (name === 'penyong') assert.equal(hits.length, 3) // two attacks plus drowning
        if (name === 'shunshiqiangxi') assert.deepEqual(hits, [70])
        if (name === 'kuangfengchao') assert.deepEqual(hits, [Math.min(150, Math.floor(speed / 4))])
        if (name === 'tongshen') assert.deepEqual(hits, [200])
        if (name === 'chonghuanshajie') assert.deepEqual(hits, [330])
        if (name === 'hanbingzhui') assert(hits[0] >= 100)
      }
      if (region === 'bug') assert.equal(battle.playerA.team[1].marks.find(m => m.baseId === parasite)?.stack, 2)
      for (const mark of marks.split(' ')) assert(applied.has(mark), region + ' missing ' + mark)
    } finally {
      off()
      await system.cleanup()
    }
  }
}

export async function verifyBarrier(host: SandboxContent, content: ExpeditionContent) {
  const { run, foe } = scenario(content, 'fire')
  assert(run.phase.kind === 'battle')
  delete run.phase.encounter.invitation
  assert.equal(foe.species, 'northern-spirit-beasts-community:pet_huanlingshou')
  const lead = run.team.find(member => member.species === foe.species)!
  const skill = 'northern-spirit-beasts-community:skill_bumielieyan'
  lead.skills = [skill]
  foe.skills = [skill]
  for (const [layers, expected] of [150, 187, 225, 262].entries()) {
    // Use ordinary combat for both copies of the guardian so only the player's relic differs.
    const relics: Record<string, number> = layers ? { barrier: layers } : {}
    const input = battleInput({ ...run, team: [lead], lead: lead.id, modifiers: { ...run.modifiers, relics } }, content)
    const players = input.options!.opening!.players!
    players[Object.keys(players)[0]].rage = 100
    players[Object.keys(input.controllers!)[0]] = { rage: 100 }
    host.beginSession()
    const battle = createHostBattle(host.content, { ...input, controllers: undefined })
    const system = new LocalBattleSystem(battle, host.content)
    try {
      await system.ready()
      for (let cast = 0; cast < 2; cast++) {
        const { selections } = await system.waitForPendingDecision()
        for (const actions of selections) {
          const use = actions.find(action => action.type === 'use-skill')
          assert(use)
          await system.submitAction(use)
        }
        await system.waitForPendingDecision()
        const shields = [battle.playerA, battle.playerB].map(
          side => side.activePet.marks.find(m => m.baseId === north + 'bumielieyan')?.stack,
        )
        assert.deepEqual(shields, [expected, 150])
      }
    } finally {
      await system.cleanup()
      host.endSession()
    }
  }
}
