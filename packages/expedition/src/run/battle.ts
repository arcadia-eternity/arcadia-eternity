import { thunderEncounter } from '../standard/thunderDuel'
import { deployParty, expeditionTeam } from './fusion'
import { activePair } from './pairs'
import { memberMaxHp } from './member'
import { battleStatistics } from './statistics'
import { beforeChapterLeader, due, resolveContract, promisedMember, challengeTeam } from '../world/contracts'
import { escortOpening, objectiveOpening, tailwindMark } from '../world/objectives'
import { treasureEligible } from '../standard/treasure'
import { finalBoss, guardianLevel, guardianController, invitedGuardian } from '../standard/bosses'
import { tacticsId } from '../standard/tactics'
import { observeEvidence } from './evidence'
import { chapterFor, schedule } from '../world/schedule'
import { archiveJourney } from './history'
import { learnTrialMoves, victoryReport } from './report'
import { discoverHeldItems } from '../profile/itemDiscoveries'
import { grow } from '../world/roster'
import { captureActionId, captureOpening, reconcileCapsules } from './combatCapture'
import { recordCapture } from './capture'
import { tickNectars } from './nectar'
import { relicOpening } from '../standard/combatRelics'
import { gemOpening } from '../gems'
import type { BattleHost, HostBattleInput } from '@arcadia-eternity/battle/host'
import { BattleStatus, BattleMessageType, type BattleState } from '@arcadia-eternity/const'
import type { ExpeditionContent } from '../content'
import { createHatchery } from '../profile/hatchery'
import { settleOriginalTrials, settleTrials } from '../profile/trials'
import { resolveTrialSpending, trialOpening } from '../standard/trialCounters'
import { award } from '../profile/progression'
import { identity } from './party'
import {
  afterCapture,
  isWildDouble,
  openingMember,
  standardLength,
  type Encounter,
  type Journey,
  type Member,
  type Run,
} from './state'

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
    ...(pair ?? []),
    ...(run.fusion?.active ? [JSON.stringify(run.fusion)] : []),
  )
}

