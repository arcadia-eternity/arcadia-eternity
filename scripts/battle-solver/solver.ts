import { isDeepStrictEqual } from 'node:util'
import { BattleMessageType, BattleStatus, type BattleMessage, type PlayerSelection } from '@arcadia-eternity/const'
import {
  battlePolicies,
  chooseAction,
  enableOfflineSimulation,
  type Battle,
  type BattlePolicy,
} from '@arcadia-eternity/battle/engine'
import { createHostBattle } from '@arcadia-eternity/battle/host'
interface SimulationHost {
  content: Parameters<typeof createHostBattle>[0]
  beginSession(): void
  endSession(): void
}

type Input = Parameters<typeof createHostBattle>[1]
type Snapshot = ReturnType<SimulationHost['content']['snapshot']>
export interface Scenario {
  create(): Battle
  snapshot(battle: Battle): Snapshot
  restore(snapshot: Snapshot): Battle
  begin?(): void
  end?(): void
}

export function nativeScenario(host: SimulationHost, input: Input): Scenario {
  return {
    create: () => createHostBattle(host.content, input),
    snapshot: b => host.content.snapshot(b),
    restore: s => host.content.restore(s),
    begin: () => host.beginSession(),
    end: () => host.endSession(),
  }
}

export interface SearchOptions {
  policy?: BattlePolicy
  fullEvents?: boolean
  trace?: boolean
  /** Zero runs the baseline without snapshotting. */
  branches?: number
  depth?: number
  width?: number
  /** Apply these public decision rules on another seed, without searching. */
  plan?: readonly Edit[]
  maxInputs?: number
  signal?: AbortSignal
}

export type Move = {
  slot?: number
  type: string
  pet?: string
  skill?: string | null
  target?: string
  action?: string
  option?: string
}
export type Edit = { index: number; turn: number; actor: string; window: string; occurrence: number; move: Move }
type Frame = {
  actor: string
  window: string
  occurrence: number
  visits: Map<string, number>
  traceLength: number
  enemyCount: number
  index: number
  turn: number
  switchOnly: boolean
  alternatives: Move[]
}
type Outcome = {
  result: 'win' | 'loss' | 'draw' | 'timeout'
  turns: number
  playerHp: number[]
  opponentHp: number[]
  moves: Move[]
  windows?: { actor: string; window: string; turn: number; hp: number; enemyRage: number }[]
  trace?: TraceEvent[]
  opponentMoves: string[]
}

// Keep only stable identifiers. The same trace can be compared across
// reconstructed battles even when skill and mark instances are reallocated.
function eventDetail(m: BattleMessage) {
  switch (m.type) {
    case BattleMessageType.SkillUse:
      return { user: m.data.user, skill: m.data.baseSkill, cost: m.data.rage }
    case BattleMessageType.SkillUseFail:
    case BattleMessageType.SkillMiss:
      return { user: m.data.user, reason: m.data.reason }
    case BattleMessageType.SkillUseEnd:
      return { user: m.data.user, hits: m.data.landedHitCount }
    case BattleMessageType.Damage:
      return {
        target: m.data.target,
        loss: m.data.hpLoss ?? m.data.damage,
        hp: m.data.currentHp,
        critical: m.data.isCrit,
      }
    case BattleMessageType.Heal:
      return { target: m.data.target, gain: m.data.actualAmount ?? m.data.amount }
    case BattleMessageType.MarkApply:
    case BattleMessageType.MarkDestroy:
      return { target: m.data.target, mark: m.data.baseMarkId }
    case BattleMessageType.RageChange:
      return { pet: m.data.pet, before: m.data.before, after: m.data.after, reason: m.data.reason }
  }
}
type TraceEvent = { turn: number; type: BattleMessageType; data: NonNullable<ReturnType<typeof eventDetail>> }

// Skill instance IDs change on reconstruction. Preserve the slot as well as the
// base ID when a transformation leaves several copies of one move.
function portable(b: Battle, a: PlayerSelection): Move {
  switch (a.type) {
    case 'use-skill':
    case 'switch-skill': {
      const pet = a.type === 'use-skill' ? b.playerA.activePet : b.playerA.team.find(p => p.id === a.pet)!
      const skill = a.skill === null ? null : b.getSkillByID(a.skill)
      const slot = skill && pet.skills.findIndex(s => s.id === skill.id)
      return {
        type: a.type,
        pet: pet.id,
        skill: skill && skill.baseId,
        ...(slot !== null && { slot }),
        ...(a.type === 'use-skill' && { target: a.target }),
      }
    }
    case 'switch-pet':
      return { type: a.type, pet: a.pet }
    case 'action':
      return { type: a.type, action: a.action, option: a.option }
    case 'do-nothing':
      return { type: a.type }
    default:
      throw Error('Expected an in-battle decision')
  }
}

function integer(n: number, min: number) {
  if (!Number.isSafeInteger(n) || n < min) throw Error('Invalid search budget')
  return n
}

