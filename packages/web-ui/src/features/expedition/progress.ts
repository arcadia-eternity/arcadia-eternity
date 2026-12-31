import { diff } from 'jsondiffpatch'
import { StatType } from '@arcadia-eternity/const'
import {
  checkpointFor,
  checkpointForWrite,
  expeditionSaveLimit,
  expeditionSlots,
  newProfile,
  selectExpedition,
  standardCampaign,
  type Checkpoint,
  type ExpeditionContent,
  type Run,
} from '@arcadia-eternity/expedition'

export function cloudCheckpoint(cp: Checkpoint): Checkpoint {
  return checkpointForWrite({
    ...cp,
    sequence: 0,
    campaign: {
      ...cp.campaign,
      profile: { ...cp.campaign.profile, history: [] },
    },
  })
}

// All three inputs have passed readCheckpoint. Use the game's current write
// schema for retired fields, and compare the same slots regardless of selection.
function split(save: Checkpoint) {
  // A long local archive need not be copied and validated again on every comparison.
  const { history } = save.campaign.profile
  const clean = cloudCheckpoint(save)
  const { profile, attempts } = clean.campaign
  const { itemDiscoveries = [], discoveries = [], playMs = 0, wins, ...economy } = profile
  return {
    history,
    items: new Set(itemDiscoveries),
    notes: new Map(discoveries.map(note => [JSON.stringify([note.species, note.source]), note])),
    playMs,
    wins,
    economy,
    attempts,
    runs: new Map(expeditionSlots(clean).map(({ run }) => [run.serial, run])),
  }
}

type Progress = ReturnType<typeof split>

function shared({ attempts, economy }: Progress) {
  const { unlockedFusions = [], originalTrialProgress = {}, yiteBrawlWins = 0, ...rest } = economy
  return { attempts, unlockedFusions, originalTrialProgress, yiteBrawlWins, ...rest }
}

// Time in a paused battle can advance even when the player takes no action.
// Wall-clock timestamps must never decide which version of a battle survives.
function position(run?: Run) {
  if (!run) return
  const { statistics, peacefulStops = 0, wildMoves: _wildMoves, slotRules: _slotRules, ...rest } = run
  const { started: _started, updated: _updated, elapsed: _elapsed, ...facts } = statistics ?? {}
  return { ...rest, peacefulStops, statistics: facts }
}

function containsAll(current: Set<string> | Map<string, unknown>, previous: Set<string> | Map<string, unknown>) {
  for (const key of previous.keys()) if (!current.has(key)) return false
  return true
}

export function sameProgress(a: Checkpoint, b: Checkpoint): boolean {
  const left = split(a)
  const right = split(b)
  return (
    left.wins === right.wins &&
    left.playMs === right.playMs &&
    left.items.size === right.items.size &&
    containsAll(left.items, right.items) &&
    left.notes.size === right.notes.size &&
    containsAll(left.notes, right.notes) &&
    !diff(shared(left), shared(right)) &&
    left.runs.size === right.runs.size &&
    [...left.runs].every(([serial, run]) => {
      const other = right.runs.get(serial)
      return (
        other &&
        (run.statistics?.elapsed ?? 0) === (other.statistics?.elapsed ?? 0) &&
        !diff(position(run), position(other))
      )
    })
  )
}

export function isFresh(content: ExpeditionContent, local: Checkpoint): boolean {
  const { profile } = local.campaign
  if (local.sequence !== 0 || profile.history.length) return false
  const campaign = Object.keys(profile.collection).length
    ? standardCampaign(content, profile.seed)
    : { profile: newProfile(profile.seed), attempts: 0, run: null }
  return sameProgress(local, { ...local, campaign, parked: undefined })
}

export function receivingProgress(local: Checkpoint, remote: Checkpoint): Checkpoint {
  if (local.campaign.profile.seed !== remote.campaign.profile.seed || !expeditionSlots(local).length) return remote
  const prior = local.campaign.run
  const selected =
    prior && expeditionSlots(remote).find(({ run }) => run.serial === prior.serial && run.seed === prior.seed)
  const { campaign, parked } = selectExpedition(remote, selected?.run.serial ?? null)
  return { ...remote, campaign, parked: parked.length ? parked : undefined }
}

// Ordinary victories increase the profile counter once per battle. Peaceful
// stops advance only the itinerary. Never infer a win from a deleted run.
function verifiedWins(base: Progress, side: Progress) {
  if (side.runs.size !== base.runs.size) return false
  let wins = base.wins
  for (const [serial, before] of base.runs) {
    const after = side.runs.get(serial)
    if (!after) return false
    const peaceful = (after.peacefulStops ?? 0) - (before.peacefulStops ?? 0)
    const victories = after.wins - before.wins - peaceful
    if (peaceful < 0 || victories < 0) return false
    wins += victories
  }
  return wins === side.wins
}

