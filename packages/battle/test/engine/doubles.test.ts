import { afterEach, expect, it, vi } from 'vitest'
import {
  BattlePhase,
  BattleMessageType,
  TimerState,
  SkillPhase,
  SwitchPetContext,
  SwitchPetPhase,
  TurnContext,
  UseSkillContext,
  BattleStatus,
  defineNativeEffect,
  EffectTrigger,
  type effectId,
  type Battle,
  type Player,
  type BattleMessage,
} from '@arcadia-eternity/battle/engine'
import { createHostBattle, LocalBattleSystem } from '@arcadia-eternity/battle/host'
import { createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import { loadBasePrototypeData } from './base-metadata'
import { strike } from './original-pet-battle'

const content = createOfficialContent(loadBasePrototypeData(), 'doubles')
const battles: Battle[] = []
const runs: Promise<void>[] = []
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
  await Promise.all(runs.splice(0))
  vi.useRealTimers()
})

function member(spe: number, species = 'pet_dilan', ability?: string) {
  const stats = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
  return {
    name: species,
    species,
    level: 100,
    nature: 'Hardy',
    ivs: { ...stats, spe },
    evs: stats,
    skills: ['skill_paida', 'skill_qili', 'skill_kuaigong', 'skill_xueruoshuipao'],
    ability,
  }
}

function create({ silenced = false, timed = false, size = 2, starter = 0 } = {}) {
  const bench = () => Array.from({ length: size - 2 }, (_, i) => member(i + 1))
  const [a, b] = content.parsePlayers([
    { name: 'A', team: [member(30), member(20), ...bench()] },
    { name: 'B', team: [member(10), member(0), ...bench()] },
  ])
  const battle = content.createBattle(a, b, {
    format: 'doubles',
    rngSeed: 201,
    timerConfig: { enabled: timed, turnTimeLimit: 3, totalTimeLimit: 100 },
    opening: starter
      ? { players: { [a.id]: { activePet: a.team[starter].id, rage: 50 } } }
      : silenced
        ? { pets: { [a.team[1].id]: { marks: [{ baseId: 'mark_chenmo', duration: 2 }] } } }
        : undefined,
  })
  battles.push(battle)
  return battle
}

async function start(battle: Battle) {
  const task = battle.status === BattleStatus.Unstarted ? battle.startBattle() : battle.resumeBattle()
  runs.push(
    task.catch((error: unknown) => {
      if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
    }),
  )
  await battle.waitForInputReady()
}

function choose(player: Player, baseId = 'skill_paida') {
  const battle = player.battle!
  const skill = player.selectionPet.skills.find(skill => skill.baseId === baseId)!
  const option = battle
    .getAvailableSelection(player.id)
    .find(choice => choice.type === 'use-skill' && choice.skill === skill.id)
  if (!option) throw new Error('Missing skill ' + baseId)
  expect(battle.setSelection(option)).toBe(true)
  return option
}

it('locks front then rear per side and resolves all four actions against the live front', async () => {
  const battle = create()
  const { playerA: a, playerB: b } = battle
  const [a1, a2, b1, b2] = [...a.team, ...b.team]
  const log: BattleMessage[] = []
  battle.registerListener(message => log.push(message))
  await start(battle)
  expect(battle.getState(b.id).players[0].activePets).toEqual(
    a.team.map(pet => ({ id: pet.id, rage: 20, maxRage: 100 })),
  )
  expect(a.team.every(pet => pet.isActive())).toBe(true)
  expect(battle.getAvailableSelection(a.id).some(choice => choice.type === 'switch-pet')).toBe(false)
  const window = battle.decisionWindow
  const first = choose(a, 'skill_qili')
  expect(battle.setSelection(first)).toBe(false)
  expect(a.activePet).toBe(a1)
  expect(a.selectionPet).toBe(a2)
  choose(b)
  choose(b)
  expect(battle.getAvailableSelection(b.id)).toEqual([])
  expect(battle.decisionWindow).toBe(window)
  expect(battle.currentTurn).toBe(0)
  choose(a)
  await battle.waitForInputReady()
  expect(battle.currentTurn).toBe(1)
  expect(log.flatMap(m => (m.type === BattleMessageType.SkillUse ? [m.data.user] : []))).toEqual([
    a1.id,
    a2.id,
    b1.id,
    b2.id,
  ])
  expect(log.flatMap(m => (m.type === BattleMessageType.Damage ? [m.data.target] : []))).toEqual([b1.id, a2.id, a2.id])
  expect(log.filter(m => m.type === BattleMessageType.PetSwitch)).toEqual([])
  expect(a.activePet).toBe(a2)
  expect(b.activePet).toBe(b2)
  expect(a1.currentRage).toBe(25)
  expect(a2.currentRage).toBeGreaterThanOrEqual(50)
  expect(battle.setSelection(first)).toBe(false)
  expect(battle.getActionLog()).toHaveLength(4)
})

it('moves both actual combatants to main without transferring rage or switching pets', async () => {
  const battle = create()
  const { playerA: a, playerB: b } = battle
  const log: BattleMessage[] = []
  battle.registerListener(message => log.push(message))
  await start(battle)
  const [ally, attacker] = a.team
  const [other, defender] = b.team
  ally.currentRage = 81
  other.currentRage = 72
  const skill = attacker.skills[0]
  const cast = new UseSkillContext(new TurnContext(battle), a, attacker, skill.target, skill)
  cast.setActualTarget(defender)
  expect(battle.phaseManager.run(new SkillPhase(cast)).success).toBe(true)
  expect(a.activePet.id).toBe(attacker.id)
  expect(b.activePet.id).toBe(defender.id)
  expect([ally.currentRage, other.currentRage]).toEqual([81, 72])
  expect(log.some(m => m.type === BattleMessageType.PetSwitch)).toBe(false)
  expect(log.some(m => m.type === BattleMessageType.RageChange && m.data.reason === 'switch')).toBe(false)
})