function fighter({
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
  return structuredClone(fields)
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
  const encounter = run.phase.encounter
  const participants = friendlyTeam(run, encounter)
  if (participants) {
    const player = identity(key, 'player')
    const opponent = identity(key, 'rival')
    const ally = encounter.ally
    const autonomous = ally && encounter.allyRole !== 'partner'
    const doubles = !!(ally || encounter.lineup)
    const benefits = doubles && content?.rewards.benefits(run)
    return {
      players: [
        { id: player, name: '远征队', team: participants.map(fighter) },
        { id: opponent, name: encounter.id, team: encounter.enemies.map(fighter) },
      ],
      ...(autonomous && { alliedPet: ally.id }),
      controllers: { [opponent]: 'offensive' },
      options: {
        rngSeed: identity(key, 'friendly'),
        timerConfig: { enabled: false },
        ...(doubles && {
          format: 'doubles',
          opening: {
            ...(ally &&
              encounter.allyRole !== 'partner' && {
                players: { [player]: { marks: [escortOpening(ally.id, encounter.escortTurns, encounter.allyRole)] } },
              }),
            // Keep equipped bonuses, but save one-shot effects for the scheduled encounter.
            pets: Object.fromEntries(
              participants
                .filter(m => m !== ally)
                .map(m => [
                  m.id,
                  { hp: { ratio: m.hp }, marks: [...gemOpening(m), ...(benefits ? relicOpening(m, benefits) : [])] },
                ]),
            ),
          },
        }),
      },
    }
  }
  const bonuses = content?.rewards.benefits(run)
  const pair = challengeTeam(run)
  const lead = pair?.[0].id ?? openingMember(run)?.id
  if (!lead) throw Error('No survivors')
  const relay = run.previousLead && run.previousLead !== lead ? bonuses?.relayRage : 0
  const potion = run.ragePotionBattles ? 30 : 0
  const extra = potion + (run.nextRage ?? 0) + (bonuses?.openingRage ?? 0) + (relay ?? 0)
  const objectives = objectiveOpening(run)
  const doubles = !!pair || isWildDouble(encounter)
  const party = pair ? { team: pair } : deployParty(run, content)
  const team = doubles ? party.team.filter(m => m.hp > 0) : party.team
  const enemies = encounter.enemies
  const duel = thunderEncounter(run, encounter)
  const policy =
    run.themedTrainers || encounter.trainer
      ? tacticsId(
          encounter.trainer ?? (encounter.kind === 'champion' || encounter.kind === 'leader' ? encounter.kind : 'wild'),
        )
      : 'offensive'
  const player = identity(key, 'player'),
    opponent = identity(key, 'rival')
  return {
    players: [
      { id: player, name: '远征队', team: team.map(fighter) },
      {
        id: opponent,
        name: run.phase.encounter.id,
        team: enemies.map(m => {
          const enemy = fighter(m)
          if (duel && !enemy.skills.includes(duel.skill)) enemy.skills.push(duel.skill)
          return enemy
        }),
      },
    ],
    controllers: { [opponent]: duel?.policy ?? policy },
    options: {
      ...(content?.index.dualElements && { dualElements: true }),
      rngSeed: identity('battle-rng', run.seed, run.story, run.wins),
      ...(doubles && { format: 'doubles' }),
      timerConfig: { enabled: false },
      opening: {
        players: {
          ...(duel && { [opponent]: { rage: duel.rage } }),
          [player]: {
            activePet: lead,
            ...(objectives.length && { marks: objectives }),
            ...((extra || run.nextRageCost) && { rage: Math.min(100, 20 + extra) - (run.nextRageCost ?? 0) }),
          },
        },
        pets: Object.fromEntries(
          [...team, ...enemies].map(m => [
            m.id,
            {
              ...(encounter.kind === 'leader' &&
                m === enemies[0] && { life: { divisions: 2, protectAssignments: true } }),
              hp: m.hp === 0 ? 0 : { ratio: m.hp },
              marks:
                m.hp === 0
                  ? []
                  : [
                      ...(party.joined === m ? party.openingMarks.map(baseId => ({ baseId })) : []),
                      ...(duel && m === enemies[0] ? [duel.mark] : []),
                      ...gemOpening(m),
                      ...(bonuses && team.includes(m) ? relicOpening(m, bonuses) : []),
                      ...(team.includes(m) ? trialOpening(content, m) : []),
                      ...(run.tailwind && m.id === lead ? [{ baseId: tailwindMark }] : []),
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
  const boss = finalBoss(run) ?? invitedGuardian(run)
  if (boss) {
    const target = e.enemies[0]
    const opponent = identity(ticket(run), 'rival')
    const level = guardianLevel(run)
    const policy = 'divisions' in boss ? guardianController(target.species, level) : boss.policy
    const spec =
      'divisions' in boss
        ? boss.fighter(content.index.getSpecies(target.species).baseStats.hp, level, chapterFor(run.wins) + 1)
        : boss.fighter(content.index.getSpecies(target.species).baseStats.hp)
    for (const skill of spec.skills) content.index.getSkill(skill)
    return {
      ...input,
      players: [input.players[0], { id: opponent, name: e.id, team: [{ ...fighter(target), ...spec }] }],
      controllers: { [opponent]: policy },
      options: {
        ...input.options,
        opening: {
          ...input.options?.opening,
          players: { ...input.options?.opening?.players, [opponent]: { rage: e.kind === 'final' ? 30 : 20 } },
          pets: {
            ...input.options?.opening?.pets,
            [target.id]: {
              life: { divisions: 'divisions' in boss ? boss.divisions : 5, protectAssignments: true },
              marks: boss.opening?.() ?? [],
            },
          },
        },
      },
    }
  }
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
      ragePotionBattles: run.ragePotionBattles && run.ragePotionBattles > 1 ? run.ragePotionBattles - 1 : undefined,
      nextRage: undefined,
      nextRageCost: undefined,
      tailwind: undefined,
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
  const evidence = friendly ? { observe: () => {}, snapshot: () => [] } : observeEvidence(run, content, starters)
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
      if (settled || ticket(c.run) !== key || c.run.phase.kind !== 'battle') throw Error('Stale battle result')
      await host.waitForCompletion()
      const state = await host.getState(undefined, true)
      if (winner === undefined) throw Error('Missing battle end')
      if (settled) throw Error('Stale battle result')
      settled = true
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
        const campaign = { ...c, run }
        const onVictory = content.events.find(event => event.id === visit.id)?.friendly?.onVictory
        return { campaign: won && onVictory ? onVictory(content, campaign) : campaign, hatched: [], escortWipe }
      }
      const { run: carried, captured } = carry(c.run, key, state, winner)
      const fullRecovery = thunderEncounter(c.run, c.run.phase.encounter)?.fullRecovery
      if ((fullRecovery || challengeTeam(c.run)) && winner !== identity(key, 'player')) {
        // The gate closes, but the scheduled encounter and pre-challenge party are still available.
        const run: Run = {
          ...c.run,
          team: fullRecovery ? c.run.team.map(member => ({ ...member, hp: 1 })) : c.run.team,
          contract: undefined,
          visit: { wins: c.run.wins, id: c.run.contract!.id, choice: 'lost' },
          phase: { kind: 'road' },
        }
        return { campaign: { ...c, run }, hatched: [] }
      }
      // A last-chance invitation is additional. Leave the leader and its route rewards intact.
      if (due(c.run)?.pair && beforeChapterLeader(c.run.wins)) {
        const run: Run = { ...carried, contract: undefined, phase: { kind: 'road' } }
        return { campaign: resolveContract(content, c.run, { ...c, run }), hatched: [] }
      }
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
        { ...tickNectars(carried), wins: carried.wins + 1 },
        e.kind,
        content.companions.income(carried),
        facts,
      )
      let next = grow(content, rewarded, facts, e)
      if (fullRecovery || invitedGuardian(c.run)) next.team = next.team.map(member => ({ ...member, hp: 1 }))
      if (
        !captured &&
        content.world &&
        e.kind === 'leader' &&
        !e.invitation &&
        e.enemies.length === 1 &&
        facts.some(row => row.finisher === 'skill_wabao') &&
        treasureEligible(content, e, rewarded.wins)
      )
        next.treasureWin = rewarded.wins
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
        !due(c.run) &&
        e.capture &&
        Object.values(c.run.capsules).some(Boolean) &&
        schedule(content.world, c.run, c.run.path!)[0].ordinary
      )
        next.missed = { wins: next.wins, species: e.enemies[0].species }
      const rewards = hatchery.victory(
        c.profile,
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
      if (stage) {
        const objective = stage.objective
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
        const earned = completed ? resolveContract(content, c.run, settled) : settled
        profile = discoverHeldItems(earned.profile, earned.run)
        next = earned.run
        if (!stage.wild) {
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