function keepsFlags(before: string[] = [], after: string[] = []) {
  const retained = new Set(after)
  return before.every(key => retained.has(key))
}

// A manual replacement can advance a cloud revision while restoring an older
// profile. Never attach another branch's progress to a reset reward claim.
function retainsRewards(before: Progress['economy'], after: Progress['economy']) {
  if (
    after.seed !== before.seed ||
    (before.sandArenaInvited && !after.sandArenaInvited) ||
    after.serial < before.serial ||
    after.clears < before.clears ||
    (after.abandoned ?? 0) < (before.abandoned ?? 0) ||
    (after.yiteBrawlWins ?? 0) < (before.yiteBrawlWins ?? 0) ||
    !keepsFlags(before.defeated, after.defeated) ||
    !keepsFlags(before.ribbons, after.ribbons) ||
    !keepsFlags(before.unlockedFusions, after.unlockedFusions)
  )
    return false

  // Egg serials are never reused. Existing eggs can only incubate or hatch.
  const eggs = new Map(before.eggs.map(egg => [egg.serial, egg]))
  if (eggs.size !== before.eggs.length || new Set(after.eggs.map(egg => egg.serial)).size !== after.eggs.length)
    return false
  for (const egg of after.eggs) {
    if (egg.serial >= after.serial) return false
    if (egg.serial >= before.serial) continue
    const old = eggs.get(egg.serial)
    if (
      !old ||
      old.target !== egg.target ||
      old.source !== egg.source ||
      old.focus !== egg.focus ||
      old.remaining < egg.remaining
    )
      return false
    eggs.delete(egg.serial)
  }
  const hatched = (profile: Progress['economy']) =>
    Object.values(profile.collection).reduce((total, entry) => total + entry.hatched, 0)
  if (eggs.size > hatched(after) - hatched(before)) return false

  return Object.entries(before.collection).every(([key, entry]) => {
    const current = after.collection[key]
    return (
      current &&
      (current.friendship ?? 0) >= (entry.friendship ?? 0) &&
      current.hatched >= entry.hatched &&
      current.captured >= entry.captured &&
      current.discounts >= entry.discounts &&
      Object.entries(entry.starterClears ?? {}).every(([key, prior]) => {
        const next = current.starterClears?.[key]
        return next && next.count >= prior.count && (prior.incomplete || !next.incomplete)
      }) &&
      keepsFlags(entry.hidden, current.hidden) &&
      keepsFlags(entry.natures, current.natures) &&
      keepsFlags(entry.genders, current.genders) &&
      Object.values(StatType).every(stat => current.best[stat] >= entry.best[stat])
    )
  })
}

const cumulative = [
  'elapsed',
  'throws',
  'captures',
  'purchases',
  'spent',
  'refreshes',
  'battles',
  'turns',
  'longest',
] as const

function retainsClaims(before: Run, after: Run) {
  if ((after.merchantVisitedAt ?? -1) < (before.merchantVisitedAt ?? -1)) return false
  if (after.wins !== before.wins) return true
  const from = before.phase
  const to = after.phase
  if (to.kind === 'capture') return from.kind === 'capture' && to.attempt >= from.attempt
  if (to.kind !== 'reward') return true
  // The merchant can open a second board after the regular victory reward.
  if (to.merchant && before.merchantVisitedAt !== before.wins) return true
  if (from.kind !== 'reward') return from.kind === 'capture' || (from.kind === 'recruit' && !from.gift)
  return (
    from.merchant === to.merchant &&
    from.counter === to.counter &&
    to.sequence >= from.sequence &&
    keepsFlags(from.offers?.sold, to.offers?.sold) &&
    (!from.offers?.resolvedFree || !diff(from.offers.resolvedFree, to.offers?.resolvedFree))
  )
}

function continuesRun(before: Run, after: Run) {
  const phase = before.phase.kind
  if ((phase === 'failed' || phase === 'cleared') && after.phase.kind !== phase) return false
  // The team can change, story flags can be consumed and trial counters clear
  // on unlock. Only compare permanent facts about this particular departure.
  const peaceful = (after.peacefulStops ?? 0) - (before.peacefulStops ?? 0)
  return (
    after.seed === before.seed &&
    after.story === before.story &&
    !diff(before.starters, after.starters) &&
    (before.path ?? []).every((region, i) => after.path?.[i] === region) &&
    peaceful >= 0 &&
    after.wins - before.wins >= peaceful &&
    keepsFlags(before.recruited, after.recruited) &&
    keepsFlags(before.spentInvites, after.spentInvites) &&
    keepsFlags(before.seenEvents, after.seenEvents) &&
    retainsClaims(before, after) &&
    cumulative.every(key => (after.statistics?.[key] ?? 0) >= (before.statistics?.[key] ?? 0))
  )
}