it('keeps both leads through the last skill effect, including lethal recoil', async () => {
  const battle = create()
  await start(battle)
  const { playerA: a, playerB: b } = battle
  const [actor, ally] = a.team
  const [target, partner] = b.team
  target.currentHp = actor.currentHp = 1
  const skill = actor.skills[0]
  const cast = new UseSkillContext(new TurnContext(battle), a, actor, skill.target, skill)
  cast.setSureHit(100)
  cast.multihit = 3
  const observed: unknown[] = []
  skill.effects.push(
    defineNativeEffect({
      id: 'fixture/late-recoil' as effectId,
      triggers: [EffectTrigger.SkillUseEnd],
      apply() {
        strike(battle, target, actor, 10)
        observed.push([a.activePet.id, b.activePet.id, actor.isAlive, target.isAlive])
      },
    }),
  )
  battle.registerListener(message => {
    if (message.type === BattleMessageType.SkillUseEnd) observed.push([a.activePet.id, b.activePet.id])
  })
  expect(battle.phaseManager.run(new SkillPhase(cast)).success).toBe(true)
  expect(cast.landedHitCount).toBe(1)
  expect(observed).toEqual([
    [actor.id, target.id, false, false],
    [ally.id, partner.id],
  ])
})

it('promotes before independently targeted follow-ups and skips a locked defeated target', async () => {
  const battle = create()
  await start(battle)
  const { playerA: a, playerB: b } = battle
  const [target, partner] = b.team
  target.currentHp = 1
  const actor = a.activePet
  const skill = actor.skills[0]
  const turn = new TurnContext(battle)
  const cast = new UseSkillContext(turn, a, actor, skill.target, skill)
  cast.setSureHit(100)
  cast.followUpCasts.push({ skill, target, freeRage: true }, { skill, freeRage: true })
  expect(battle.phaseManager.run(new SkillPhase(cast)).success).toBe(true)
  expect(turn.appledContexts.map(event => event instanceof UseSkillContext && event.actualTarget?.id)).toEqual([
    target.id,
    partner.id,
  ])
})

it('promotes after a lethal skill check even when the cast fails', async () => {
  const battle = create()
  await start(battle)
  const { playerA: a, playerB: b } = battle
  const [actor, ally] = a.team
  const skill = actor.skills[0]
  const cast = new UseSkillContext(new TurnContext(battle), a, actor, skill.target, skill)
  const leads: string[] = []
  skill.effects.push(
    defineNativeEffect({
      id: 'fixture/lethal-check' as effectId,
      triggers: [EffectTrigger.BeforeUseSkillCheck],
      apply() {
        strike(battle, b.activePet, actor, 9999)
        leads.push(a.activePet.id)
      },
    }),
  )
  battle.registerListener(message => {
    if (message.type === BattleMessageType.SkillUseFail) leads.push(a.activePet.id)
  })
  expect(battle.phaseManager.run(new SkillPhase(cast)).success).toBe(true)
  expect(leads).toEqual([actor.id, ally.id])
})

it('immediately promotes after damage outside a cast', async () => {
  const battle = create()
  await start(battle)
  const { playerA: a, playerB: b } = battle
  strike(battle, a.activePet, b.activePet, 9999)
  expect(b.activePet).toBe(b.team[1])
})

it('uses priority across sides and skips a defeated actor without prompting for a switch', async () => {
  const battle = create()
  const { playerA: a, playerB: b } = battle
  const log: BattleMessage[] = []
  battle.registerListener(m => log.push(m))
  await start(battle)
  a.team[0].currentHp = 1
  choose(a)
  choose(a)
  choose(b)
  choose(b, 'skill_kuaigong')
  await battle.waitForInputReady()
  expect(log.flatMap(m => (m.type === BattleMessageType.SkillUse ? [m.data.user] : []))).toEqual([
    b.team[1].id,
    a.team[1].id,
    b.team[0].id,
  ])
  expect(a.activePets.map(pet => pet.id)).toEqual([a.team[1].id])
  expect(a.team[0].isActive()).toBe(false)
  expect(log.some(m => m.type === BattleMessageType.ForcedSwitch || m.type === BattleMessageType.FaintSwitch)).toBe(
    false,
  )
  a.activePet.currentHp = 1
  choose(a)
  expect(battle.getAvailableSelection(a.id)).toEqual([])
  choose(b, 'skill_kuaigong')
  choose(b)
  await runs.at(-1)
  expect(battle.victor).toBe(b)
  expect(battle.status).toBe(BattleStatus.Ended)
})

it('applies selection restrictions and action clocks only to the marked pet', async () => {
  const battle = create({ silenced: true })
  await start(battle)
  const { playerA: a, playerB: b } = battle
  choose(a, 'skill_qili')
  const rear = a.team[1]
  const status = rear.skills.find(skill => skill.baseId === 'skill_qili')!
  expect(
    battle.getAvailableSelection(a.id).some(choice => choice.type === 'use-skill' && choice.skill === status.id),
  ).toBe(false)
  choose(a)
  choose(b)
  choose(b)
  await battle.waitForInputReady()
  expect(rear.marks.find(mark => mark.baseId === 'mark_chenmo')?.duration).toBe(1)
})

