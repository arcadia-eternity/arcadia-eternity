import { jointAction } from '../fusion'
import { changeRage } from './rage'
import { EffectTrigger, BattleMessageType, type PlayerSelection } from '@arcadia-eternity/const'
import { ContextPhase, InteractivePhase, PhaseState } from './base'
import { TurnContext, RageContext, SwitchPetContext, UseSkillContext, RegisteredActionContext } from '../context'
import { SkillPhase } from './skill'
import { SwitchPetPhase } from './switch'
import { MarkCleanupPhase } from './MarkCleanupPhase'
import { MarkUpdatePhase, updateActionMarks } from './MarkUpdatePhase'
import { withMarkAction } from '../markClock'
import type { Battle } from '../battle'
import { requireBattleInteger } from '../numericDomain'
import type { Player } from '../player'
import type { Pet } from '../pet'

interface ScheduledWindow {
  player: Player
  pet: Pet
  phase: ReturnType<typeof prepareAction>
}

/**
 * TurnPhase handles turn execution operations
 * Corresponds to TurnContext and replaces performTurn logic
 */
export class TurnPhase extends InteractivePhase<TurnContext> {
  constructor(battle: Battle, id?: string) {
    super(battle, id)
  }

  protected createContext(): TurnContext {
    return new TurnContext(this.battle)
  }

  protected async executeOperation(): Promise<void> {
    const context = this._context!

    // Execute the turn operation logic (extracted from performTurn)
    // Note: executeTurnOperation is synchronous but we wrap it in async
    this.battle.executionBudget.run(nextTurn(this.battle), () => executeTurnOperation(context, this.battle))
  }
}

/**
 * Extracted turn operation logic from Battle.performTurn
 * This function contains the core turn execution logic
 */
export function executeTurnOperation(context: TurnContext, battle: Battle): void {
  if (!battle.playerA.selection || !battle.playerB.selection) {
    throw new Error('有人还未选择好！')
  }

  battle.currentTurn = nextTurn(battle)

  battle.emitMessage(
    BattleMessageType.TurnStart,
    {
      turn: battle.currentTurn,
    },
    context,
  )

  // Process player selections and create phases for queuing
  const scheduled: ScheduledWindow[] = []

  for (const player of [battle.playerA, battle.playerB]) {
    const first = player.doubles?.firstSelection
    const choices = first ? [first, player.selection] : [player.selection]
    const pets = player.activePets
    // A team action consumes the rear pet's window too. Tick its action clocks as
    // for an ordinary wait without recording a second input or preparing a second phase.
    if ((player.selection?.type === 'action' || jointAction(player, player.selection)) && pets.length === 2 && !first)
      choices.push({ type: 'do-nothing', player: player.id, actor: pets[1].id })
    if (choices.length !== pets.length) throw new Error('Expected one choice per active pet')
    for (const [index, pet] of pets.entries()) {
      if (battle.victor) break
      const selection = choices[index]!
      if (selection.type === 'surrender') {
        battle.abandonPlayer(selection.player)
        return
      }
      const phase = prepareAction(context, player, pet, selection)
      if (phase?.event instanceof UseSkillContext) battle.applyEffects(phase.event, EffectTrigger.BeforeSort)
      scheduled.push({ player, pet, phase })
    }
  }

  scheduled.sort(compareActions)

  // Keep the legacy context views aligned with the actual phase schedule.
  // Planned contexts use pop order; applied contexts use dispatch order, including the current attempt.
  context.contexts.push(...scheduled.flatMap(({ phase }) => (phase ? [phase.event] : [])).reverse())
  context.contextQueue = [...context.contexts]

  try {
    if (battle.victor) return
    battle.applyEffects(context, EffectTrigger.TurnStart)

    // Execute all phases in sorted order
    const acted = battle.format === 'doubles' ? new Set<Player>() : undefined
    for (const { player, pet, phase } of scheduled) {
      if (battle.victor) return
      // Turn-start effects may have replaced the actor after the schedule was built.
      if (battle.fusion && !player.team.includes(pet)) {
        if (phase) context.contextQueue.pop()
        continue
      }
      if (player.doubles) {
        // A side with living reserves still gets a turn boundary before the replacement prompt.
        if (!battle.playerA.activePet.isAlive || !battle.playerB.activePet.isAlive) {
          context.contextQueue.length = 0
          break
        }
        if (!pet.isActive()) {
          if (phase) context.contextQueue.pop()
          continue
        }
      }
      const playerId = acted?.has(player) ? undefined : player.id
      acted?.add(player)
      withMarkAction(battle, { pet: player.doubles ? pet : player.activePet, playerId }, boundary => {
        if (phase) {
          context.contextQueue.pop()
          if (phase.event instanceof RegisteredActionContext) context.appledContexts.push(phase.event)
          if (!(phase.event instanceof UseSkillContext && phase.event.replacedByReaction))
            battle.phaseManager.run(phase)
        }
        if (!battle.victor) updateActionMarks(context, boundary)
      })
      battle.phaseManager.run(new MarkCleanupPhase(battle, context))
    }

    // Apply TurnEnd effects before adding rage (correct timing)
    if (battle.victor) return
    if (acted && [battle.playerA, battle.playerB].some(side => !side.team.some(member => member.isAlive))) return
    battle.applyEffects(context, EffectTrigger.TurnEnd)
    if (battle.victor) return
    // Doubles grants turn rage after the end-of-round lineup is settled.
    if (battle.format !== 'doubles') addTurnRage(context)
    updateTurnMark(context, 'turnEnd')
    battle.phaseManager.run(new MarkCleanupPhase(battle, context))
  } finally {
    battle.emitMessage(
      BattleMessageType.TurnEnd,
      {
        turn: battle.currentTurn,
      },
      context,
    )
  }
}

