import { selectStarPair } from '../standard/starInvitation'
import { arenaInput, settleArena } from '../standard/arena'
import { createArenaRecord } from '../standard/arenaRecord'
import { deployParty, expeditionTeam } from './fusion'
import { activePair } from './pairs'
import { effectiveIvs, memberMaxHp } from './member'
import { battleStatistics } from './statistics'
import {
  beforeChapterLeader,
  reservation,
  due,
  resolveContract,
  promisedMember,
  challengeTeam,
} from '../world/contracts'
import { escortOpening, objectiveOpening } from '../world/objectives'
import { selectLoadout } from '../world/slots'
import { encounterRules } from '../standard/encounters'
import { observeEvidence } from './evidence'
import { chapterFor, schedule } from '../world/schedule'
import { archiveJourney } from './history'
import { learnTrialMoves, victoryReport } from './report'
import { discoverHeldItems } from '../profile/itemDiscoveries'
import { grow } from '../world/roster'
import { captureActionId, captureOpening, reconcileCapsules } from './combatCapture'
import { recordCapture } from './capture'
import { advanceRoute, modifierBenefits, settleBattle } from '../modifiers/runtime'
import { relicOpening } from '../standard/combatRelics'
import { gemOpening } from '../gems'
import type { BattleHost, HostBattleInput } from '@arcadia-eternity/battle/host'
import { BattleStatus, BattleMessageType, type BattleState } from '@arcadia-eternity/const'
import type { ExpeditionContent } from '../content'
import { createHatchery } from '../profile/hatchery'
import { settleOriginalTrials, settleTrials } from '../profile/trials'
import { resolveTrialSpending, trialOpening } from '../standard/trialCounters'
import { award, awardFriendship } from '../profile/progression'
import { identity } from './party'
import { afterCapture, isWildDouble, openingMember, type Encounter, type Journey, type Member, type Run } from './state'

export { enterBattle } from './state'
function ticket(run: Run) {
  if (run.phase.kind !== 'battle') throw Error('No battle to settle')
  const pair = challengeTeam(run)?.map(m => m.id)
  return identity(
    'battle',
    run.serial,
    run.seed,
    run.story,
    run.wins,
    JSON.stringify(run.phase.encounter),
    ...(run.arena ? [JSON.stringify(run.arena)] : []),
    ...(pair ?? []),
    ...(run.fusion?.active ? [JSON.stringify(run.fusion)] : []),
  )
}

function recoverTeam(team: Member[]) {
  return team.map(member => ({ ...member, hp: 1 }))
}

function fighter({
  evolutionLimit,
  hp: _hp,
  experience: _experience,
  blessing: _blessing,
  taught: _taught,
  forgotten: _forgotten,
  unequipped: _unequipped,
  gems: _gems,
  partnerGems: _partnerGems,
  ...fields
}: Member) {
  return structuredClone({ ...fields, ivs: effectiveIvs({ ivs: fields.ivs, evolutionLimit }) })
}

// Use the same order for setup and settlement. Only borrowed guests take an extra slot.
function friendlyTeam(run: Run, encounter: Encounter) {
  if (!encounter.ally && !encounter.lineup) return encounter.loaners
  if (encounter.ally && encounter.allyRole === 'partner') {
    const lead = openingMember(run)
    if (!lead) throw Error('No survivors')
    return [lead, encounter.ally]
  }
  if (!encounter.lineup) throw Error('Missing escort lineup')
  const [lead, ...reserves] = encounter.lineup.map(id => {
    const member = run.team.find(m => m.id === id && m.hp > 0)
    if (!member) throw Error('Invalid escort lineup')
    return member
  })
  return encounter.ally ? [lead, encounter.ally, ...reserves] : [lead, ...reserves]
}