it('resumes a partial double input with the same options, damage, positions, rage, log and RNG', async () => {
  const battle = create()
  await start(battle)
  choose(battle.playerA, 'skill_qili')
  choose(battle.playerB)
  choose(battle.playerB)
  const saved = JSON.parse(JSON.stringify(content.snapshot(battle)))
  const window = battle.decisionWindow
  const options = battle.getAvailableSelection(battle.playerA.id)
  choose(battle.playerA)
  await battle.waitForInputReady()
  const expected = battle.getState()
  const log = battle.getActionLog()
  const sample = battle.random()
  await battle.cleanup()
  const restored = content.restore(saved)
  battles.push(restored)
  await start(restored)
  expect(restored.decisionWindow).toBe(window)
  expect(restored.getAvailableSelection(restored.playerA.id)).toEqual(options)
  expect(restored.getAvailableSelection(restored.playerB.id)).toEqual([])
  choose(restored.playerA)
  await restored.waitForInputReady()
  expect(restored.getState()).toEqual(expected)
  expect(restored.getActionLog()).toEqual(log)
  expect(restored.random()).toEqual(sample)
})

it.each(['singles', 'doubles'] as const)('applies the original twin ability bonuses in %s', async format => {
  const [a, b] = content.parsePlayers([
    { name: 'A', team: [member(30, 'pet_kateluo', 'mark_ability_wudou'), member(20)] },
    { name: 'B', team: [member(10), member(0, 'pet_kaluote', 'mark_ability_renyi')] },
  ])
  const battle = content.createBattle(a, b, { format, timerConfig: { enabled: false } })
  battles.push(battle)
  await start(battle)
  const bonus = format === 'doubles' ? 20 : 10
  expect(strike(battle, a.team[0], b.team[0], 50).hpLoss).toBe(50 + bonus)
  expect(strike(battle, a.team[1], b.team[1], 50).hpLoss).toBe(50 - bonus)
})

it('催眠只降低带有催眠印记的敌方出手者的伤害', async () => {
  const [a, b] = content.parsePlayers([
    { name: 'A', team: [member(30), member(20, 'pet_pipige', 'mark_ability_cuimian')] },
    { name: 'B', team: [member(10), member(0)] },
  ])
  const [ally, holder] = a.team
  const [marked, unmarked] = b.team
  const battle = content.createBattle(a, b, {
    format: 'doubles',
    timerConfig: { enabled: false },
    opening: { pets: { [marked.id]: { marks: [{ baseId: 'mark_cuimian' }] } } },
  })
  battles.push(battle)
  await start(battle)
  expect(strike(battle, ally, marked, 100).hpLoss).toBe(100)
  expect(strike(battle, unmarked, holder, 100).hpLoss).toBe(100)
  expect(strike(battle, marked, holder, 100).hpLoss).toBe(90)
})

it.each([true, false])('光速飞弹只在击倒敌方时回血（目标为搭档 %s）', async friendly => {
  const [a, b] = content.parsePlayers([
    { name: 'A', team: [{ ...member(30), skills: ['skill_guangsufeidan'] }, member(20)] },
    { name: 'B', team: [member(10), member(0)] },
  ])
  const battle = content.createBattle(a, b, { format: 'doubles', timerConfig: { enabled: false } })
  battles.push(battle)
  await start(battle)
  const actor = a.activePet
  const target = friendly ? a.team[1] : b.team[1]
  const skill = actor.skills[0]
  actor.currentHp = 100
  actor.currentRage = 100
  target.currentHp = 1
  const cast = new UseSkillContext(new TurnContext(battle), a, actor, skill.target, skill)
  cast.setActualTarget(target)
  cast.setSureHit(100)
  expect(battle.phaseManager.run(new SkillPhase(cast)).success).toBe(true)
  expect(target.isAlive).toBe(false)
  expect(actor.currentHp).toBe(friendly ? 100 : 100 + Math.floor(actor.stat.maxHp / 6))
})

it('counts source-side marks once even when both teammates act', async () => {
  const battle = create()
  await start(battle)
  const { playerA: a, playerB: b } = battle
  const target = b.activePet
  choose(a, 'skill_xueruoshuipao')
  choose(a, 'skill_qili')
  choose(b, 'skill_qili')
  choose(b, 'skill_qili')
  await battle.waitForInputReady()
  const mark = target.marks.find(mark => mark.baseId === 'mark_xueruoshuipao')
  expect(mark?.duration).toBe(4)
  for (const side of [a, b]) {
    choose(side, 'skill_qili')
    choose(side, 'skill_qili')
  }
  await battle.waitForInputReady()
  expect(mark?.duration).toBe(3)
})

it('keeps the player clock running until both inputs arrive and autofills missing actions', async () => {
  vi.useFakeTimers()
  const battle = create({ timed: true })
  await start(battle)
  const { playerA: a, playerB: b } = battle
  choose(a)
  expect(battle.getPlayerTimerState(a.id)?.state).toBe(TimerState.Running)
  await vi.advanceTimersByTimeAsync(3000)
  expect(battle.currentTurn).toBe(1)
  expect(
    battle
      .getActionLog()
      .map(({ selection }) => 'actor' in selection && selection.actor)
      .sort(),
  ).toEqual([...a.team, ...b.team].map(pet => pet.id).sort())
})

