import { finalBoss } from '../standard/bosses'
import { observeEvidence } from './evidence'
import { chapterFor, schedule } from '../world/schedule'
import { validateRoute } from '../world/validate'
import { archiveJourney } from './history'
import { victoryReport } from './report'
import { grow } from '../world/roster'
import { captureActionId, captureOpening, reconcileCapsules } from './combatCapture'
import { recordCapture } from './capture'
import { gemOpening } from '../gems'
import type { BattleHost, HostBattleInput } from '@arcadia-eternity/battle/host'
import { BattleStatus, BattleMessageType, type BattleState } from '@arcadia-eternity/const'
import type { ExpeditionContent } from '../content'
import { createHatchery } from '../profile/hatchery'
import { achieveTrial } from '../profile/trials'
import { award } from '../profile/progression'
import { identity } from './party'
import { afterCapture, encounter, standardLength, type Journey, type Encounter, type Member, type Run } from './state'

export function enterBattle(c: Journey, input: Encounter): Journey {
  const e = encounter.parse(input)
  if (c.run.phase.kind !== 'road' || (e.kind === 'final') !== (c.run.wins === standardLength - 1))
    throw Error('Unexpected encounter')
  if (e.capture?.hidden && !e.enemies[0].skills.includes(e.capture.hidden)) throw Error('Capture move is not equipped')
  const ids = new Set(c.run.team.map(m => m.id))
  if (e.enemies.some(m => ids.has(m.id))) throw Error('Duplicate participant')
  const { report: _report, unlock: _unlock, ...run } = c.run
  return { ...c, run: { ...run, phase: { kind: 'battle', encounter: e } } }
}
function ticket(run: Run) {
  if (run.phase.kind !== 'battle') throw Error('No battle to settle')
  return identity('battle', run.serial, run.seed, run.story, run.wins, JSON.stringify(run.phase.encounter))
}

function fighter({ hp, gems: _gems, partnerGems: _partnerGems, ...fields }: Member) {
  if (!hp) throw Error('Fainted participant')
  return structuredClone(fields)
}

export function battleInput(run: Run, content?: ExpeditionContent): HostBattleInput {
  const key = ticket(run)
  if (run.phase.kind !== 'battle') throw Error('No encounter')
  const bonuses = content?.rewards.benefits(run)
  const relay = run.previousLead && run.previousLead !== run.lead ? bonuses?.relayRage : 0
  const extra = (run.nextRage ?? 0) + (bonuses?.openingRage ?? 0) + (relay ?? 0)
  const team = run.team.filter(m => m.hp > 0),
    enemies = run.phase.encounter.enemies
  const player = identity(key, 'player'),
    opponent = identity(key, 'rival')
  return {
    players: [
      { id: player, name: '远征队', team: team.map(fighter) },
      { id: opponent, name: run.phase.encounter.id, team: enemies.map(fighter) },
    ],
    controllers: { [opponent]: 'offensive' },
    options: {
      rngSeed: identity('battle-rng', run.seed, run.story, run.wins),
      timerConfig: { enabled: false },
      opening: {
        players: { [player]: { activePet: run.lead, ...(extra && { rage: Math.min(100, 20 + extra) }) } },
        pets: Object.fromEntries([...team, ...enemies].map(m => [m.id, { hp: { ratio: m.hp }, marks: gemOpening(m) }])),
      },
    },
  }
}
export function canThrowCapsule(content: ExpeditionContent, c: Journey) {
  if (c.run.phase.kind !== 'battle') return false
  const e = c.run.phase.encounter
  const family = content.forSpecies(e.enemies[0].species)
  // Story and SPT victories must be earned before their recruitment window opens.
  return !!(e.kind === 'wild' && family && e.capture && content.canCapture(family, c.profile, e.kind))
}
export function journeyBattleInput(content: ExpeditionContent, c: Journey): HostBattleInput {
  const { run } = c
  validateRoute(content, run)
  const input = battleInput(run, content)
  if (run.phase.kind !== 'battle') throw Error('No encounter')
  const e = run.phase.encounter
  const boss = finalBoss(run)
  if (boss) {
    const target = e.enemies[0]
    const opponent = identity(ticket(run), 'rival')
    const policy = boss.policy(run)
    const spec = boss.fighter(run)
    for (const skill of spec.skills) content.index.getSkill(skill)
    return {
      ...input,
      players: [input.players[0], { id: opponent, name: e.id, team: [{ ...fighter(target), ...spec }] }],
      controllers: { [opponent]: policy },
      options: {
        ...input.options,
        opening: {
          ...input.options?.opening,
          players: { ...input.options?.opening?.players, [opponent]: { rage: 30 } },
          pets: {
            ...input.options?.opening?.pets,
            [target.id]: { marks: boss.opening?.() ?? [] },
          },
        },
      },
    }
  }
  const eligible = canThrowCapsule(content, c)
  if (!eligible || !e.capture || !Object.values(run.capsules).some(Boolean)) return input
  const chance = Math.min(1, e.capture.baseChance + content.rewards.benefits(run).capturePoints / 100)
  const player = identity(ticket(run), 'player')
  const marks = captureOpening(run, e.enemies[0].id, chance)
  return {
    ...input,
    actions: { [player]: [captureActionId] },
    options: {
      ...input.options,
      opening: {
        ...input.options?.opening,
        players: { [player]: { ...input.options?.opening?.players?.[player], marks } },
      },
    },
  }
}
function carry(run: Run, key: string, state: BattleState, winner: string | null) {
  const player = identity(key, 'player'),
    rival = identity(key, 'rival')
  const side = state.players.find(s => s.id === player)
  if (
    state.status !== BattleStatus.Ended ||
    state.players.length !== 2 ||
    !side?.team ||
    !state.players.some(s => s.id === rival) ||
    (winner !== null && winner !== player && winner !== rival)
  )
    throw Error('Invalid battle result')
  const team = new Map(side.team.map(m => [String(m.id), m]))
  if (team.size !== side.team.length || team.size !== run.team.filter(m => m.hp > 0).length)
    throw Error('Participant mismatch')
  const members = run.team.map(m => {
    if (!m.hp) return m
    const result = team.get(m.id)
    if (
      !result ||
      !Number.isFinite(result.currentHp) ||
      !Number.isFinite(result.maxHp) ||
      result.maxHp <= 0 ||
      result.currentHp < 0 ||
      result.currentHp > result.maxHp
    )
      throw Error('Invalid battle HP')
    return { ...m, hp: result.currentHp / result.maxHp }
  })
  const lead = members.find(m => m.id === side.activePet && m.hp > 0) ?? members.find(m => m.hp > 0)
  if (winner === player && !lead) throw Error('No survivors')
  return reconcileCapsules(
    { ...run, previousLead: run.lead, nextRage: undefined, team: members, lead: lead?.id ?? run.lead },
    side,
  )
}