export function battleInput(run: Run, content?: ExpeditionContent): HostBattleInput {
  const key = ticket(run)
  if (run.phase.kind !== 'battle') throw Error('No encounter')
  if (run.arena) {
    if (!content) throw Error('Missing arena content')
    return arenaInput(content, run)
  }
  const encounter = run.phase.encounter
  const rules = encounterRules(content, run)
  const participants = friendlyTeam(run, encounter)
  if (participants) {
    const player = identity(key, 'player')
    const opponent = identity(key, 'rival')
    const ally = encounter.ally
    const autonomous = ally && encounter.allyRole !== 'partner'
    const doubles = !!(ally || encounter.lineup)
    // Friendly doubles keep equipped relics but reserve temporary opening effects for the scheduled battle.
    const benefits =
      doubles &&
      content?.rewards.benefits({
        modifiers: { relics: run.modifiers.relics },
        team: run.team,
        wins: run.wins,
      })
    return {
      players: [
        { id: player, name: '远征队', team: participants.map(fighter) },
        { id: opponent, name: encounter.id, team: encounter.enemies.map(fighter) },
      ],
      ...(autonomous && { alliedPet: ally.id }),
      controllers: { [opponent]: rules.policy },
      options: {
        scaleStatPenaltiesByLevel: true,
        rngSeed: identity(key, 'friendly'),
        timerConfig: { enabled: false },
        ...(doubles && {
          format: 'doubles',
          opening: {
            ...(ally &&
              encounter.allyRole !== 'partner' && {
                players: { [player]: { marks: [escortOpening(ally.id, encounter.escortTurns, encounter.allyRole)] } },
              }),
            pets: Object.fromEntries(
              participants
                .filter(m => m !== ally)
                .map(m => [
                  m.id,
                  {
                    hp: { ratio: m.hp },
                    marks: [
                      ...gemOpening(m),
                      ...(benefits ? relicOpening(m, benefits) : []),
                      ...(benefits && m === participants[0] ? benefits.leadMarks : []),
                    ],
                  },
                ]),
            ),
          },
        }),
      },
    }
  }
  const bonuses = content?.rewards.benefits(run) ?? modifierBenefits(run)
  const pair = challengeTeam(run)
  const lead = pair?.[0].id ?? openingMember(run)?.id
  if (!lead) throw Error('No survivors')
  const relay = run.previousLead && run.previousLead !== lead ? bonuses.relayRage : 0
  const extra = bonuses.openingRage + relay
  const objectives = objectiveOpening(run)
  const doubles = !!pair || isWildDouble(encounter)
  const party = pair ? { team: pair } : deployParty(run, content)
  const team = doubles ? party.team.filter(m => m.hp > 0) : party.team
  const enemies = encounter.enemies
  const rivalLead = rules.lead
  const rivals = enemies.map((enemy, slot) => {
    const rival = fighter(enemy)
    if (rules.loadout && content) {
      const skills = rules.loadout(enemy, slot, content.index)
      rival.skills = selectLoadout(content.index, [...skills, ...enemy.skills])
    }
    return rival
  })
  if (rivalLead?.emblem) rivals[0].emblem = rivalLead.emblem
  if (rivalLead?.fighter && content) {
    const spec = rivalLead.fighter(content.index.getSpecies(enemies[0].species).baseStats.hp)
    for (const skill of spec.skills ?? []) content.index.getSkill(skill)
    Object.assign(rivals[0], spec)
  }
  for (const skill of rivalLead?.extraSkills ?? []) {
    if (!rivals[0].skills.includes(skill)) rivals[0].skills.push(skill)
  }
  const player = identity(key, 'player'),
    opponent = identity(key, 'rival')
  return {
    players: [
      { id: player, name: '远征队', team: team.map(fighter) },
      { id: opponent, name: encounter.id, team: rivals },
    ],
    controllers: { [opponent]: rules.policy },
    options: {
      scaleStatPenaltiesByLevel: true,
      ...(content?.index.dualElements && { dualElements: true }),
      ...(rules.history && { history: rules.history }),
      rngSeed: identity('battle-rng', run.seed, run.story, run.wins),
      ...(doubles && { format: 'doubles' }),
      timerConfig: { enabled: false },
      opening: {
        players: {
          ...(rules.openingRage !== undefined && { [opponent]: { rage: rules.openingRage } }),
          [player]: {
            activePet: lead,
            ...(objectives.length && { marks: objectives }),
            ...((extra || bonuses.openingCost) && { rage: Math.min(100, 20 + extra) - bonuses.openingCost }),
          },
        },
        pets: Object.fromEntries(
          [...team, ...enemies].map(m => [
            m.id,
            {
              ...(m === enemies[0] &&
                rivalLead?.divisions !== undefined && {
                  life: { divisions: rivalLead.divisions, protectAssignments: true },
                }),
              hp: m.hp === 0 ? 0 : { ratio: m.hp },
              marks:
                m.hp === 0
                  ? []
                  : [
                      ...(party.joined === m ? party.openingMarks.map(baseId => ({ baseId })) : []),
                      ...(m === enemies[0] ? (rivalLead?.marks ?? []) : []),
                      ...gemOpening(m),
                      ...(team.includes(m) ? relicOpening(m, bonuses) : []),
                      ...(team.includes(m) ? trialOpening(content, m) : []),
                      ...(m.id === lead ? bonuses.leadMarks : []),
                    ],
            },
          ]),
        ),
      },
    },
  }
}
function catchableEnemies(content: ExpeditionContent, c: Journey) {
  if (c.run.phase.kind !== 'battle') return []
  const e = c.run.phase.encounter
  // Story and SPT victories must be earned before their recruitment window opens.
  if (e.kind !== 'wild' || !e.capture) return []
  return e.enemies.filter(enemy => {
    const family = content.forSpecies(enemy.species)
    return family && content.canCapture(family, c.profile, 'wild')
  })
}
export function canThrowCapsule(content: ExpeditionContent, c: Journey) {
  return catchableEnemies(content, c).length > 0
}
export function journeyBattleInput(content: ExpeditionContent, c: Journey): HostBattleInput {
  const { run } = c
  const input = battleInput(run, content)
  if (run.phase.kind !== 'battle') throw Error('No encounter')
  const e = run.phase.encounter
  const eligible = catchableEnemies(content, c)
  if (!eligible.length || !e.capture || !Object.values(run.capsules).some(Boolean)) return input
  const chance = Math.min(1, e.capture.baseChance + content.rewards.benefits(run).capturePoints / 100)
  const player = identity(ticket(run), 'player')
  const marks = [
    ...(input.options?.opening?.players?.[player]?.marks ?? []),
    ...captureOpening(
      run,
      eligible.map(m => m.id),
      chance,
    ),
  ]
  return {
    ...input,
    actions: { ...input.actions, [player]: [...(input.actions?.[player] ?? []), captureActionId] },
    options: {
      ...input.options,
      opening: {
        ...input.options?.opening,
        players: {
          ...input.options?.opening?.players,
          [player]: { ...input.options?.opening?.players?.[player], marks },
        },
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
  // A battle fusion occupies one slot but carries the final HP fraction for both participants.
  const team = new Map<string, (typeof side.team)[number]>()
  const pair = challengeTeam(run)
  const joined = pair ? undefined : activePair(run)
  const deployed = new Set<string>(side.team.map(p => p.id))
  if (deployed.size !== side.team.length) throw Error('Participant mismatch')
  for (const result of side.team) {
    const ids = joined && result.id === joined[0].id ? joined.map(m => m.id) : (result.fusion?.members ?? [result.id])
    if (result.fusion && (ids.length !== 2 || ids.some(id => deployed.has(id)))) throw Error('Participant mismatch')
    for (const id of ids) {
      if (team.has(id)) throw Error('Participant mismatch')
      team.set(id, result)
    }
  }
  const doubles = run.phase.kind === 'battle' && isWildDouble(run.phase.encounter)
  const expected = pair ?? (doubles ? run.team.filter(m => m.hp > 0) : run.team)
  if (team.size !== expected.length) throw Error('Participant mismatch')
  const members = run.team.map(m => {
    if (!expected.includes(m)) return m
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
  if (winner === player && !side.team.some(m => m.currentHp > 0)) throw Error('No survivors')
  return reconcileCapsules(
    {
      ...run,
      previousLead: pair?.[0].id ?? openingMember(run)?.id,
      team: members,
      ...(run.fusion?.active && !activePair({ ...run, team: members }) && { fusion: { ...run.fusion, active: false } }),
    },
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
  let settled = false
  const friendly = run.phase.kind === 'battle' && friendlyTeam(run, run.phase.encounter)
  const slots = run.phase.kind === 'battle' && isWildDouble(run.phase.encounter) ? 2 : 1
  const starters =
    challengeTeam(run) ??
    (activePair(run)
      ? expeditionTeam(content, run)
          .filter(m => m.hp > 0)
          .slice(0, slots)
      : undefined)
  // Only actual field appearances count. A reserve can still own damage from a passive effect.
  const doubles = run.phase.kind === 'battle' && (run.phase.encounter.ally || run.phase.encounter.lineup)
  const opening = friendly
    ? friendly.slice(0, doubles ? 2 : 1)
    : (starters ?? run.team.filter(m => m.hp > 0).slice(0, slots))
  const deployed = new Set(opening.map(m => m.id))
  function withFriendship(profile: Journey['profile']) {
    const pair = !friendly && !challengeTeam(run) && activePair(run)
    if (pair && deployed.has(pair[0].id)) deployed.add(pair[1].id)
    return awardFriendship(content, profile, run.team, deployed)
  }
  const evidence = friendly ? { observe: () => {}, snapshot: () => [] } : observeEvidence(run, content, starters)
  const rules = encounterRules(content, run)
  const session = rules.start?.(run)
  const arena = run.arena && createArenaRecord(arenaInput(content, run), run.arena.matches[run.arena.index].flipped)
  const off = host.BattleEvent(
    m => {
      if (m.type === BattleMessageType.PetSwitch) deployed.add(m.data.toPet)
      arena?.observe(m)
      evidence.observe(m)
      session?.observe(m)
      if (m.type === BattleMessageType.BattleEnd) winner = m.data.winner
    },
    { showAll: true },
  )
  return {
    dispose: off,
    checkpoint: evidence.snapshot,
    async settle(c: Journey) {
      if (settled || ticket(c.run) !== key || c.run.phase.kind !== 'battle') throw Error('Stale battle result')
      await host.waitForCompletion()
      const state = await host.getState(undefined, true)
      if (winner === undefined) throw Error('Missing battle end')
      if (settled) throw Error('Stale battle result')
      settled = true
      if (arena) return { campaign: settleArena(c, arena.result(state, winner)), hatched: [] }
      if (friendly) {
        const visit = c.run.visit
        if (!visit || visit.wins !== c.run.wins) throw Error('Missing friendly match')
        const { ally, allyRole, lineup } = c.run.phase.encounter
        const doubles = !!(ally || lineup)
        const result = carry({ ...c.run, team: friendly, fusion: undefined }, key, state, winner)
        const survivors = result.run.team.filter(m => m.hp > 0)
        // A player-controlled partner can finish the fight alone.
        const wiped = doubles && !survivors.some(m => allyRole === 'partner' || m.id !== ally?.id)
        const won =
          !wiped &&
          winner === identity(key, 'player') &&
          (!ally || allyRole !== undefined || survivors.some(m => m.id === ally.id))
        let team = c.run.team
        let escortWipe: { revived?: string } | undefined
        if (wiped) {
          // Limited battles can leave healthy reserves outside the lineup.
          const participants = new Set(friendly.map(m => m.id))
          const hasReserve = team.some(m => m.hp > 0 && !participants.has(m.id))
          const lead = friendly[0]
          team = team.map(m => {
            if (!participants.has(m.id)) return m
            const revive = !hasReserve && m.id === lead.id
            return { ...m, hp: revive ? 1 / memberMaxHp(content.index, m) : 0 }
          })
          escortWipe = hasReserve ? {} : { revived: lead.name }
        }
        const run: Run = {
          ...c.run,
          team,
          phase: { kind: 'road' },
          // A failed escort is already resolved. Do not offer a second decision
          // or intercept the regular encounter on this same route slot.
          visit: doubles && !won ? { ...visit, choice: 'lost' } : { ...visit, result: won ? 'won' : 'lost' },
        }
        const campaign = { ...c, profile: won ? withFriendship(c.profile) : c.profile, run }
        const onVictory = content.events.find(event => event.id === visit.id)?.friendly?.onVictory
        return { campaign: won && onVictory ? onVictory(content, campaign) : campaign, hatched: [], escortWipe }
      }
      const { run: result, captured } = carry(c.run, key, state, winner)
      if ((rules.continueOnDefeat || challengeTeam(c.run)) && winner !== identity(key, 'player')) {
        const booking = reservation(c.run)!
        // The gate closes, but the scheduled encounter and pre-challenge party are still available.
        const run: Run = {
          ...c.run,
          team: rules.recovery === 'victory-or-continued-defeat' ? recoverTeam(c.run.team) : c.run.team,
          ...(booking.trial ? { trialBooking: undefined } : { contract: undefined }),
          visit: { wins: c.run.wins, id: booking.id, choice: 'lost' },
          phase: { kind: 'road' },
        }
        const campaign = { ...c, run }
        return { campaign: session?.settle(content, campaign) ?? campaign, hatched: [] }
      }
      // A last-chance invitation is additional. Leave the leader and its route rewards intact.
      if (due(c.run)?.pair && beforeChapterLeader(c.run.wins)) {
        const run: Run = { ...settleBattle(result, 'additional'), contract: undefined, phase: { kind: 'road' } }
        return {
          campaign: resolveContract(content, c.run, { ...c, profile: withFriendship(c.profile), run }),
          hatched: [],
        }
      }
      const carried = settleBattle(result, winner === identity(key, 'player') ? 'victory' : 'defeat')
      const facts = evidence.snapshot()
      const rival = state.players.find(p => p.id === identity(key, 'rival'))
      carried.statistics = battleStatistics(
        carried,
        c.run.phase.encounter,
        facts,
        state.currentTurn,
        winner === identity(key, 'player'),
        rival?.activePet,
      )
      const used =
        Object.values(c.run.capsules).reduce((a, b) => a + b, 0) -
        Object.values(carried.capsules).reduce((a, b) => a + b, 0)
      if (used) carried.statistics.throws = (carried.statistics.throws ?? 0) + used
      if (captured) carried.statistics.captures = (carried.statistics.captures ?? 0) + 1
      if (winner !== identity(key, 'player')) {
        const original = settleOriginalTrials(content, c.profile, carried, facts, false)
        const failed: Run = { ...carried, phase: { kind: 'failed' }, unlock: original.unlocked[0] }
        if (original.unlocked.length > 1) failed.otherUnlocks = original.unlocked.slice(1)
        return { campaign: archiveJourney({ ...c, profile: original.profile, run: failed }), hatched: [] }
      }
      const e = c.run.phase.encounter
      const {
        run: rewarded,
        bonuses,
        sources,
      } = content.rewards.victory(
        advanceRoute(carried, { content, encounter: e, captured: !!captured, facts }),
        e.kind,
        content.companions.income(carried),
        facts,
      )
      let next = grow(content, rewarded, facts, e)
      if (rules.recovery) next.team = recoverTeam(next.team)
      if (
        !captured &&
        content.world &&
        e.kind === 'wild' &&
        !due(c.run) &&
        e.capture &&
        Object.values(c.run.capsules).some(Boolean) &&
        schedule(content.world, c.run, c.run.path!)[0].ordinary
      )
        next.missed = { wins: next.wins, species: e.enemies[0].species }
      const rewards = hatchery.victory(
        withFriendship(c.profile),
        1 + bonuses.incubation + content.companions.benefits(carried).incubation,
      )
      const player = state.players.find(p => p.id === winner)!
      const active = player.team?.find(pet => pet.id === player.activePet)?.fusion?.members[0] ?? player.activePet
      resolveTrialSpending(player, facts)
      // A catch is a victory. Knockout trials still require observed defeat evidence.
      const original = settleOriginalTrials(content, rewards.profile, rewarded, facts, true)
      const trial = settleTrials(content, original.profile, rewarded, active, e, facts)
      const unlocked = [...original.unlocked, ...trial.unlocked]
      const learned = [...original.learned, ...trial.learned]
      next.team = learnTrialMoves(content, next.team, learned)
      next.unlock = unlocked[0]
      next.trialProgress = trial.progress
      if (unlocked.length > 1) next.otherUnlocks = unlocked.slice(1)
      let profile = trial.profile
      if (next.wins === 56 && next.story === 'stargazer') next.starPair = selectStarPair(content, profile, next.seed)
      if (e.kind === 'leader' || e.kind === 'champion') profile = award(profile, { kind: e.kind, id: e.id })
      if (e.kind === 'trainer') profile = hatchery.trainerDrop(profile, e, key)
      if (e.kind === 'final')
        profile = award(profile, {
          kind: 'clear',
          starters: next.starters,
          team: next.team.map(m => content.forSpecies(m.species)!.id),
        })
      profile = discoverHeldItems(profile, next)
      const stage = due(c.run)
      if (stage || session) {
        const objective = stage?.objective
        const completed =
          (objective?.kind !== 'limit' || state.currentTurn <= objective.turns) &&
          (objective?.kind !== 'protect' ||
            (carried.team.some(m => m.id === objective.member && m.hp > 0) &&
              !facts.some(row => row.member === objective.member && row.knockouts))) &&
          (objective?.kind !== 'elements' ||
            objective.elements.every(el =>
              facts.some(row => row.moves.some(id => content.index.getSkill(id).element === el)),
            ))
        const settled = { ...c, profile, run: { ...next, phase: afterCapture(next) } }
        const resolved = stage && completed ? resolveContract(content, c.run, settled) : settled
        const earned = session?.settle(content, resolved) ?? resolved
        profile = discoverHeldItems(earned.profile, earned.run)
        next = earned.run
        if (stage && !stage.wild) {
          next.report = victoryReport(content, c, next, profile, rewards.hatched, learned)
          // Compare only the event grant so a simultaneous hatch isn't counted twice.
          if (profile.collection !== settled.profile.collection) {
            for (const [family, entry] of Object.entries(profile.collection)) {
              const gained = entry.candy - (settled.profile.collection[family]?.candy ?? 0)
              if (gained > 0) (next.report.eventCandy ??= {})[family] = gained
            }
          }
          if (sources.length) next.report.relics = sources
          const contract = c.run.contract
          const recruit =
            completed ||
            (contract &&
              contract.stages.includes(stage) &&
              content.events.find(event => event.id === contract.id)?.recruitOnMiss?.(contract.choice))
          const promised = recruit && promisedMember(content, c.run)
          return {
            campaign: promised
              ? recordCapture(content, { ...earned, profile }, promised, 0, stage.recruitHidden)
              : { ...earned, profile },
            hatched: rewards.hatched,
          }
        }
      }
      next.report = victoryReport(content, c, next, profile, rewards.hatched, learned)
      if (sources.length) next.report.relics = sources
      const target = stage?.wild ? promisedMember(content, c.run)! : e.enemies[0]
      if (e.invitation)
        return { campaign: recordCapture(content, { ...c, run: next, profile }, target, 0), hatched: rewards.hatched }
      if (captured) {
        const pair = isWildDouble(e)
        if (pair && rival?.teamAlives !== 1) throw Error('Invalid double capture')
        const caught = pair ? e.enemies.find(m => m.id === rival?.activePet) : target
        if (!e.capture || !caught || !catchableEnemies(content, c).some(m => m.id === caught.id))
          throw Error('Capture unavailable')
        if (used < 1) throw Error('Capture without a capsule')
        const hidden = caught === e.enemies[1] ? e.capture.secondHidden : e.capture.hidden
        return {
          campaign: recordCapture(content, { ...c, profile, run: next }, caught, used, hidden),
          hatched: rewards.hatched,
        }
      }
      const family = content.forSpecies(target.species)
      // Route wildlife can be caught before it faints. Reserved targets and the
      // finale encounters keep their post-battle opportunity.
      const postBattleCapture =
        !isWildDouble(e) && (!content.world || e.kind !== 'wild' || stage?.wild || chapterFor(run.wins) === 6)
      const capture =
        postBattleCapture &&
        e.capture &&
        family &&
        content.canCapture(family, profile, e.kind) &&
        Object.values(next.capsules).some(Boolean)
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