function advances(base: Progress, next: Progress) {
  if (
    !containsAll(next.items, base.items) ||
    !containsAll(next.notes, base.notes) ||
    !retainsRewards(base.economy, next.economy) ||
    next.playMs < base.playMs ||
    next.wins < base.wins ||
    next.attempts < base.attempts
  )
    return false
  for (const [serial, run] of next.runs) {
    if (serial >= next.attempts) return false
    const prior = base.runs.get(serial)
    // Deletion is allowed, reusing a retired slot serial is not.
    if (prior ? !continuesRun(prior, run) : serial < base.attempts) return false
  }
  return true
}

export function advancesProgress(base: Checkpoint, next: Checkpoint): boolean {
  return advances(split(base), split(next))
}

function mergeRuns(base: Progress, left: Progress, right: Progress) {
  const merged = new Map<number, Run>()
  for (const serial of new Set([...base.runs.keys(), ...left.runs.keys(), ...right.runs.keys()])) {
    const old = base.runs.get(serial)
    const a = left.runs.get(serial)
    const b = right.runs.get(serial)
    const before = position(old)
    const localChange = diff(before, position(a))
    const remoteChange = diff(before, position(b))
    if (localChange && remoteChange && (a || b)) return
    const chosen = remoteChange ? b : a
    if (!chosen) continue
    const elapsed = Math.max(a?.statistics?.elapsed ?? 0, b?.statistics?.elapsed ?? 0)
    if (elapsed > (chosen.statistics?.elapsed ?? 0)) chosen.statistics = { ...chosen.statistics, elapsed }
    merged.set(serial, chosen)
  }
  if (merged.size > expeditionSaveLimit) return
  return merged
}

export function mergeProgress(
  content: ExpeditionContent,
  base: Checkpoint,
  local: Checkpoint,
  remote: Checkpoint,
): Checkpoint | undefined {
  if (
    [base, local, remote].some(
      save =>
        save.owner.platform !== local.owner.platform ||
        save.owner.account !== local.owner.account ||
        save.revision !== content.revision,
    )
  )
    return

  const [original, left, right] = [base, local, remote].map(split)
  if (!advances(original, left) || !advances(original, right)) return

  // Purchases, pity, hatchery, unlocks and reward flags form one transaction.
  // Equal balances alone cannot distinguish two spends of the same ticket.
  const leftChanged = diff(shared(original), shared(left))
  const rightChanged = diff(shared(original), shared(right))
  const localWins = left.wins > original.wins
  const remoteWins = right.wins > original.wins
  if ((leftChanged && (rightChanged || remoteWins)) || (rightChanged && localWins)) return
  if (
    localWins &&
    remoteWins &&
    (original.economy.eggs.length || !verifiedWins(original, left) || !verifiedWins(original, right))
  )
    return

  // A story discovery can itself gate a once-per-profile reward (satan-dawn).
  // Concurrent first claims may have granted different benefits in two runs.
  const simultaneous = [...left.notes.keys()].some(key => !original.notes.has(key) && right.notes.has(key))
  if (
    simultaneous &&
    (leftChanged || rightChanged || diff([...left.runs.values()].map(position), [...right.runs.values()].map(position)))
  )
    return
  const runs = mergeRuns(original, left, right)
  if (!runs) return
  const active = local.campaign.run && runs.get(local.campaign.run.serial)
  const parked = [...runs.values()].filter(run => run !== active).map(run => ({ run }))
  const items = [...new Set([...left.items, ...right.items])]
  const discoveries = [...new Map([...left.notes, ...right.notes]).values()]
  const playMs = Math.max(left.playMs, right.playMs)
  const wins = left.wins + (right.wins - original.wins)
  if (!Number.isSafeInteger(wins)) return
  const source = leftChanged ? left : right
  const profile = {
    ...source.economy,
    history: left.history,
    wins,
    ...(playMs && { playMs }),
    ...(items.length && { itemDiscoveries: items }),
    ...(discoveries.length && { discoveries }),
  }
  return checkpointFor(
    content,
    local.owner,
    local.sequence + 1,
    { profile, attempts: source.attempts, run: active ?? null },
    parked,
  )
}