// Subscribe before ready(). Only the actual host can supply an end event and a settled state.
// The caller owns the host and may retain the battlefield through the capture window.
export function observeBattle(
  content: ExpeditionContent,
  run: Run,
  host: Pick<BattleHost, 'BattleEvent' | 'getState' | 'waitForCompletion'>,
) {
  const key = ticket(run)
  const hatchery = createHatchery(content)
  let winner: string | null | undefined
  const evidence = observeEvidence(run)
  const off = host.BattleEvent(
    m => {
      evidence.observe(m)
      if (m.type === BattleMessageType.BattleEnd) winner = m.data.winner
    },
    { showAll: true },
  )
  return {
    dispose: off,
    checkpoint: evidence.snapshot,
    async settle(c: Journey) {
      if (ticket(c.run) !== key || c.run.phase.kind !== 'battle') throw Error('Stale battle result')
      await host.waitForCompletion()
      const state = await host.getState(undefined, true)
      if (winner === undefined) throw Error('Missing battle end')
      const { run: carried, captured } = carry(c.run, key, state, winner)
      if (winner !== identity(key, 'player'))
        return { campaign: archiveJourney({ ...c, run: { ...carried, phase: { kind: 'failed' } } }), hatched: [] }
      const e = c.run.phase.encounter
      const facts = evidence.snapshot()
      const { run: rewarded, bonuses } = content.rewards.victory(
        { ...carried, wins: carried.wins + 1 },
        e.kind,
        content.companions.income(carried),
        facts,
      )
      const next = grow(content, rewarded, facts)
      const last = rewarded.savedPick
      if (
        rewarded.wins < standardLength &&
        (!last || chapterFor(last.wins - 1) !== chapterFor(run.wins)) &&
        content.rewards.preservePick?.(facts)
      )
        next.savedPick = { wins: rewarded.wins, used: false }
      if (
        !captured &&
        content.world &&
        e.kind === 'wild' &&
        e.capture &&
        Object.values(c.run.capsules).some(Boolean) &&
        schedule(content.world, c.run, c.run.path!)[0].ordinary
      )
        next.missed = { wins: next.wins, species: e.enemies[0].species }
      const rewards = hatchery.victory(c.profile, 1 + bonuses.incubation)
      const active = state.players.find(p => p.id === winner)!.activePet
      const trial = captured ? undefined : achieveTrial(content, rewards.profile, rewarded, active, e, facts)
      next.unlock = trial?.unlock
      let profile = trial?.profile ?? rewards.profile
      if (e.kind === 'leader' || e.kind === 'champion') profile = award(profile, { kind: e.kind, id: e.id })
      if (e.kind === 'final') profile = award(profile, { kind: 'clear', starters: next.starters })
      next.report = victoryReport(content, c, next, profile, rewards.hatched)
      const target = e.enemies[0]
      if (e.invitation)
        return { campaign: recordCapture(content, { ...c, run: next, profile }, target, 0), hatched: rewards.hatched }
      const family = content.forSpecies(target.species)
      const capture =
        e.capture && family && content.canCapture(family, profile, e.kind) && Object.values(next.capsules).some(Boolean)
      if (captured) {
        if (!e.capture || !canThrowCapsule(content, c)) throw Error('Capture unavailable')
        const spent =
          Object.values(c.run.capsules).reduce((a, b) => a + b, 0) -
          Object.values(next.capsules).reduce((a, b) => a + b, 0)
        if (spent < 1) throw Error('Capture without a capsule')
        return {
          campaign: recordCapture(content, { ...c, profile, run: next }, target, spent, e.capture.hidden),
          hatched: rewards.hatched,
        }
      }
      const phase: Run['phase'] =
        capture && e.capture
          ? {
              kind: 'capture',
              target,
              attempt: 0,
              ...e.capture,
              baseChance: Math.min(1, e.capture.baseChance + bonuses.capturePoints / 100),
            }
          : afterCapture(next)
      return { campaign: archiveJourney({ ...c, profile, run: { ...next, phase } }), hatched: rewards.hatched }
    },
  }
}
