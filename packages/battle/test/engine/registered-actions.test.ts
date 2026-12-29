import { afterEach, expect, it, vi } from 'vitest'
import { createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import {
  BattleMessageType,
  ContextPhase,
  EffectTrigger,
  RageContext,
  RegisteredActionContext,
  changeRage,
  chooseAction,
  setGlobalLogger,
  type Battle,
  defineBattleAction,
} from '../../engine'
import { LocalBattleSystem } from '../../host'
import { defineEffects } from '../../authoring'
import { InteractivePhase, PhaseManager } from '../../systems'
import { engineEffect, makeScenario } from './scenario'
import { strike } from './original-pet-battle'
import { catalogFor } from './snapshot-host'
import { loadBasePrototypeData } from './base-metadata'
import input from '../fixtures/official-switch.input.json'

setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} })
const id = 'expedition:capture'

// Example rules only. A successful throw ends this encounter.
class CaptureContext extends RegisteredActionContext {
  spent = 0
  roll?: number
  captured?: string
}

class CapturePhase extends ContextPhase<CaptureContext> {
  protected executeOperation() {
    const event = this.event
    const { player, battle, choice } = event
    const opponent = battle.getOpponent(player)
    const [mode, slot] = choice.option.split('/')
    const target = opponent.team[Number(slot)]
    if (target !== opponent.activePet || !target.isAlive || !event.pet.isAlive || player.activePet !== event.pet) return
    if (mode === 'boosted') {
      if (player.currentRage < 5) return
      const payment = new RageContext(event, player, 'effect', 'reduce', 5)
      changeRage(payment)
      event.spent = payment.rageSpent
      if (event.spent !== 5 || battle.victor) return
    }
    event.roll = battle.random()
    if (mode === 'boosted' || event.roll < 0.3) {
      event.captured = target.originalSpecies.id
      battle.declareVictory(player)
    }
  }
}

const capture = defineBattleAction({
  id,
  doubles: 'team',
  options(player) {
    const opponent = player.battle!.getOpponent(player)
    const slot = opponent.team.indexOf(opponent.activePet)
    return ['normal', 'boosted'].map(mode => mode + '/' + slot)
  },
  canExecute(player, option) {
    return !option.startsWith('boosted/') || player.currentRage >= 5
  },
  prepare(turn, player, choice) {
    return new CapturePhase(new CaptureContext(turn, player, choice, 10))
  },
})

const running = new Map<Battle, Promise<void>>()
afterEach(async () => {
  for (const [battle, done] of running) {
    await battle.cleanup()
    await done
  }
  running.clear()
})

async function start(battle: Battle, resume = false) {
  battle.phaseManager.enablePhaseHistory()
  running.set(
    battle,
    (resume ? battle.resumeBattle() : battle.startBattle()).catch(error => {
      if (error.message !== 'Battle cancelled') throw error
    }),
  )
  await battle.waitForInputReady()
}

function actions(battle: Battle, player = battle.playerA) {
  return battle.getAvailableSelection(player.id).filter(option => option.type === 'action')
}

function attempt(battle: Battle) {
  const phases = battle.phaseManager.getAllPhases().filter(phase => phase instanceof CapturePhase)
  expect(phases).toHaveLength(1)
  return phases[0].event
}

it('rechecks a registered option when its cost becomes unaffordable', async () => {
  const fixture = makeScenario()
  const { battle, a } = fixture
  a.turnActions = catalogFor(fixture).registerAction(capture).resolveActions([id])
  await start(battle)
  a.currentRage = 5
  const boosted = actions(battle).find(action => action.option.startsWith('boosted/'))!
  expect(battle.canExecute(boosted)).toBe(true)
  a.currentRage = 4
  expect(actions(battle)).not.toContainEqual(boosted)
  expect(capture.canExecute(a, [boosted.option])).toBe(false)
  expect(battle.canExecute(boosted)).toBe(false)
  expect(battle.setSelection(boosted)).toBe(false)
  expect(battle.getActionLog()).toEqual([])
})