it('keeps a timely first slot and autofills only the missing slot when the second input arrives late', async () => {
  vi.useFakeTimers()
  const battle = create({ timed: true })
  await start(battle)
  const { playerA: a, playerB: b } = battle
  const timeout = vi.fn()
  battle.onTimerEvent('timerTimeout', timeout)
  choose(b)
  choose(b)
  const first = choose(a)
  const options = battle.getAvailableSelection(a.id)
  vi.setSystemTime(Date.now() + 3000)
  expect(battle.setSelection(options[1])).toBe(false)
  await battle.waitForInputReady()
  expect(timeout).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ player: a.id, type: 'turn' }))
  expect(
    battle
      .getActionLog()
      .filter(entry => entry.selection.player === a.id)
      .map(entry => entry.selection),
  ).toEqual([first, options[0]])
})

it('passes a separate decision view to each controlled pet', async () => {
  const battle = create()
  const b = battle.playerB
  b.team[1].currentRage = 0
  const seen: [string, number][] = []
  b.controller = {
    decide(ctx) {
      seen.push([ctx.self.active.id, ctx.self.rage])
      return ctx.actions[0]
    },
  }
  await start(battle)
  expect(seen).toEqual([
    [b.team[0].id, 20],
    [b.team[1].id, 0],
  ])
  expect(battle.getAvailableSelection(b.id)).toEqual([])
  expect(battle.getActionLog()).toHaveLength(2)
})

it('distinguishes two forced passes and still accepts surrender after one commitment', async () => {
  const [a, b] = content.parsePlayers(
    ['A', 'B'].map(name => ({ name, team: [0, 1].map(speed => ({ ...member(speed), skills: ['skill_qili'] })) })),
  )
  const battle = content.createBattle(a, b, {
    format: 'doubles',
    timerConfig: { enabled: false },
    opening: { players: { [a.id]: { rage: 0 } } },
  })
  battles.push(battle)
  await start(battle)
  const pass = battle.getAvailableSelection(a.id)[0]
  expect(pass).toMatchObject({ type: 'do-nothing', actor: a.activePet.id })
  expect(battle.setSelection(pass)).toBe(true)
  expect(battle.setSelection(pass)).toBe(false)
  expect(battle.getAvailableSelection(a.id)[0]).toMatchObject({ type: 'do-nothing', actor: a.team[1].id })
  expect(battle.setSelection({ type: 'surrender', player: a.id })).toBe(true)
  await runs.at(-1)
  expect(battle.victor).toBe(b)
})

it('reproduces the Twin Gate speed order that lets Water Ink Pegasus take both attacks', async () => {
  const pet = (species: string, spe: number, skill: string) => ({ ...member(spe, species), skills: [skill] })
  const [a, b] = content.parsePlayers([
    { name: 'A', team: [pet('pet_xiuluosi', 31, 'skill_qili'), pet('pet_shuimofeima', 20, 'skill_chongfeng')] },
    { name: 'B', team: [pet('pet_luni', 0, 'skill_paida'), pet('pet_daguan', 0, 'skill_caita')] },
  ])
  const battle = content.createBattle(a, b, { format: 'doubles', rngSeed: 201, timerConfig: { enabled: false } })
  battles.push(battle)
  const targets: string[] = []
  battle.registerListener(m => {
    if (m.type === BattleMessageType.Damage) targets.push(m.data.target)
  })
  await start(battle)
  choose(a, 'skill_qili')
  choose(a, 'skill_chongfeng')
  choose(b)
  choose(b, 'skill_caita')
  await battle.waitForInputReady()
  expect(targets).toEqual([b.team[0].id, a.team[1].id, a.team[1].id])
})

it.each([
  { setupRounds: 0, windows: [4, 2] },
  { setupRounds: 2, windows: [4, 3, 2] },
])('runs a local doubles match through the host with $setupRounds setup rounds', async ({ setupRounds, windows }) => {
  const battle = create()
  const system = new LocalBattleSystem(battle, content)
  const players = [battle.playerA, battle.playerB]
  try {
    await system.ready()
    const counts: number[] = []
    for (let round = 0; round < 30 && battle.status !== BattleStatus.Ended; round++) {
      let submitted = 0
      for (const player of players) {
        for (const pet of player.activePets) {
          const { window, selections } = await system.getDecision(player.id)
          const move = player === battle.playerA && round < setupRounds ? 'skill_qili' : 'skill_paida'
          const attack = selections.find(
            option =>
              option.type === 'use-skill' &&
              option.actor === pet.id &&
              battle.getSkillByID(option.skill).baseId === move,
          )
          expect(attack).toBeDefined()
          await system.submitAction(attack!, window)
          submitted++
        }
      }
      counts.push(submitted)
      await system.waitForPendingDecision()
    }
    expect(battle.status).toBe(BattleStatus.Ended)
    expect([...new Set(counts)]).toEqual(windows)
    expect(battle.victor?.activePets.length).toBeGreaterThan(0)
    expect(battle.getOpponent(battle.victor!).activePets).toEqual([])
    await system.waitForCompletion()
  } finally {
    await system.cleanup()
  }
})

it('keeps the existing singles state and untagged selection contract by default', async () => {
  const [a, b] = content.parsePlayers(['A', 'B'].map(name => ({ name, team: [member(12), member(15)] })))
  const battle = content.createBattle(a, b, { timerConfig: { enabled: false } })
  battles.push(battle)
  await start(battle)
  expect(battle.format).toBe('singles')
  expect(battle.getState().players[0]).not.toHaveProperty('activePets')
  expect(battle.getAvailableSelection(a.id).some(option => option.type === 'switch-pet')).toBe(true)
  for (const player of [a, b]) {
    const skill = player.activePet.skills[0]
    const command = { player: player.id, type: 'use-skill' as const, skill: skill.id, target: skill.target }
    expect(battle.getAvailableSelection(player.id)).toContainEqual(command)
    expect(battle.setSelection(command)).toBe(true)
  }
  await battle.waitForInputReady()
  expect(battle.currentTurn).toBe(1)
  expect(battle.getActionLog()).toHaveLength(2)
})

