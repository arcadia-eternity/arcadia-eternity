import { removeExpiredMark } from './RemoveMarkPhase'
import { calculateSkillDamage, makeSkillDamageContext, type DeferredDamage } from './skill'
import { dealDamage } from './damage'
import { EffectTrigger, BattleMessageType } from '@arcadia-eternity/const'
import type { Battle } from '../battle'
import { EffectContext, type TurnContext } from '../context'
import type { MarkInstance } from '../mark'
import { requireBattleInteger, validateMarkConfigCounts } from '../numericDomain'
import { Pet } from '../pet'
import { SynchronousPhase } from './base'
import {
  canTickMark,
  durationForClock,
  expiringMarks,
  markInCountingRound,
  startsNextRound,
  usesLegacyRoundDuration,
  type MarkActionBoundary,
} from '../markClock'

export function updateActionMarks(turn: TurnContext, boundary: MarkActionBoundary): void {
  const battle = turn.battle
  const marks = [
    ...battle.marks,
    ...battle.playerA.team.flatMap(pet => pet.marks),
    ...battle.playerB.team.flatMap(pet => pet.marks),
  ]
  for (const mark of marks) {
    if (canTickMark(mark, battle.currentTurn, boundary))
      battle.phaseManager.run(new MarkUpdatePhase(battle, turn, mark, undefined, boundary))
  }
}

export class MarkUpdatePhase extends SynchronousPhase<TurnContext> {
  constructor(
    battle: Battle,
    turnContext: TurnContext,
    private readonly mark: MarkInstance,
    id?: string,
    private readonly boundary?: MarkActionBoundary,
  ) {
    super(battle, id)
    this._context = turnContext
  }

  protected createContext(): TurnContext {
    return this._context!
  }

  protected executeOperation(): void {
    const context = this._context!
    const mark = this.mark
    const battle = this.battle

    if (!mark.isActive || !canTickMark(mark, battle.currentTurn, this.boundary)) return
    validateMarkConfigCounts(mark.config, 'Mark')
    if (startsNextRound(mark.config.durationClock) && !markInCountingRound(mark, battle.currentTurn)) return
    const duration = requireBattleInteger(durationForClock(mark), 'Mark duration', -1)
    if (mark.config.persistent || duration === -1) return

    const forceRemoval = !usesLegacyRoundDuration(mark)
    mark.duration = Math.max(0, duration - 1)
    if (!mark.isActive) return
    // On a tick from zero, check whether an override still holds the clock without storing -1.
    const remaining =
      forceRemoval && duration === 0 ? mark.attributeSystem.projectBaseValue('duration', -1) : mark.duration
    const expired = requireBattleInteger(remaining, 'Projected mark duration', -1) <= 0

    if (expired) {
      const target = mark.owner instanceof Pet ? mark.owner.id : 'battle'
      expiringMarks.add(mark)
      try {
        const pending = mark.deferredDamage
        mark.deferredDamage = undefined
        if (pending) this.resolveDeferredDamage(context, pending)
        battle.applyEffects(context, EffectTrigger.OnMarkDurationEnd, mark)
        battle.emitMessage(BattleMessageType.MarkExpire, {
          mark: mark.id,
          target,
        })
        removeExpiredMark(context, mark, forceRemoval)
      } finally {
        expiringMarks.delete(mark)
      }
      return
    }

    battle.emitMessage(BattleMessageType.MarkUpdate, {
      target: mark.owner instanceof Pet ? mark.owner.id : 'battle',
      mark: mark.toMessage(),
    })
  }

  private resolveDeferredDamage(turn: TurnContext, pending: DeferredDamage): void {
    const holder = this.mark
    if (!holder.isActive || holder.isSuppressed) return
    const battle = turn.battle
    const attacker = battle.petMap.get(pending.origin.petId)
    const skill = battle.skillMap.get(pending.origin.skillInstanceId)
    const side = [battle.playerA, battle.playerB].find(player => player.id === pending.target.playerId)
    if (!attacker || !skill || !side) return
    if (pending.sourcePolicy !== 'any' && (!attacker.isAlive || attacker.currentHp <= 0)) return
    if (pending.sourcePolicy === 'active' && attacker.owner?.activePet !== attacker) return

    const target = side.activePet
    const formula = pending.formula
    const power =
      formula.capturedPower ?? (skill.baseId === pending.origin.skillId ? skill.power : formula.definitionPower)
    const crit = formula.sureCrit || battle.random() * 100 < attacker.stat.critRate
    const hit = calculateSkillDamage(battle, attacker, target, {
      ...formula,
      power: power * (formula.combinedHits ?? 1),
      crit,
      stabMultiplier: 1.5,
      critMultiplier: 2,
    })
    const expiry = new EffectContext(turn, EffectTrigger.OnMarkDurationEnd, holder)
    const event = makeSkillDamageContext(
      expiry,
      skill,
      target,
      { ...hit, crit, element: formula.element, ignoreShield: formula.ignoreShield },
      {
        ...pending.origin,
        skillCategory: formula.category,
        skillElement: formula.element,
        skillTags: formula.tags,
        hitCount: formula.combinedHits ?? 1,
        executorId: holder.id,
        holderId: holder.id,
        trigger: 'deferred',
        causeId: pending.id,
      },
    )
    dealDamage(event)
  }
}