it('offers only granted actions and applies the same option restrictions to controllers and manual input', async () => {
  const fixture = makeScenario()
  const { battle, a, b } = fixture
  const catalog = catalogFor(fixture).registerAction(capture).seal()
  a.turnActions = catalog.resolveActions([id])
  const effects = defineEffects({
    effect_skill_disable_boosted_throw: {
      triggers: [EffectTrigger.OnDetermineSelections],
      apply: ctx =>
        ctx.ops.disableSelections(o => o.type === 'action' && o.action === id && o.option.startsWith('boosted/')),
    },
  })
  a.activePet.skills[0].effects.push(engineEffect(effects.effect_skill_disable_boosted_throw))
  await start(battle)
  expect(actions(battle, b)).toEqual([])
  const normal = { player: a.id, type: 'action', action: id, option: 'normal/0' } as const
  expect(actions(battle)).toEqual([normal])
  const disabled = { ...normal, option: 'boosted/0' }
  expect(() => chooseAction(a, { decide: () => disabled })).toThrow(/unavailable/)
  expect(chooseAction(a, { decide: ctx => ctx.actions.find(o => o.type === 'action')! })).toEqual(normal)
  for (const choice of [
    disabled,
    { ...normal, action: 'missing' },
    { ...normal, player: b.id },
    { ...normal, option: 'normal/1' },
  ])
    expect(battle.setSelection(choice)).toBe(false)
  expect(battle.getActionLog()).toEqual([])
  const extra = { ...normal, forceSuccess: true }
  expect(battle.setSelection(extra)).toBe(true)
  expect(a.selection).toEqual(normal)
  expect(JSON.stringify(battle.getActionLog())).not.toContain('forceSuccess')
})

it('commits a choice immediately but never prepares it if the other side surrenders', async () => {
  const fixture = makeScenario()
  const { battle, a, b } = fixture
  const prepare = vi.fn(capture.prepare)
  const action = defineBattleAction({ id, options: capture.options, prepare })
  const catalog = catalogFor(fixture).registerAction(action)
  expect(() => catalog.registerAction(capture)).toThrow(/Duplicate turn action/)
  a.turnActions = catalog.resolveActions([id])
  await start(battle)
  const choice = actions(battle)[1]
  const before = a.currentRage
  expect(battle.setSelection(choice)).toBe(true)
  expect(a.selection).toEqual(choice)
  expect(prepare).not.toHaveBeenCalled()
  const surrender = { type: 'surrender', player: b.id } as const
  expect(battle.setSelection(surrender)).toBe(true)
  expect(battle.victor).toBe(a)
  await running.get(battle)
  expect(prepare).not.toHaveBeenCalled()
  expect(a.currentRage).toBe(before)
  expect(battle.currentTurn).toBe(0)
  expect(battle.getActionLog().map(entry => entry.selection)).toEqual([choice, surrender])
})

it('locks the original target and skips payment and the capture draw after a faster switch', async () => {
  const fixture = makeScenario()
  const { battle, a, b } = fixture
  a.turnActions = catalogFor(fixture).registerAction(capture).resolveActions([id])
  await start(battle)
  expect(battle.setSelection(actions(battle)[1])).toBe(true)
  expect(battle.setSelection(b.getAvailableSwitch()[0])).toBe(true)
  await battle.waitForInputReady()
  expect(b.activePet).toBe(b.team[1])
  const event = attempt(battle)
  expect(event.spent).toBe(0)
  expect(event.roll).toBeUndefined()
  expect(event.parent.appledContexts).toContain(event)
  expect(actions(battle).map(o => o.option)).toEqual(['normal/1', 'boosted/1'])
})

const solo = defineBattleAction({ id: 'solo', options: capture.options, prepare: capture.prepare })
const content = createOfficialContent(loadBasePrototypeData(), 'actions/1', { actions: [capture, solo] })
function encounter(format: 'singles' | 'doubles' = 'singles', action = id) {
  const teams = structuredClone(input.teams).map((team, index) => ({ ...team, id: String(index).repeat(21) }))
  if (format === 'singles') teams[1].team = teams[1].team.slice(0, 1)
  const [a, b] = content.parsePlayers(teams, { actions: { [teams[0].id]: [action] } })
  const battle = content.createBattle(a, b, {
    format,
    rngSeed: format === 'doubles' ? 209 : 201,
    timerConfig: { enabled: false },
    opening:
      format === 'doubles'
        ? { pets: { [a.team[1].id]: { marks: [{ baseId: 'mark_chenmo', duration: 2 }] } } }
        : undefined,
  })
  a.currentRage = b.currentRage = 100
  return battle
}