function swap(player: Player, index: number) {
  const battle = player.battle!
  const option = battle
    .getAvailableSelection(player.id)
    .find(option => option.type === 'switch-pet' && option.pet === player.team[index].id)
  if (option?.type !== 'switch-pet') throw new Error('Missing switch to ' + index)
  expect(option.actor).toBe(player.selectionPet.id)
  expect(battle.setSelection(option)).toBe(true)
  return option
}

it('keeps four reserves private and swaps both positions without reordering the roster or sharing rage', async () => {
  const battle = create({ size: 6 })
  const { playerA: a, playerB: b } = battle
  const ids = a.team.map(pet => pet.id)
  const messages: BattleMessage[] = []
  battle.registerListener(m => messages.push(m))
  await start(battle)
  expect(a.team.map(p => p.isActive())).toEqual([true, true, false, false, false, false])
  const visible = () => battle.getState(b.id).players[0].team?.map(pet => !pet.isUnknown)
  expect(visible()).toEqual([true, true, false, false, false, false])
  a.team[0].currentRage = 50
  a.team[1].currentRage = 30
  a.team[5].currentRage = 99
  expect(a.getAvailableSwitch().map(choice => choice.pet)).toEqual(ids.slice(2))
  const first = swap(a, 5)
  expect(battle.setSelection({ ...first, actor: ids[1] })).toBe(false)
  expect(battle.setSelection({ ...first, pet: ids[2] })).toBe(false)
  expect(battle.setSelection({ ...first, actor: ids[1], pet: ids[0] })).toBe(false)
  expect(a.getAvailableSwitch().map(choice => choice.pet)).toEqual(ids.slice(2, 5))
  swap(a, 3)
  expect(visible()).toEqual([true, true, false, false, false, false])
  expect(a.activePets.map(pet => pet.currentRage)).toEqual([50, 30])
  choose(b, 'skill_qili')
  choose(b, 'skill_qili')
  await battle.waitForInputReady()
  expect(a.team.map(pet => pet.id)).toEqual(ids)
  expect(a.activePets.map(pet => pet.id)).toEqual([ids[5], ids[3]])
  expect(a.activePets.map(pet => pet.currentRage)).toEqual([55, 39])
  expect(visible()).toEqual([true, true, false, true, false, true])
  expect(
    messages.flatMap(m => (m.type === BattleMessageType.PetSwitch ? [[m.data.fromPet, m.data.toPet]] : [])),
  ).toEqual([
    [ids[0], ids[5]],
    [ids[1], ids[3]],
  ])
  expect(messages.filter(m => m.type === BattleMessageType.SkillUse)).toHaveLength(2)
})

it('preserves the protected fighter’s rage through a position change and consumes protection only on its switch', async () => {
  const [a, b] = content.parsePlayers(
    ['A', 'B'].map(name => ({ name, team: [member(30), member(20), member(10), member(0)] })),
  )
  const battle = content.createBattle(a, b, {
    format: 'doubles',
    rngSeed: 201,
    timerConfig: { enabled: false },
    opening: { pets: { [a.team[1].id]: { marks: [{ baseId: 'mark_feixuanzhen' }] } } },
  })
  battles.push(battle)
  await start(battle)
  const protectedPet = a.team[1]
  const protectedMark = () => protectedPet.marks.some(mark => mark.baseId === 'mark_feixuanzhen')
  choose(a, 'skill_qili')
  choose(a, 'skill_qili')
  choose(b, 'skill_qili')
  choose(b, 'skill_qili')
  await battle.waitForInputReady()
  expect(a.activePet.id).toBe(protectedPet.id)
  expect(protectedMark()).toBe(true)
  protectedPet.currentRage = 48
  a.team[0].currentRage = 53
  swap(a, 2)
  swap(a, 3)
  choose(b, 'skill_qili')
  choose(b, 'skill_qili')
  await battle.waitForInputReady()
  expect(protectedMark()).toBe(false)
  expect(a.team[2].currentRage).toBe(48 + 15)
  expect(a.team[3].currentRage).toBe(42 + 15)
})

it('starts with the specified front and the first other teammate, then restores a pending ordinary switch', async () => {
  const battle = create({ size: 6, starter: 5 })
  await start(battle)
  const a = battle.playerA
  expect(a.activePets.map(pet => pet.id)).toEqual([a.team[5].id, a.team[0].id])
  expect(a.activePets.map(pet => pet.currentRage)).toEqual([50, 50])
  expect(a.team.map(p => p.appeared)).toEqual([true, false, false, false, false, true])
  swap(a, 1)
  const saved = JSON.parse(JSON.stringify(content.snapshot(battle)))
  const options = battle.getAvailableSelection(a.id)
  await battle.cleanup()
  const restored = content.restore(saved)
  battles.push(restored)
  await start(restored)
  expect(restored.getAvailableSelection(a.id)).toEqual(options)
  choose(restored.playerA, 'skill_qili')
  choose(restored.playerB)
  choose(restored.playerB)
  await restored.waitForInputReady()
  expect(restored.playerA.activePets.map(p => p.id)).toEqual([a.team[0].id, a.team[1].id])
})