export async function solve(scenario: Scenario, options: SearchOptions = {}, replay?: readonly Move[]) {
  const budget = integer(options.branches ?? 0, 0)
  const depth = integer(options.depth ?? 1, 1)
  const width = integer(options.width ?? 3, 1)
  if (options.plan && (replay || budget)) throw Error('Plan evaluation cannot search or replay')
  const max = integer(options.maxInputs ?? 160, 1)
  const policy = options.policy ?? battlePolicies.offensive
  const stats = {
    branches: 0,
    applied: 0,
    inputs: 0,
    skippedInputs: 0,
    snapshots: 0,
    restoreMs: 0,
    snapshotMs: 0,
    timeouts: 0,
    elapsedMs: 0,
  }
  const started = performance.now()
  type Node = { frames: Frame[]; edits: Edit[]; outcome: Outcome }
  const frames: Frame[] = []

  async function play(
    fork?: { frame: Frame; move: Move; snapshot: Snapshot; parent: Outcome },
    tape?: readonly Move[],
    capture?: Map<number, Snapshot | null>,
    edits: Edit[] = [],
    collect?: Frame[],
  ): Promise<Outcome> {
    options.signal?.throwIfAborted()
    scenario.begin?.()
    let b: Battle | undefined
    let running: Promise<void> | undefined
    try {
      const start = performance.now()
      const battle = (b = fork ? scenario.restore(fork.snapshot) : scenario.create())
      if (battle.playerA.controller || !battle.playerB.controller)
        throw Error('Expected a manual player A and a controller for player B')
      // History is lazy. Start recording before the first action, including on replay.
      if ('requiresHistory' in policy && policy.requiresHistory) void battle.history
      if (!options.fullEvents && !tape) enableOfflineSimulation(battle)
      const offset = fork?.frame.index ?? 0
      if (fork) {
        stats.restoreMs += performance.now() - start
        stats.skippedInputs += offset
      }
      const moves = fork ? fork.parent.moves.slice(0, offset) : []
      const opponentMoves: string[] = fork ? fork.parent.opponentMoves.slice(0, fork.frame.enemyCount) : []
      const trace = options.trace ? (fork ? fork.parent.trace!.slice(0, fork.frame.traceLength) : []) : undefined
      const windows = options.trace ? (fork ? fork.parent.windows!.slice(0, offset) : []) : undefined
      const visits = new Map(fork?.frame.visits)
      let step = 0
      const enemies = new Set(battle.playerB.team.map(p => p.id))
      let failure: Error | undefined
      battle.registerListener(message => {
        if (trace) {
          const data = eventDetail(message)
          if (data) trace.push({ turn: message.turn ?? battle.currentTurn, type: message.type, data })
        }
        if (message.type === BattleMessageType.SkillUse && enemies.has(message.data.user))
          opponentMoves.push(message.data.baseSkill)
        if (message.type === BattleMessageType.Error || message.type === BattleMessageType.EffectApplyFail)
          failure ??= Error(JSON.stringify(message.data))
      })
      running = (fork ? battle.resumeBattle() : battle.startBattle()).catch((error: unknown) => {
        failure ??= error instanceof Error ? error : Error('Native battle failed', { cause: error })
      })
      for (;;) {
        await Promise.race([battle.waitForInputReady(), running])
        if (failure) throw failure
        options.signal?.throwIfAborted()
        if (battle.status === BattleStatus.Ended || moves.length >= max) break
        const player = battle.playerA
        const choices = battle
          .getAvailableSelection(player.id)
          .filter(a => a.type !== 'surrender' && a.type !== 'team-selection')
        if (!choices.length) throw Error('No playable action for seat A; seat B must have a controller')
        const index = moves.length
        const actor = player.activePet.id
        const window = battle.switchSkillOptions
          ? 'switch-skill'
          : !player.activePet.isAlive
            ? 'faint'
            : battle.currentPhase
        const key = actor + '/' + window
        const occurrence = (visits.get(key) ?? 0) + 1
        const next = options.plan?.[step]
        // A rule that cannot be applied never substitutes an illegal move.
        // Subsequent rules depend on the earlier edit having happened.
        let transfer: Move | undefined
        if (
          next &&
          next.actor === actor &&
          next.window === window &&
          next.occurrence === occurrence &&
          choices.some(a => isDeepStrictEqual(portable(battle, a), next.move))
        ) {
          transfer = next.move
          step++
          stats.applied++
        }
        const forced =
          tape?.[index] ?? transfer ?? (fork && index === offset ? fork.move : edits.find(e => e.index === index)?.move)
        if (tape && !forced) throw Error('Replay ended before battle')
        // The policy consumes its own RNG on ties. Snapshot BEFORE asking it.
        if (capture?.has(index)) {
          const start = performance.now()
          capture.set(index, scenario.snapshot(battle))
          stats.snapshots++
          stats.snapshotMs += performance.now() - start
        }
        const action = forced
          ? choices.find(a => isDeepStrictEqual(portable(battle, a), forced))
          : chooseAction(player, policy)
        if (!action) throw Error('Replay action unavailable at input ' + index)
        windows?.push({
          actor,
          window,
          turn: battle.currentTurn,
          hp: player.activePet.currentHp,
          enemyRage: battle.playerB.currentRage,
        })
        const move = portable(battle, action)
        if (collect && budget && choices.length > 1 && (!fork || index > offset)) {
          const alternatives = choices.map(a => portable(battle, a)).filter(a => !isDeepStrictEqual(a, move))
          collect.push({
            actor,
            window,
            occurrence,
            visits: new Map(visits),
            index,
            turn: battle.currentTurn,
            traceLength: trace?.length ?? 0,
            enemyCount: opponentMoves.length,
            switchOnly: !player.activePet.isAlive,
            alternatives,
          })
        }
        // The checkpoint resumes at this input, so count it only after copying the prefix.
        visits.set(key, occurrence)
        if (!battle.setSelection(action)) throw Error('Rejected input ' + index)
        moves.push(move)
        stats.inputs++
      }
      if (tape && moves.length !== tape.length) throw Error('Unused replay actions')
      const ended = battle.status === BattleStatus.Ended
      if (ended) await running
      if (failure) throw failure
      return {
        result: !ended ? 'timeout' : !battle.victor ? 'draw' : battle.victor === battle.playerA ? 'win' : 'loss',
        turns: battle.currentTurn,
        playerHp: battle.playerA.team.map(m => m.currentHp),
        opponentHp: battle.playerB.team.map(m => m.currentHp),
        moves,
        ...(trace && { trace, windows }),
        opponentMoves,
      }
    } finally {
      try {
        await b?.cleanup()
        await running
      } finally {
        scenario.end?.()
      }
    }
  }

  const baseline = await play(undefined, replay, undefined, [], frames)
  const attempts: {
    index: number
    turn: number
    move: Move
    edits: Edit[]
    result: Outcome['result']
    opponentHp: number[]
  }[] = []
  const finish = (solution?: Outcome) => ({
    baseline,
    solution,
    attempts,
    stats: { ...stats, elapsedMs: performance.now() - started },
  })
  if (!budget || replay || baseline.result === 'win' || baseline.result === 'timeout') return finish()

  // Each layer adds one later override. Store just the surviving trajectories;
  // reconstruct their RNG streams before checkpointing the selected windows.
  let beam: Node[] = [{ frames, edits: [], outcome: baseline }]
  const hp = (node: Node) => node.outcome.opponentHp.reduce((a, b) => a + b, 0)
  for (let layer = 0; layer < depth && beam.length && stats.branches < budget; layer++) {
    const limit = stats.branches + Math.ceil((budget - stats.branches) / (depth - layer))
    const survivors: Node[] = []
    for (const [i, parent] of beam.entries()) {
      if (stats.branches >= limit) break
      const share = Math.ceil((limit - stats.branches) / (beam.length - i))
      const end = stats.branches + share
      const windows = parent.frames.sort(
        (a, b) =>
          Number(b.switchOnly) - Number(a.switchOnly) || (layer + 1 === depth ? b.index - a.index : a.index - b.index),
      )
      const selected = new Map<number, Snapshot | null>()
      let remaining = share
      for (const f of windows) {
        if (remaining <= 0) break
        selected.set(f.index, null)
        remaining -= f.alternatives.length
      }
      if (!selected.size) continue
      if (!isDeepStrictEqual(await play(undefined, undefined, selected, parent.edits), parent.outcome))
        throw Error('Non-deterministic trajectory; check policy state and seed')
      for (const frame of windows) {
        if (stats.branches >= end) break
        const snapshot = selected.get(frame.index)
        if (!snapshot) throw Error('Missing decision checkpoint')
        selected.delete(frame.index)
        frame.alternatives.sort((a, b) => Number(b.type === 'use-skill') - Number(a.type === 'use-skill'))
        for (const move of frame.alternatives) {
          if (stats.branches >= end) break
          stats.branches++
          const { index, turn, actor, window, occurrence } = frame
          const edits = [...parent.edits, { index, turn, actor, window, occurrence, move }]
          const children: Frame[] = []
          const outcome = await play(
            { frame, move, snapshot, parent: parent.outcome },
            undefined,
            undefined,
            [],
            layer + 1 < depth ? children : undefined,
          )
          if (outcome.result === 'timeout') stats.timeouts++
          attempts.push({ index, turn, move, edits, result: outcome.result, opponentHp: outcome.opponentHp })
          if (outcome.result === 'win') {
            const check = await play(undefined, outcome.moves)
            if (!isDeepStrictEqual(check, outcome)) throw Error('Fresh replay diverged from winning branch')
            return finish(check)
          }
          if (children.length && outcome.result !== 'timeout') {
            survivors.push({ frames: children, edits, outcome })
            survivors.sort((a, b) => hp(a) - hp(b) || a.edits.at(-1)!.index - b.edits.at(-1)!.index)
            if (survivors.length > width) survivors.pop()
          }
        }
      }
    }
    beam = survivors
  }
  return finish()
}