it('requires a doubles grant and closes the team action after the first pet commits', async () => {
  expect(() => encounter('doubles', solo.id)).toThrow(/does not support doubles/)
  const battle = encounter('doubles')
  await start(battle)
  const a = battle.playerA
  const [choice] = actions(battle)
  expect(battle.canExecute(choice)).toBe(true)
  expect(battle.setSelection(a.getAvailableSkills()[0])).toBe(true)
  expect(a.selectionPet).toBe(a.team[1])
  expect(actions(battle)).toEqual([])
  expect(battle.setSelection(choice)).toBe(false)
  expect(battle.getActionLog()).toHaveLength(1)
})

it('resumes one team action, allowing only the opposing pets to attack and advancing both action windows', async () => {
  const battle = encounter('doubles')
  await start(battle)
  const [choice] = actions(battle)
  expect(battle.setSelection(choice)).toBe(true)
  expect(battle.getAvailableSelection(battle.playerA.id)).toEqual([])
  const saved = JSON.parse(JSON.stringify(content.snapshot(battle)))
  const restoreWindow = battle.decisionWindow
  const resolve = async (current: Battle) => {
    const { playerA: a, playerB: b } = current
    const attacks: string[] = []
    current.registerListener(message => {
      if (message.type === BattleMessageType.SkillUse) attacks.push(message.data.user)
    })
    expect(current.decisionWindow).toBe(restoreWindow)
    expect(current.setSelection(choice)).toBe(false)
    expect(current.setSelection(b.getAvailableSkills()[0])).toBe(true)
    expect(current.setSelection(b.getAvailableSkills()[0])).toBe(true)
    await current.waitForInputReady()
    expect(attempt(current).roll).toBeGreaterThanOrEqual(0.3)
    expect(attacks.sort()).toEqual(b.team.map(pet => pet.id).sort())
    expect(a.team[1].marks.find(mark => mark.baseId === 'mark_chenmo')?.duration).toBe(1)
    expect(current.getActionLog()).toHaveLength(3)
    expect(actions(current)).toHaveLength(2)
    return { inputs: current.getActionLog(), state: current.getState(), next: current.random() }
  }
  const expected = await resolve(battle)
  await battle.cleanup()
  running.delete(battle)
  const invalid = structuredClone(saved)
  const player = invalid.nodes[invalid.nodes[invalid.root.ref].fields.playerA.ref]
  invalid.nodes[player.fields.doubles.ref].fields.firstSelection = player.fields.selection
  expect(() => content.restore(invalid)).toThrow(/Invalid doubles snapshot team action/)
  const restored = content.restore(saved)
  await start(restored, true)
  expect(await resolve(restored)).toEqual(expected)
})

async function finish(battle: Battle) {
  expect(battle.setSelection(battle.playerB.getAvailableSkills()[0])).toBe(true)
  await running.get(battle)
  const event = attempt(battle)
  expect(event.spent).toBe(5)
  expect(event.captured).toBe(battle.playerB.activePet.originalSpecies.id)
  expect(battle.victor).toBe(battle.playerA)
  return { captured: event.captured!, roll: event.roll, next: battle.random(), inputs: battle.getActionLog() }
}

it.each([1, 2])('can win against a promoted opponent with %i active pet(s) using one team action', async count => {
  const battle = encounter('doubles')
  await start(battle)
  const { playerA: a, playerB: b } = battle
  strike(battle, a.activePet, b.activePet, 9999)
  if (count === 1) strike(battle, b.activePet, a.activePet, 9999)
  expect(a.activePets).toHaveLength(count)
  expect(b.activePet).toBe(b.team[1])
  const choice = actions(battle).find(option => option.option === 'boosted/1')!
  expect(battle.setSelection(choice)).toBe(true)
  const result = await finish(battle)
  expect(attempt(battle).pet).toBe(a.activePet)
  expect(result.inputs).toHaveLength(2)
})