async function knockOutStarters(battle: Battle, both = true) {
  const { playerA: a, playerB: b } = battle
  a.team[0].currentHp = 1
  if (both) a.team[1].currentHp = 1
  choose(a)
  choose(a)
  choose(b, 'skill_kuaigong')
  choose(b, 'skill_kuaigong')
  await battle.waitForInputReady()
  expect(battle.currentPhase).toBe(BattlePhase.SwitchPhase)
  expect(battle.getAvailableSelection(b.id)).toEqual([])
}

it('fills a defeated front behind its surviving partner without spending the next action', async () => {
  const battle = create({ size: 6 })
  await start(battle)
  await knockOutStarters(battle, false)
  const a = battle.playerA
  expect(a.activePet.id).toBe(a.team[1].id)
  const rage = a.activePet.currentRage
  const fallenRage = a.team[0].currentRage
  const before = battle.getState(battle.playerB.id).players.find(p => p.id === a.id)!
  expect(before.activePets?.map(p => p.id)).toEqual([a.team[1].id])
  expect(before.fieldPets?.map(p => [p.id, p.rage])).toEqual([
    [a.team[1].id, rage],
    [a.team[0].id, fallenRage],
  ])
  expect(swap(a, 4).actor).toBe(a.team[0].id)
  await battle.waitForInputReady()
  expect(a.activePets.map(p => p.id)).toEqual([a.team[1].id, a.team[4].id])
  expect(battle.getState(a.id).players.find(p => p.id === a.id)?.fieldPets).toBeUndefined()
  expect(a.activePet.currentRage).toBe(Math.min(100, rage + 15))
  expect(a.team[4].currentRage).toBe(Math.floor(fallenRage * 0.8) + 15)
  expect(battle.currentPhase).toBe(BattlePhase.SelectionPhase)
  expect(battle.currentTurn).toBe(1)
  choose(a)
  choose(a)
})

it('does not grant another round of rage when resuming selection after a replacement', async () => {
  const battle = create({ size: 3 })
  await start(battle)
  await knockOutStarters(battle, false)
  swap(battle.playerA, 2)
  await battle.waitForInputReady()
  const lineup = battle.getState().players.map(player => player.activePets)
  const saved = JSON.parse(JSON.stringify(content.snapshot(battle)))
  await battle.cleanup()
  const restored = content.restore(saved)
  battles.push(restored)
  await start(restored)
  expect(restored.getState().players.map(player => player.activePets)).toEqual(lineup)
})

it('restores a partially committed double replacement and keeps the same reserve unavailable', async () => {
  const battle = create({ size: 6 })
  await start(battle)
  await knockOutStarters(battle)
  const a = battle.playerA
  expect(a.activePets).toEqual([])
  const expectedRage = a.decisionPets.map(pet => Math.floor(pet.currentRage * 0.8) + 15)
  const first = swap(a, 4)
  const saved = JSON.parse(JSON.stringify(content.snapshot(battle)))
  const window = battle.decisionWindow
  expect(a.team[4].appeared).toBe(false)
  expect(a.getAvailableSwitch()).toHaveLength(3)
  const second = swap(a, 5)
  expect(second.actor).not.toBe(first.actor)
  await battle.waitForInputReady()
  const state = battle.getState()
  const log = battle.getActionLog()
  expect(a.activePets.map(p => p.id)).toEqual([a.team[4].id, a.team[5].id])
  expect(a.activePets.map(pet => pet.currentRage)).toEqual(expectedRage)
  await battle.cleanup()
  const restored = content.restore(saved)
  battles.push(restored)
  await start(restored)
  expect(restored.decisionWindow).toBe(window)
  expect(restored.setSelection({ ...second, pet: first.pet })).toBe(false)
  swap(restored.playerA, 5)
  await restored.waitForInputReady()
  expect(restored.getState()).toEqual(state)
  expect(restored.getActionLog()).toEqual(log)
})

it('requests only one replacement when two positions fall with a single reserve', async () => {
  const battle = create({ size: 3 })
  await start(battle)
  await knockOutStarters(battle)
  const a = battle.playerA
  expect(a.decisionPets).toHaveLength(1)
  swap(a, 2)
  await battle.waitForInputReady()
  expect(a.activePets.map(p => p.id)).toEqual([a.team[2].id])
  choose(a)
  expect(battle.getAvailableSelection(a.id)).toEqual([])
})

it('finishes a six-on-six host battle only after every member of one roster falls', async () => {
  const lineup = [
    ['pet_xiuluosi', 'skill_lizhua'],
    ['pet_shuimofeima', 'skill_chongfeng'],
    ['pet_luni', 'skill_paida'],
    ['pet_daguan', 'skill_caita'],
    ['pet_kateluo', 'skill_boudou'],
    ['pet_kaluote', 'skill_boudou'],
  ].map(([species, skill], i) => ({ ...member(i, species), skills: [skill] }))
  const [a, b] = content.parsePlayers([
    { name: 'A', team: lineup },
    { name: 'B', team: [...lineup].reverse() },
  ])
  const battle = content.createBattle(a, b, { format: 'doubles', rngSeed: 201, timerConfig: { enabled: false } })
  battles.push(battle)
  const host = new LocalBattleSystem(battle, content)
  try {
    await host.ready()
    let replacements = 0
    for (let i = 0; i < 100 && battle.status !== BattleStatus.Ended; i++) {
      const pending = await host.waitForPendingDecision()
      for (const [index, player] of [battle.playerA, battle.playerB].entries()) {
        if (!pending.selections[index].length) continue
        for (const pet of player.decisionPets) {
          const { window, selections } = await host.getDecision(player.id)
          const choice = selections.find(option =>
            pending.phase === BattlePhase.SwitchPhase ? option.type === 'switch-pet' : option.type === 'use-skill',
          )
          expect(choice).toMatchObject({ actor: pet.id })
          if (choice?.type === 'switch-pet') replacements++
          await host.submitAction(choice!, window)
        }
      }
      await host.waitForPendingDecision()
    }
    expect(battle.status).toBe(BattleStatus.Ended)
    expect(replacements).toBeGreaterThanOrEqual(4)
    expect(battle.getOpponent(battle.victor!).team.every(p => p.appeared && !p.isAlive)).toBe(true)
    await host.waitForCompletion()
  } finally {
    await host.cleanup()
  }
})

