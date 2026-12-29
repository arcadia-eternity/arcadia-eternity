import { createHash } from 'node:crypto'
import {
  BattleMessageType as Event,
  type BattleMessage,
  type Events,
  type PlayerSelection,
} from '@arcadia-eternity/const'
import type { BattleHost } from '@arcadia-eternity/battle/host'

type Decision = Awaited<ReturnType<BattleHost['getDecision']>>
type Fields = Record<string, unknown>

// Correlate runtime instances without writing player input or private choices to stdout.
function token(id: unknown) {
  return typeof id === 'string' && id.length <= 128
    ? createHash('sha256').update(id).digest('hex').slice(0, 12)
    : undefined
}

class KnockoutTurn {
  readonly events: Fields[] = []
  readonly attempts = new Map<string, { result: 'used' } | { result: 'failed'; reason: string; beforeTurn: boolean }>()
  readonly selected = new Map<string, string>()
  readonly openedAt = Date.now()
  started = false
  dropped = 0
  requests = 0
  pending = 0
  end?: string

  constructor(readonly afterTurn: number) {}

  record(event: Fields) {
    if (this.events.length < 48) this.events.push(event)
    else this.dropped++
  }
}

/** Observe the existing room stream only. A worker may deliver TurnEnd before submitAction resolves. */
export class KnockoutTrace {
  private defeated = false
  private active?: KnockoutTurn
  private previous?: KnockoutTurn

  constructor(
    private readonly battleId: string,
    private readonly environment: string,
    private readonly firstPlayer: string,
  ) {}

  private seat(player: string) {
    return player === this.firstPlayer ? 'A' : 'B'
  }

  private write(turn: KnockoutTurn, fields: Fields) {
    try {
      console.info(
        JSON.stringify({
          event: 'knockout-action',
          battleId: this.battleId,
          environment: this.environment,
          afterTurn: turn.afterTurn,
          ...fields,
        }),
      )
    } catch {
      // Logging must never change an acknowledgement or interrupt event delivery.
    }
  }

  private flush(turn: KnockoutTurn) {
    if (!turn.end || turn.pending) return
    const outcomes = [...turn.selected].map(([seat, skill]) => ({
      seat,
      skill: token(skill),
      ...(turn.attempts.get(skill) ?? { result: turn.end === 'turn-end' ? 'missing' : 'interrupted' }),
    }))
    this.write(turn, { stage: 'resolution', end: turn.end, outcomes, events: turn.events, dropped: turn.dropped })
  }

  close(reason = 'disposed') {
    const turn = this.active
    if (!turn) return
    this.active = undefined
    this.previous = turn
    turn.end = reason
    this.flush(turn)
  }

  request(player: string, data: unknown) {
    const raw = data && typeof data === 'object' ? (data as Fields) : {}
    // A delayed packet can arrive after the timer committed an action and closed this turn.
    const late = !this.active && this.previous && raw.expectedTurn === this.previous.afterTurn
    const turn = late ? this.previous : this.active
    if (!turn || (!late && turn.started)) return
    const seat = this.seat(player)
    const fields: Fields = {
      seat,
      elapsedMs: Date.now() - turn.openedAt,
      late: late || undefined,
      request: token(raw.requestId),
      expectedTurn: Number.isSafeInteger(raw.expectedTurn) ? raw.expectedTurn : undefined,
    }
    let chosen: string | undefined
    if (!late) turn.pending++
    return {
      offered(selection: PlayerSelection, decision: Decision) {
        fields.action = selection.type
        fields.window = decision.window
        fields.windowMatches = raw.expectedWindow === undefined ? undefined : raw.expectedWindow === decision.window
        if (selection.type !== 'use-skill' && selection.type !== 'switch-skill') return
        const offer = decision.selections.find(
          o =>
            o.type === 'switch-skill' &&
            o.skill === selection.skill &&
            (selection.type === 'use-skill' || o.pet === selection.pet),
        )
        fields.offered = !!offer
        if (offer?.type === 'switch-skill') {
          fields.projectedRage = offer.rage
          fields.pet = token(offer.pet)
          fields.skill = offer.skill === null ? null : token(offer.skill)
          chosen = offer.skill ?? undefined
        }
      },
      finish: (result: string) => {
        if (result === 'accepted' && chosen) turn.selected.set(seat, chosen)
        if (++turn.requests <= 12 || result === 'accepted') this.write(turn, { stage: 'request', ...fields, result })
        if (late) return
        turn.pending--
        this.flush(turn)
      },
    }
  }

  timeout(data: Events['timerTimeout']) {
    this.active?.record({ type: 'timeout', seat: this.seat(data.player), reason: data.type })
  }

  message(message: BattleMessage, currentTurn: number) {
    if (message.type === Event.PetDefeated) this.defeated = true
    if (message.type === Event.TurnAction && this.defeated) {
      this.active = new KnockoutTurn(currentTurn)
      this.defeated = false
      this.write(this.active, { stage: 'prompt', sequence: message.sequenceId, engineBattleId: message.battleId })
    }
    const turn = this.active
    if (!turn) return
    const { type, data, sequenceId: seq } = message
    switch (type) {
      case Event.PetSwitch:
        turn.record({
          seq,
          type,
          seat: this.seat(data.player),
          ...(data.filling ? { filling: true } : { from: token(data.fromPet) }),
          to: token(data.toPet),
        })
        break
      case Event.RageChange:
        turn.record({
          seq,
          type,
          seat: this.seat(data.player),
          before: data.before,
          after: data.after,
          reason: data.reason,
        })
        break
      case Event.TurnStart:
        turn.started = true
        turn.record({ seq, type, turn: data.turn })
        break
      case Event.SkillUse:
      case Event.SkillUseFail:
        turn.attempts.set(
          data.skill,
          type === Event.SkillUse
            ? { result: 'used' }
            : { result: 'failed', reason: data.reason, beforeTurn: !turn.started },
        )
        turn.record({
          seq,
          type,
          pet: token(data.user),
          skill: token(data.skill),
          ...(type === Event.SkillUse
            ? { baseSkill: data.baseSkill, cost: data.rage }
            : { reason: data.reason, beforeTurn: !turn.started }),
        })
        break
      case Event.SkillMiss:
        turn.record({ seq, type, skill: token(data.skill), reason: data.reason })
        break
      case Event.Damage:
      case Event.DamageFail:
        turn.record({
          seq,
          type,
          source: token(data.source),
          target: token(data.target),
          ...(type === Event.Damage ? { damage: data.damage } : { reason: data.reason }),
        })
        break
      case Event.PetDefeated:
        turn.record({ seq, type, pet: token(data.pet) })
        break
      case Event.TurnEnd:
        this.close('turn-end')
        break
      case Event.BattleEnd:
        this.close(data.reason)
        break
    }
  }
}