it('rebinds a committed action from its catalog and reproduces settlement and RNG', async () => {
  const battle = encounter()
  await start(battle)
  expect(actions(battle).map(o => o.option)).toEqual(['normal/0', 'boosted/0'])
  expect(battle.setSelection(actions(battle)[1])).toBe(true)
  const save = JSON.parse(JSON.stringify(content.snapshot(battle)))
  const missing = createOfficialContent(loadBasePrototypeData(), 'actions/1')
  const expected = await finish(battle)
  await battle.cleanup()
  running.delete(battle)
  expect(() => missing.restore(save)).toThrow(/turn action/)
  const invalid = structuredClone(save)
  const root = invalid.nodes[invalid.root.ref]
  const player = invalid.nodes[root.fields.playerA.ref]
  invalid.nodes[player.fields.selection.ref].fields.option = 'boosted/42'
  expect(() => content.restore(invalid)).toThrow(/Invalid saved turn action/)
  const restored = content.restore(save)
  await start(restored, true)
  expect(await finish(restored)).toEqual(expected)
})

// Outside Battle the answers need not fit in PlayerSelection, or be enumerated together.
interface Progress {
  team: { species: string; name: string }[]
  pending?: { species: string; slot?: number }
}
interface RecruitInput {
  replace(team: readonly string[]): Promise<number>
  name(species: string): Promise<string>
}
class Expedition {
  readonly phases = new PhaseManager<Expedition>(this)
  constructor(
    readonly progress: Progress,
    readonly input: RecruitInput,
  ) {}
  recruit() {
    return this.phases.runAsync(new RecruitPhase(this))
  }
}
class RecruitPhase extends InteractivePhase<Expedition, NonNullable<Progress['pending']>> {
  private readonly cancelled = Promise.withResolvers<undefined>()
  protected override onCancel() {
    this.cancelled.resolve(undefined)
  }
  protected createContext() {
    const pending = this.host.progress.pending
    if (!pending) throw new Error('No pending recruit')
    return pending
  }
  protected async executeOperation() {
    const pending = this.context!
    const { progress, input } = this.host
    const slot =
      pending.slot ?? (await Promise.race([input.replace(progress.team.map(pet => pet.name)), this.cancelled.promise]))
    if (slot === undefined || this.isCancelled()) return
    if (!Number.isSafeInteger(slot) || !progress.team[slot]) throw new Error('Invalid replacement slot')
    pending.slot = slot
    const name = await Promise.race([input.name(pending.species), this.cancelled.promise])
    if (name === undefined || this.isCancelled()) return
    if (!name.trim()) throw new Error('Missing name')
    progress.team[slot] = { species: pending.species, name }
    delete progress.pending
  }
}

it('hands a settled capture to local prompts and resumes at naming without replaying the turn or slot prompt', async () => {
  const battle = encounter()
  battle.phaseManager.enablePhaseHistory()
  const host = new LocalBattleSystem(battle, content)
  const accepted: unknown[] = []
  host.onInputAccepted(({ selection }) => accepted.push(selection))
  let captured: string
  try {
    await host.ready()
    const choices = await host.getAvailableSelection(battle.playerA.id)
    const boosted = choices.find(o => o.type === 'action' && o.option === 'boosted/0')!
    const submitted = { ...boosted, extra: () => {} }
    await host.submitAction(submitted)
    expect(accepted).toEqual([boosted])
    await host.submitAction(battle.playerB.getAvailableSkills()[0])
    await host.waitForCompletion()
    captured = attempt(battle).captured!
    expect(captured).toBe(battle.playerB.activePet.originalSpecies.id)
  } finally {
    await host.cleanup()
  }

  const naming = Promise.withResolvers<void>()
  const late = Promise.withResolvers<string>()
  const run = new Expedition(
    { team: [{ species: 'starter', name: 'First' }], pending: { species: captured } },
    {
      async replace(team) {
        expect(team).toEqual(['First'])
        return 0
      },
      name(species) {
        expect(species).toBe(captured)
        naming.resolve()
        return late.promise
      },
    },
  )
  const recruiting = run.recruit()
  await Promise.race([naming.promise, recruiting])
  expect(run.progress.pending).toEqual({ species: captured, slot: 0 })
  const saved = JSON.parse(JSON.stringify(run.progress))
  await run.phases.cancelAll()
  await recruiting
  late.resolve('Too late')
  await run.phases.cleanup()
  expect(run.progress).toEqual(saved)

  const resumed = new Expedition(saved, {
    async replace() {
      throw new Error('Repeated prompt')
    },
    async name() {
      return 'New friend'
    },
  })
  expect((await resumed.recruit()).success).toBe(true)
  expect(resumed.progress).toEqual({ team: [{ species: captured, name: 'New friend' }] })
  await resumed.phases.cleanup()
})