it('waits for both sides to replace without exposing the locked choice', async () => {
  const battle = create({ size: 6 })
  const { playerA: a, playerB: b } = battle
  await start(battle)
  a.team[1].currentHp = 1
  b.team[0].currentHp = 1
  choose(a)
  choose(a, 'skill_qili')
  choose(b)
  choose(b)
  await battle.waitForInputReady()
  expect(battle.pendingForcedSwitches.map(player => player.id)).toEqual([a.id, b.id])
  expect(swap(a, 5).actor).toBe(a.team[1].id)
  expect(battle.getState(b.id).players[0].team?.[5].isUnknown).toBe(true)
  expect(a.activePets.map(p => p.id)).toEqual([a.team[0].id])
  const saved = JSON.parse(JSON.stringify(content.snapshot(battle)))
  await battle.cleanup()
  const restored = content.restore(saved)
  battles.push(restored)
  await start(restored)
  expect(restored.getAvailableSelection(a.id)).toEqual([])
  expect(swap(restored.playerB, 2).actor).toBe(b.team[0].id)
  await restored.waitForInputReady()
  expect(restored.playerA.activePets.map(p => p.id)).toEqual([a.team[0].id, a.team[5].id])
  expect(restored.playerB.activePets.map(p => p.id)).toEqual([b.team[1].id, b.team[2].id])
})

it('autofills only the remaining vacancy after a partial switch timeout', async () => {
  vi.useFakeTimers()
  const battle = create({ size: 6, timed: true })
  await start(battle)
  await knockOutStarters(battle)
  swap(battle.playerA, 2)
  expect(battle.getPlayerTimerState(battle.playerA.id)?.state).toBe(TimerState.Running)
  await vi.advanceTimersByTimeAsync(3000)
  expect(battle.currentPhase).toBe(BattlePhase.SelectionPhase)
  expect(battle.playerA.activePets.map(p => p.id)).toEqual(battle.playerA.team.slice(2, 4).map(p => p.id))
  expect(battle.getActionLog().filter(record => record.selection.type === 'switch-pet')).toHaveLength(2)
})

it('only blocks voluntary switches for the bearer of the black curtain mark', async () => {
  const [a, b] = content.parsePlayers(['A', 'B'].map(name => ({ name, team: [member(20), member(10), member(0)] })))
  const battle = content.createBattle(a, b, {
    format: 'doubles',
    rngSeed: 201,
    timerConfig: { enabled: false },
    opening: { pets: { [a.team[1].id]: { marks: [{ baseId: 'mark_heimu' }] } } },
  })
  battles.push(battle)
  await start(battle)
  expect(battle.getAvailableSelection(a.id).some(option => option.type === 'switch-pet')).toBe(true)
  choose(a)
  expect(battle.getAvailableSelection(a.id).some(option => option.type === 'switch-pet')).toBe(false)
})

function escort(reserve = true, autonomousOpponent = false) {
  const alliedPet = 'a'.repeat(21)
  const opponent = 'b'.repeat(21)
  const ally = { ...member(20), id: alliedPet, skills: ['skill_paida'] }
  const players = [
    { name: 'A', team: [member(30), ally, ...(reserve ? [member(5)] : [])] },
    {
      name: 'B',
      id: opponent,
      team: [autonomousOpponent ? { ...member(10), skills: ['skill_kuaigong'] } : member(10), member(0)],
    },
  ]
  const battle = createHostBattle(content, {
    players,
    alliedPet,
    controllers: autonomousOpponent ? { [opponent]: 'offensive' } : undefined,
    options: { format: 'doubles', rngSeed: 201, timerConfig: { enabled: false } },
  })
  battles.push(battle)
  return battle
}

it('reserves the seventh doubles slot for a fixed ally on the human side only', async () => {
  const alliedPet = 'a'.repeat(21)
  const player = 'b'.repeat(21)
  const ally = { ...member(20), id: alliedPet }
  const team = [member(30), ally, ...Array.from({ length: 5 }, () => member(5))]
  const players = [
    { name: 'A', id: player, team },
    { name: 'B', team: [member(10), member(0)] },
  ]
  const input = { players, alliedPet, options: { format: 'doubles' as const, timerConfig: { enabled: false } } }
  expect(() => content.parsePlayers(players)).toThrow()
  expect(() => createHostBattle(content, { ...input, alliedPet: undefined })).toThrow()
  expect(() => createHostBattle(content, { ...input, controllers: { [player]: 'offensive' } })).toThrow()
  expect(() =>
    createHostBattle(content, { ...input, players: [players[0], { name: 'B', team: team.map(() => member(5)) }] }),
  ).toThrow()
  expect(() =>
    createHostBattle(content, { ...input, players: [{ ...players[0], team: [...team, member(5)] }, players[1]] }),
  ).toThrow()
  const battle = createHostBattle(content, input)
  const snapshot = content.snapshot(battle)
  await battle.cleanup()
  const restored = content.restore(snapshot)
  battles.push(restored)
  await start(restored)
  const owner = restored.playerA
  expect(owner.doubles?.ally?.id).toBe(alliedPet)
  expect(owner.getAvailableSwitch(owner.team[0]).map(action => action.pet)).toEqual(
    owner.team.slice(2).map(pet => pet.id),
  )
})

