import { expect, it } from 'vitest'
import { z } from 'zod'
import { createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import { BattleMessageType, setGlobalLogger } from '../../engine'
import { loadBasePrototypeData } from './base-metadata'
import fixture from '../fixtures/official-switch.input.json'
import {
  createActionSession,
  defineAction,
  openActionWindow,
  InteractivePhase,
  PhaseManager,
  PhaseState,
  type ActionCheckpoint,
} from '../../systems'

// The run and its members are plain data. All references in actions survive a JSON round trip.
interface Member {
  readonly id: string
  readonly skills: readonly string[]
}
interface Run {
  readonly team: readonly Member[]
  readonly starter: string
  readonly reward?: { readonly id: string; readonly skill: string }
}

function member(run: Run, id: string) {
  const pet = run.team.find(pet => pet.id === id)
  if (!pet) throw new Error('Unknown member')
  return pet
}

function changeSkills(run: Run, pet: Member, skills: readonly string[]): Run {
  return { ...run, team: run.team.map(other => (other === pet ? { ...pet, skills } : other)) }
}

function swap(run: Run, id: string, a: number, b: number): Run {
  const pet = member(run, id)
  const skills = [...pet.skills]
  skills[a] = pet.skills[b]
  skills[b] = pet.skills[a]
  return changeSkills(run, pet, skills)
}

function canReplace(run: Run, id: string, slot: number, skill: string) {
  const pet = run.team.find(p => p.id === id)
  return !!pet?.skills[slot] && !pet.skills.includes(skill)
}

function replace(run: Run, id: string, slot: number, skill: string): Run {
  const pet = member(run, id)
  return changeSkills(run, pet, pet.skills.toSpliced(slot, 1, skill))
}

function lead(run: Run, id: string): Run {
  return { ...run, starter: member(run, id).id }
}

function claim(run: Run, reward: string, id: string, slot: number): Run {
  if (!run.reward || run.reward.id !== reward) throw new Error('Unavailable reward')
  const { team, starter } = replace(run, id, slot, run.reward.skill)
  return { team, starter }
}

const id = z.string().min(1)
const slot = z.int().nonnegative()
const swapSkills = defineAction('swap-skills', z.tuple([id, slot, slot]), swap, {
  canExecute(run, id, a, b) {
    const pet = run.team.find(p => p.id === id)
    return a !== b && !!pet?.skills[a] && !!pet.skills[b]
  },
})
const setStarter = defineAction('set-starter', z.tuple([id]), lead, {
  canExecute: (run, id) => run.team.some(pet => pet.id === id),
})
const takeReward = defineAction('take-reward', z.tuple([id, id, slot]), claim, {
  canExecute: (run, reward, id, slot) => run.reward?.id === reward && canReplace(run, id, slot, run.reward.skill),
})
const replaceSkill = defineAction('replace-skill', z.tuple([id, slot, id]), replace, { canExecute: canReplace })

function initial(): ActionCheckpoint<Run> {
  return {
    window: 'rules-v1/encounter-3/reward',
    sequence: 0,
    state: {
      team: [
        { id: 'a', skills: ['tap', 'guard'] },
        { id: 'b', skills: ['wave', 'heal'] },
      ],
      starter: 'a',
      reward: { id: 'offer-1', skill: 'charge' },
    },
  }
}

function expedition() {
  return createActionSession([setStarter])
}

function choosingMove(save: ActionCheckpoint<Run>, session = expedition()) {
  return session.open(save, { disable: [setStarter] })
}

function rewards(save: ActionCheckpoint<Run>, session = expedition()) {
  return session.open(save, { actions: [swapSkills, takeReward], complete: run => !run.reward })
}

type Input = ReturnType<typeof rewards>
class RewardPhase extends InteractivePhase<ActionCheckpoint<Run>, Input> {
  readonly opened = Promise.withResolvers<Input>()
  protected createContext() {
    return rewards(this.host)
  }
  protected executeOperation() {
    const input = this.context!
    this.opened.resolve(input)
    return input.done
  }
  protected override onCancel() {
    this.context?.close()
  }
}

async function startRewards(save: ActionCheckpoint<Run>) {
  const manager = new PhaseManager(save)
  const phase = new RewardPhase(save)
  const running = manager.runAsync(phase)
  const input = await phase.opened.promise
  return { input, manager, phase, running }
}

it('edits a team repeatedly during one phase, recording only accepted external actions', async () => {
  const start = initial()
  const { input, manager, phase, running } = await startRewards(start)
  expect(phase.state).toBe(PhaseState.Executing)

  input.execute(swapSkills('b', 0, 1))
  input.execute(setStarter('b'))
  expect(input.checkpoint.state.team[1].skills).toEqual(['heal', 'wave'])
  expect(input.checkpoint.state.starter).toBe('b')
  expect(manager.getCurrentPhase()).toBe(phase)
  expect(phase.state).toBe(PhaseState.Executing)
  const save = JSON.parse(JSON.stringify(input.checkpoint))

  input.execute(takeReward('offer-1', 'b', 1))
  expect(() => input.execute(setStarter('a'))).toThrow(/closed/)
  expect((await running).success).toBe(true)
  expect(input.checkpoint.state.team[1].skills).toEqual(['heal', 'charge'])
  expect(input.checkpoint.state.reward).toBeUndefined()
  expect(input.records.map(record => record.id)).toEqual(['swap-skills', 'set-starter', 'take-reward'])
  expect(start).toEqual(initial())
  await manager.cleanup()

  const records = JSON.parse(JSON.stringify(input.records))
  const replay = rewards(initial())
  for (const record of records) replay.replay(record)
  expect(replay.checkpoint).toEqual(input.checkpoint)
  const resumed = rewards(save)
  for (const record of records.slice(save.sequence)) resumed.replay(record)
  expect(resumed.checkpoint).toEqual(replay.checkpoint)
  expect(resumed.records).toEqual(records.slice(2))
})

it('scopes shared actions to a single run and restores them after the battle window', async () => {
  const session = expedition()
  const other = expedition().open(initial())
  const { team, starter } = initial().state
  const previous = session.open({ window: 'rules-v1/encounter-3/setup', sequence: 0, state: { team, starter } })
  previous.execute(setStarter('b'))
  const choosing = choosingMove(
    {
      window: 'rules-v1/encounter-3/selection-1',
      state: previous.checkpoint.state,
      sequence: 0,
    },
    session,
  )
  expect(choosing.offers(swapSkills)).toBe(false)
  expect(choosing.offers(setStarter)).toBe(false)
  expect(choosing.offers(takeReward)).toBe(false)
  await previous.done
  expect(previous.offers(setStarter)).toBe(false)
  expect(() => previous.execute(setStarter('a'))).toThrow(/closed/)
  other.execute(setStarter('b'))
  expect(other.checkpoint.state.starter).toBe('b')
  other.close()

  const save = JSON.parse(JSON.stringify(choosing.checkpoint))
  const restored = choosingMove(save)
  for (const input of [choosing, restored]) {
    for (const action of [
      setStarter('a'),
      swapSkills('a', 0, 1),
      swapSkills('b', 0, 1),
      takeReward('offer-1', 'b', 0),
    ]) {
      expect(() => input.replay({ window: save.window, sequence: 0, ...action })).toThrow(/Unavailable/)
    }
    expect(input.records).toEqual([])
    expect(input.checkpoint).toEqual(save)
  }
  restored.close()

  const reward = rewards(
    { ...initial(), state: { ...choosing.checkpoint.state, reward: initial().state.reward } },
    session,
  )
  expect(reward.offers(setStarter)).toBe(true)
  expect(reward.offers(takeReward)).toBe(true)
  expect(reward.offers(swapSkills)).toBe(true)
  expect(() => choosing.replay({ window: save.window, sequence: 0, ...swapSkills('b', 0, 1) })).toThrow(/closed/)
  reward.execute(swapSkills('b', 0, 1))
  reward.execute(setStarter('a'))
  reward.execute(takeReward('offer-1', 'b', 1))
  expect(reward.checkpoint.state.starter).toBe('a')
  expect(reward.checkpoint.state.team[1].skills).toEqual(['heal', 'charge'])
})

it('keeps the active window when a phase tries to shadow a shared action', () => {
  const session = expedition()
  const input = session.open(initial())
  const shadow = defineAction(setStarter.id, z.tuple([id]), lead)
  expect(() => session.open(initial(), { disable: [setStarter], actions: [shadow] })).toThrow(/override/)
  input.execute(setStarter('b'))
  expect(input.checkpoint.state.starter).toBe('b')
  input.close()
})

it('shares the same operation with an internal rule and another window without granting it during rewards', () => {
  const start = initial()
  const input = rewards(start)
  const teaching = expedition().open({ ...start, window: 'rules-v1/tutor' }, { actions: [replaceSkill] })
  expect(teaching.canExecute(replaceSkill('a', 0, 'charge'))).toBe(true)
  teaching.execute(replaceSkill('a', 0, 'charge'))
  expect(teaching.canExecute(replaceSkill('a', 0, 'charge'))).toBe(false)
  input.execute(takeReward('offer-1', 'a', 0))
  expect(input.checkpoint.state.team).toEqual(teaching.checkpoint.state.team)
  expect(teaching.records.map(record => record.id)).toEqual(['replace-skill'])
  expect(input.records.map(record => record.id)).toEqual(['take-reward'])
  teaching.close()
})

it('rejects stale, malformed, unauthorized and invalid inputs without advancing the window', () => {
  const start = initial()
  const input = rewards(start)
  const entry = { window: start.window, sequence: 0, ...setStarter('b') }
  for (const invalid of [
    { ...entry, window: 'rules-v1/encounter-2/reward' },
    { ...entry, sequence: 1 },
    { ...entry, args: [123] },
    { ...entry, ...replaceSkill('a', 0, 'anything') },
    { ...entry, ...takeReward('unknown', 'a', 1) },
    { ...entry, ...takeReward('offer-1', 'b', 19) },
  ])
    expect(() => input.replay(invalid)).toThrow()
  expect(input.canExecute(setStarter('missing'))).toBe(false)
  expect(input.canExecute(swapSkills('a', 1, 1))).toBe(false)
  expect(input.canExecute(takeReward('unknown', 'a', 1))).toBe(false)
  expect(input.canExecute(takeReward('offer-1', 'b', 19))).toBe(false)
  expect(input.canExecute(takeReward('offer-1', 'b', 1))).toBe(true)
  expect(() => input.execute(setStarter('missing'))).toThrow('Illegal action')
  expect(input.records).toEqual([])
  expect(input.checkpoint).toEqual(initial())
  input.replay(entry)
  expect(() => input.replay(entry)).toThrow(/sequence/)
  expect(input.records).toEqual([entry])
})

it('rejects nested submissions and ambiguous definitions before they can duplicate an input', () => {
  const start = initial()
  expect(() => openActionWindow(start, [setStarter, setStarter], () => false)).toThrow(/duplicate/)
  const nested = defineAction('nested', z.tuple([]), (run: Run): Run => {
    input.execute(setStarter('b'))
    return run
  })
  const input = openActionWindow(start, [nested, setStarter], () => false)
  expect(() => input.execute(nested())).toThrow(/Nested/)
  expect(input.checkpoint).toEqual(initial())
  expect(input.records).toEqual([])
  input.execute(setStarter('b'))
  expect(input.records).toHaveLength(1)
})

it('closes a cancelled phase and restores its progress with a fresh input handle', async () => {
  const { input, manager, running } = await startRewards(initial())
  input.execute(setStarter('b'))
  await manager.cancelAll()
  expect((await running).state).toBe(PhaseState.Cancelled)
  expect(() => input.execute(setStarter('a'))).toThrow(/closed/)
  const restored = rewards(JSON.parse(JSON.stringify(input.checkpoint)))
  restored.execute(takeReward('offer-1', 'b', 0))
  expect(restored.checkpoint.state.starter).toBe('b')
  expect(restored.records[0].sequence).toBe(1)
  await manager.cleanup()
})

it('uses the restored starter and newly learned skill on turn one of the next battle', async () => {
  setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} })
  const teams = structuredClone(fixture.teams).map((team, index) => ({ ...team, id: String(index).repeat(21) }))
  teams[0].team[1].skills.push('skill_jianying')
  const setup: ActionCheckpoint<Run> = {
    window: 'rules-v1/encounter-4/reward',
    sequence: 0,
    state: {
      team: teams[0].team.map(pet => ({ id: pet.name, skills: pet.skills })),
      starter: 'lead',
      reward: { id: 'offer-2', skill: 'skill_paida' },
    },
  }

  const live = rewards(setup)
  live.execute(swapSkills('reserve', 0, 1))
  live.execute(setStarter('reserve'))
  live.execute(takeReward('offer-2', 'reserve', 0))
  const session = expedition()
  const replay = rewards(setup, session)
  for (const record of JSON.parse(JSON.stringify(live.records))) replay.replay(record)
  const run = replay.checkpoint.state
  const roster = [member(run, run.starter), ...run.team.filter(pet => pet.id !== run.starter)]
  teams[0].team = roster.map(pet => ({
    ...teams[0].team.find(entry => entry.name === pet.id)!,
    skills: [...pet.skills],
  }))

  const content = createOfficialContent(loadBasePrototypeData(), 'actions/1')
  const [a, b] = content.parsePlayers(teams)
  const battle = content.createBattle(a, b, { rngSeed: 201, timerConfig: { enabled: false } })
  const used: string[] = []
  battle.on(BattleMessageType.SkillUse, message => {
    if (message.data.user === a.activePet.id) used.push(message.data.baseSkill)
  })
  const running = battle.startBattle().catch(error => {
    if (error.message !== 'Battle cancelled') throw error
  })
  try {
    await battle.waitForInputReady()
    expect(a.activePet.name).toBe('reserve')
    expect(a.activePet.skills.map(skill => skill.baseId)).toEqual(['skill_paida', 'skill_shuipao'])
    const selected = a.getAvailableSkills()[0]
    const planning = choosingMove({ window: 'rules-v1/encounter-5/selection-1', sequence: 0, state: run }, session)
    expect(planning.offers(swapSkills)).toBe(false)
    // @ts-expect-error Simulate a stale caller bypassing the selection window's input type.
    expect(() => planning.execute(swapSkills('reserve', 0, 1))).toThrow(/Unavailable/)
    expect(planning.records).toEqual([])
    expect(planning.checkpoint.state.team[1].skills).toEqual(['skill_paida', 'skill_shuipao'])
    expect(a.activePet.skills[0].id).toBe(selected.skill)
    expect(battle.getActionLog()).toEqual([])
    expect(battle.setSelection(selected)).toBe(true)
    planning.close()
    expect(battle.setSelection(b.getAvailableSkills()[0])).toBe(true)
    await battle.waitForInputReady()
    expect(used).toEqual(['skill_paida'])
    expect(battle.getActionLog()).toHaveLength(2)
  } finally {
    await battle.cleanup()
    await running
  }
})