/**
 * Grant the per-turn gain to each active fighter at the format’s turn boundary.
 */
export function addTurnRage(context: TurnContext): void {
  const battle = context.battle
  for (const player of [battle.playerA, battle.playerB]) {
    if (battle.victor) return
    for (const pet of player.activePets) {
      changeRage(new RageContext(context, pet, 'turn', 'add', pet.stat.ragePerTurn))
    }
  }
  if (battle.format === 'doubles') {
    updateTurnMark(context, 'turnRage')
    battle.phaseManager.run(new MarkCleanupPhase(battle, context))
  }
}

function updateTurnMark(context: TurnContext, boundary: 'turnEnd' | 'turnRage'): void {
  const battle = context.battle
  // In doubles, replacements happen between turn end and the next rage grant.
  // Count rage-based durations on the lineup that actually received the grant.
  const allMarks = [
    ...battle.marks, // Battle-level marks (weather, etc.)
    ...battle.playerA.marks,
    ...battle.playerB.marks,
    ...battle.playerA.activePets.flatMap(pet => pet.marks),
    ...battle.playerB.activePets.flatMap(pet => pet.marks),
  ]

  // Update each mark using MarkUpdatePhase
  for (const mark of allMarks) {
    if (battle.victor) return
    if (!mark.isActive || mark.actionClock) continue
    const tick = battle.format === 'doubles' && mark.tags.includes('duration:turn-rage') ? 'turnRage' : 'turnEnd'
    if (tick === boundary) battle.phaseManager.run(new MarkUpdatePhase(battle, context, mark))
  }
}

/** Build the turn schedule only after both choices have been committed or restored. */
function prepareAction(turn: TurnContext, player: Player, pet: Pet, choice: PlayerSelection) {
  switch (choice.type) {
    case 'use-skill': {
      const skill = turn.battle.getSkillByID(choice.skill)
      const event = new UseSkillContext(turn, player, pet, skill.target, skill)
      const plan = player.doubles?.fusionPartners?.get(skill.id)
      if (typeof plan === 'object') event.fieldPlan = plan
      return new SkillPhase(event)
    }
    case 'switch-pet':
      return new SwitchPetPhase(new SwitchPetContext(turn, player, turn.battle.getPetByID(choice.pet), pet))
    case 'action': {
      const definition = player.turnActions?.get(choice.action)
      if (!definition) throw new Error('Unknown turn action')
      const selection = Object.freeze({ ...choice })
      const phase = definition.prepare(turn, player, selection)
      if (
        !(phase instanceof ContextPhase) ||
        phase.interactive ||
        phase.battle !== turn.battle ||
        phase.state !== PhaseState.Pending ||
        phase.context !== undefined ||
        !(phase.event instanceof RegisteredActionContext) ||
        phase.event.parent !== turn ||
        phase.event.player !== player ||
        phase.event.choice !== selection
      )
        throw new Error('Invalid turn action phase')
      return phase
    }
    case 'do-nothing':
      return undefined
    default:
      throw new Error('Expected a turn choice')
  }
}

function compareActions(a: ScheduledWindow, b: ScheduledWindow): number {
  const first = a.phase?.event
  const second = b.phase?.event
  if (first instanceof SwitchPetContext) return second instanceof SwitchPetContext ? 0 : -1
  if (second instanceof SwitchPetContext) return 1
  const priorityA = first?.priority ?? 0
  const priorityB = second?.priority ?? 0
  if (priorityA !== priorityB) return priorityA > priorityB ? -1 : 1
  return actionSpeed(b) - actionSpeed(a)
}

function actionSpeed(window: ScheduledWindow) {
  const event = window.phase?.event
  const speed = window.pet.actualStat.spe
  if (event instanceof UseSkillContext && event.fieldPlan?.speed === 'slower') {
    const partner = window.player.battle?.petMap.get(event.fieldPlan.partner)
    if (partner) return Math.min(speed, partner.actualStat.spe)
  }
  return speed
}

function nextTurn(battle: Battle): number {
  return requireBattleInteger(battle.currentTurn + 1, 'Battle turn', 1)
}