it('keeps a fixed ally autonomous in either position across a human switch and a restored prompt', async () => {
  const battle = escort()
  const { playerA: a, playerB: b } = battle
  const [lead, ally, reserve] = a.team
  await start(battle)
  const illegal = { type: 'switch-pet' as const, actor: ally.id, pet: reserve.id, player: a.id }
  expect(a.getAvailableSwitch(ally)).toEqual([])
  expect(battle.canExecute(illegal)).toBe(false)
  expect(battle.setSelection(illegal)).toBe(false)
  expect(battle.setSelection(a.getAvailableSkills(false, ally)[0])).toBe(false)
  battle.phaseManager.run(new SwitchPetPhase(new SwitchPetContext(battle, a, reserve, ally)))
  expect(a.fieldPets).toEqual([lead, ally])
  expect(swap(a, 2).actor).toBe(lead.id)
  expect(battle.getAvailableSelection(a.id)).toEqual([])
  expect(battle.getActionLog().map(record => record.selection)).toMatchObject([
    { type: 'switch-pet', actor: lead.id },
    { type: 'use-skill', actor: ally.id },
  ])
  choose(b, 'skill_qili')
  choose(b, 'skill_qili')
  await battle.waitForInputReady()
  expect(a.activePet).toBe(ally)
  expect(a.doubles?.firstSelection).toMatchObject({ type: 'use-skill', actor: ally.id })
  expect(a.selectionPet).toBe(reserve)
  const saved = JSON.parse(JSON.stringify(content.snapshot(battle)))
  async function complete(round: Battle) {
    expect(round.setSelection({ ...illegal, pet: lead.id })).toBe(false)
    expect(swap(round.playerA, 0).actor).toBe(reserve.id)
    choose(round.playerB)
    choose(round.playerB)
    await round.waitForInputReady()
    return { state: round.getState(), log: round.getActionLog() }
  }
  const result = await complete(battle)
  await battle.cleanup()
  const restored = content.restore(saved)
  battles.push(restored)
  await start(restored)
  expect(restored.playerA.doubles?.ally).toBe(restored.playerA.team[1])
  expect(await complete(restored)).toEqual(result)
})

it.each([true, false])('keeps the ally active when the human fighter falls (reserve=%s)', async reserve => {
  const battle = escort(reserve)
  const { playerA: a, playerB: b } = battle
  await start(battle)
  a.team[0].currentHp = 1
  choose(a, 'skill_qili')
  choose(b, 'skill_kuaigong')
  choose(b, 'skill_qili')
  await battle.waitForInputReady()
  expect(a.team[0].isAlive).toBe(false)
  expect(a.activePet).toBe(a.team[1])
  if (reserve) {
    expect(battle.currentPhase).toBe(BattlePhase.SwitchPhase)
    expect(swap(a, 2).actor).toBe(a.team[0].id)
    await battle.waitForInputReady()
    expect(a.selectionPet).toBe(a.team[2])
    expect(a.doubles?.firstSelection).toMatchObject({ actor: a.team[1].id })
  } else {
    expect(battle.currentPhase).toBe(BattlePhase.SelectionPhase)
    expect(battle.getAvailableSelection(a.id)).toEqual([])
    expect(a.selection).toMatchObject({ type: 'use-skill', actor: a.team[1].id })
  }
})

it('finishes without another player input when the ally is alone against a controller', async () => {
  const battle = escort(false, true)
  const { playerA: a } = battle
  const host = new LocalBattleSystem(battle, content)
  try {
    await host.ready()
    a.team[0].currentHp = 1
    const command = (await host.getAvailableSelection(a.id)).find(
      action => action.type === 'use-skill' && battle.getSkillByID(action.skill).baseId === 'skill_qili',
    )
    await host.submitAction(command!)
    await host.waitForCompletion()
    expect(battle.status).toBe(BattleStatus.Ended)
    expect(a.team[0].isAlive).toBe(false)
    expect(battle.currentTurn).toBeGreaterThan(1)
  } finally {
    await host.cleanup()
  }
})

it('rejects a runtime restore that would remove the fixed allied slot', async () => {
  const source = new LocalBattleSystem(escort(), content)
  await source.ready()
  const snapshot = await source.createRuntimeSnapshot()
  await source.cleanup()
  const battle = escort()
  const host = new LocalBattleSystem(battle, content)
  try {
    await host.ready()
    const payload = JSON.parse(snapshot.payload)
    for (const node of payload.battle.nodes) delete node.fields.ally
    await expect(host.restoreRuntimeSnapshot({ ...snapshot, payload: JSON.stringify(payload) })).rejects.toThrow(
      'Mismatched allied pet',
    )
    expect(await host.getAvailableSelection(battle.playerA.id)).toContainEqual(
      expect.objectContaining({ type: 'switch-pet', actor: battle.playerA.team[0].id }),
    )
  } finally {
    await host.cleanup()
  }
})

it('checks the opening lineup on an initial snapshot before the ally can be displaced', async () => {
  const battle = escort()
  const { playerA: player } = battle
  const saved = JSON.parse(JSON.stringify(content.snapshot(battle)))
  await battle.cleanup()
  saved.nodes[saved.root.ref].fields.opening = JSON.stringify({
    players: { [player.id]: { activePet: player.team[2].id } },
  })
  expect(() => content.restore(saved)).toThrow('Invalid doubles snapshot ally')
})
