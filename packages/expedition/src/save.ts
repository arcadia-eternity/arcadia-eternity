import { validateFusion } from './run/fusion'
import { restoreEventPace } from './world/eventPacing'
import { restoreEventPage } from './world/events'
import { guardianSpecies, revivalEmblem } from './standard/growthEvents'
import { mostLikelyGender } from './run/party'
import { Category, assertSkillSlots, defaultEditorSkillSlots } from '@arcadia-eternity/const'
import { getRecallChoices, transferChoices } from './standard/memory'
import type { ValidationMode } from './rewards/catalog'
import { validateBindings } from './rewards/market'
import { schedule } from './world/schedule'
import { encounterFor } from './world/roster'
import { validateRoute } from './world/validate'
import { validateOriginalTrials, validateTrials } from './profile/trials'
import { resumeArena } from './standard/arena'
import { z } from 'zod'
import type { ExpeditionContent } from './content'
import { count, egg, hatchWins, id } from './profile/eggs'
import { canHatchEgg } from './profile/hatchery'
import { journeyKey } from './profile/profile'
import {
  afterCapture,
  standardLength,
  campaignSchema,
  runSchema,
  writtenRunSchema,
  writtenCampaignSchema,
  auditRunSchema,
  auditCampaignSchema,
  type Campaign,
  type Member,
  type Journey,
} from './run/state'
import { departureCost } from './profile/progression'
import { initialFamilies } from './standard/departure'

const owner = z.looseObject({ platform: z.enum(['lamp', 'toy']), account: id })
export type Owner = z.infer<typeof owner>
export const expeditionSaveLimit = 3
// IndexedDB can retain retired fields even when their value is undefined.
// Retain them until the player saves. Only developer audits reject them.
const savedRun = z.looseObject({ run: runSchema })
function parkedSlots<T extends z.ZodType>(slot: T) {
  return z.array(slot).min(1).max(expeditionSaveLimit).optional()
}
const checkpoint = z.looseObject({
  format: z.literal('arcadia.expedition'),
  version: z.literal(1),
  owner,
  revision: id,
  sequence: count,
  campaign: campaignSchema,
  parked: parkedSlots(savedRun),
})
const writtenCheckpoint = checkpoint.strip().extend({
  owner: owner.strip(),
  campaign: writtenCampaignSchema,
  parked: parkedSlots(z.object({ run: writtenRunSchema })),
})
const auditCheckpoint = checkpoint.strict().extend({
  owner: owner.strict(),
  campaign: auditCampaignSchema,
  parked: parkedSlots(z.strictObject({ run: auditRunSchema })),
})
export type Checkpoint = z.infer<typeof checkpoint>
function validateMember(content: ExpeditionContent, m: Member, profile: Campaign['profile']) {
  const species = content.index.getSpecies(m.species)
  content.index.getNature(m.nature)
  for (const move of m.skills) content.index.getSkill(move)
  for (const [key, skills] of Object.entries(m.gems)) {
    const gem = content.rewards.item('aim.' + key).gem
    if (!gem || gem.id !== key) throw Error('Invalid gem binding')
    for (const skill of skills) gem.validate(m, skill, 'audit')
  }
  for (const key of Object.keys(m.partnerGems ?? {})) {
    const gem = content.rewards.item('partner.' + key).partnerGem
    if (gem?.id !== key) throw Error('Invalid partner gem')
    gem.validate?.(m)
  }
  if (m.ability) content.index.getMark(m.ability)
  if (m.emblem) content.index.getMark(m.emblem)
  if (m.blessing) {
    const guardian = content.forSpecies(guardianSpecies)
    if (
      m.emblem !== revivalEmblem ||
      m.species === guardianSpecies ||
      !guardian ||
      !profile.collection[guardian.id] ||
      !profile.discoveries?.some(e => e.species === m.species)
    )
      throw Error('Invalid revival gift')
  }
  if (m.emblem && !m.blessing && !species.emblem.includes(m.emblem)) throw Error('Incompatible emblem')
}

// A pending choice can outlive its candidates when content changes. Finish
// only that choice. The collection, payment and completed moves stay intact.
function resumeChoices(content: ExpeditionContent, current: Journey) {
  resumeArena(content, current.run)
  const { run } = current
  // Retired encounters can still be pending in either an active or a parked slot.
  // Reopen the route before combat, or keep the win after combat.
  const phase = run.phase
  if (phase.kind === 'battle' && phase.encounter.enemies.some(m => content.forSpecies(m.species)?.archived)) {
    if (run.contract?.id === 'star-invitation') {
      const { id } = run.contract
      delete run.contract
      if (run.visit?.id === id) delete run.visit
      run.seenEvents = run.seenEvents?.filter(key => key !== id)
      run.spentInvites = run.spentInvites?.filter(key => key !== id)
    }
    run.phase = { kind: 'road' }
  } else if (
    (phase.kind === 'capture' || phase.kind === 'recruit') &&
    content.forSpecies(phase.target.species)?.archived
  ) {
    if (run.contract?.id === 'star-invitation') delete run.contract
    if (phase.kind === 'capture' && run.story === 'stargazer' && run.wins === 58 && content.world && run.path) {
      // Keep the earned capture window, including its odds and prior throws.
      const previous = { ...run, wins: run.wins - 1 }
      const [stop] = schedule(content.world, previous, run.path)
      phase.target = encounterFor(content, previous, stop).enemies[0]
      delete phase.hidden
    } else run.phase = afterCapture(run)
  }
  const recall = run.recall
  if (recall) {
    const choices = recall.transfer ? transferChoices : getRecallChoices
    try {
      if (!choices(content, current, recall.member).length) delete run.recall
    } catch {
      // A retired skill may no longer be resolvable in the current catalogue.
      delete run.recall
    }
  }
  if (run.eventPage?.id === 'guest-stories' && !run.eventPage.guest) {
    try {
      restoreEventPage(content, current)
    } catch {
      // An obsolete guest choice must not prevent the rest of the save from loading.
      delete run.eventPage
    }
  }
}

function checkIdentity(content: ExpeditionContent, scope: Owner, save: Pick<Checkpoint, 'owner' | 'revision'>) {
  if (scope.platform !== save.owner.platform || scope.account !== save.owner.account) throw Error('Wrong save owner')
  if (save.revision !== content.revision) throw Error('Content revision mismatch')
}

function checkSlots(save: Checkpoint) {
  const slots = expeditionSlots(save)
  if (slots.length > expeditionSaveLimit || new Set(slots.map(slot => slot.run.serial)).size !== slots.length)
    throw Error('Invalid expedition slots')
  return slots
}

export function restore(
  content: ExpeditionContent,
  scope: Owner,
  input: unknown,
  mode: ValidationMode = 'play',
): Checkpoint {
  const save = (mode === 'audit' ? auditCheckpoint : checkpoint).parse(input)
  checkIdentity(content, scope, save)
  const slots = checkSlots(save)
  for (const { run } of slots) {
    restoreEventPace(content, run)
    if (mode === 'play') resumeChoices(content, { ...save.campaign, run })
  }
  if (mode === 'audit') auditCampaign(content, save.campaign, slots)
  return save
}

// Never gate player storage on reconstructing a run under today's game rules.
function auditCampaign(content: ExpeditionContent, campaign: Campaign, slots: ReturnType<typeof expeditionSlots>) {
  const { profile, attempts } = campaign
  for (const [key, entry] of Object.entries(profile.collection)) {
    const family = content.family(key)
    departureCost(content, profile, key)
    const clears = entry.starterClears?.standard
    if (clears && (!profile.ribbons.includes(key) || clears.count > profile.clears))
      throw Error('Invalid starter clear count')
    const allowed = new Set([...family.common, ...family.rare, ...family.trial])
    if (entry.natures.some(n => !content.natures.includes(n)) || entry.hidden.some(m => !allowed.has(m)))
      throw Error('Invalid collection')
  }
  validateOriginalTrials(content, profile)
  for (const note of profile.discoveries ?? []) if (!content.forSpecies(note.species)) throw Error('Unknown discovery')
  for (const egg of profile.eggs) {
    if (!egg.target) continue
    if (egg.source === 'trainer' && !initialFamilies.some(id => id === egg.target)) throw Error('Invalid trainer egg')
    if (!canHatchEgg(content, profile, egg)) throw Error('Invalid egg target')
  }
  for (const record of profile.history) {
    if (record.serial >= attempts || record.starters.some(key => !profile.collection[key]))
      throw Error('Invalid expedition history')
    const world = content.world
    if (world) {
      world.story(record.story)
      for (const key of record.path) world.region(key)
    }
    for (const m of record.team) {
      const family = content.forSpecies(m.species)
      if (!family || !profile.collection[family.id]) throw Error('Unknown archived member')
      validateMember(content, m, profile)
    }
    content.rewards.benefits({ modifiers: { relics: record.relics } }, 'audit')
  }
  for (const { run } of slots) {
    const key = journeyKey(run)
    if (profile.history.some(record => journeyKey(record) === key) && !['cleared', 'failed'].includes(run.phase.kind))
      throw Error('Already archived expedition')
    if (
      run.serial >= attempts ||
      run.starters.some(s => !profile.collection[s]) ||
      new Set(run.starters).size !== run.starters.length
    )
      throw Error('Invalid run')
    validateTrials(content, run, profile)
    if (run.report) {
      if (!run.wins || (run.phase.kind === 'battle' && !run.arena) || run.phase.kind === 'failed')
        throw Error('Unexpected victory report')
      const { trainerEgg, candyPerMember } = run.report
      if (trainerEgg && (!initialFamilies.some(id => id === trainerEgg) || !content.family(trainerEgg).egg))
        throw Error('Invalid trainer egg report')
      if (candyPerMember && run.wins !== standardLength) throw Error('Invalid clear reward')
      if (
        run.report.newRibbons &&
        (run.wins !== standardLength ||
          new Set(run.report.newRibbons).size !== run.report.newRibbons.length ||
          run.report.newRibbons.some(key => !run.starters.includes(key) || !profile.ribbons.includes(key)))
      )
        throw Error('Invalid clear ribbons')
      for (const family of Object.keys(run.report.eventCandy ?? {}))
        if (!content.find(family) || !profile.collection[family]) throw Error('Invalid event candy reward')
      for (const family of run.report.friendshipCandy ?? [])
        if (!profile.collection[family]?.friendship) throw Error('Invalid friendship reward')
      for (const hatch of run.report.hatched) {
        const f = content.family(hatch.family)
        const record = profile.collection[f.id]
        if (
          !f.egg ||
          !record?.hatched ||
          (hatch.nature && !record.natures.includes(hatch.nature)) ||
          (hatch.hidden && (!record.hidden.includes(hatch.hidden) || f.trial.includes(hatch.hidden)))
        )
          throw Error('Invalid hatch report')
      }
      for (const event of run.report.growth) {
        const f = content.forSpecies(event.species)
        if (
          !f ||
          !profile.collection[f.id] ||
          (event.from && content.forSpecies(event.from) !== f) ||
          event.equipped.some(k => !event.moves.includes(k))
        )
          throw Error('Invalid growth report')
        for (const key of event.moves) content.index.getSkill(key)
      }
    }
    const recall = run.recall
    if (recall) {
      if (
        !['road', 'reward'].includes(run.phase.kind) ||
        recall.remaining > 1 + content.rewards.benefits(run).extraRecall ||
        !run.team.some(member => member.id === recall.member)
      )
        throw Error('Invalid recall')
      const current = { ...campaign, run }
      if (recall.transfer) {
        if (recall.remaining !== 1 || !transferChoices(content, current, recall.member).length)
          throw Error('Invalid recall')
      } else if (!getRecallChoices(content, current, recall.member).length) throw Error('Invalid recall')
    }
    validateRoute(content, run, profile)
    restoreEventPage(content, { ...campaign, run })
    content.rewards.benefits(run, 'audit')
    const phase = run.phase
    if (phase.kind === 'reward' && phase.merchant && !phase.offers) throw Error('Missing merchant stock')
    if (phase.kind === 'reward' && phase.offers) {
      const { free, shelf, sold } = phase.offers
      const keys = [...free, ...shelf]
      if (
        new Set(keys).size !== keys.length ||
        new Set(sold).size !== sold.length ||
        sold.some(k => !shelf.includes(k)) ||
        shelf.some(k => content.rewards.item(k).freeOnly)
      )
        throw Error('Invalid reward board')
      validateBindings(content.rewards, run, phase.offers)
    }
    const others =
      phase.kind === 'battle'
        ? [
            ...phase.encounter.enemies,
            ...(phase.encounter.loaners ?? []),
            ...(phase.encounter.ally ? [phase.encounter.ally] : []),
          ]
        : phase.kind === 'capture' || phase.kind === 'recruit'
          ? [phase.target]
          : []
    const blessed = run.team.filter(m => m.blessing)
    if (
      others.some(m => m.blessing) ||
      blessed.length > 1 ||
      (blessed.length && !run.spentInvites?.includes('revival-gift'))
    )
      throw Error('Invalid revival provenance')
    validateFusion(content, run, profile.unlockedFusions ?? [])
    const participants = [...run.team, ...others]
    if (new Set(participants.map(m => m.id)).size !== participants.length) throw Error('Duplicate participant')
    for (const m of participants) validateMember(content, m, profile)
    for (const m of run.team) {
      if (content.world) assertSkillSlots(defaultEditorSkillSlots, m.skills, k => content.index.getSkill(k))
      const pool = [...m.skills, ...(m.forgotten ?? []), ...(m.unequipped ?? [])]
      if (new Set(pool).size !== pool.length) throw Error('Invalid move history')
      for (const k of pool) content.index.getSkill(k)
      if (m.taught?.some(k => !pool.includes(k) || content.index.getSkill(k).category === Category.Climax))
        throw Error('Invalid transferred move')
      const f = content.forSpecies(m.species)
      if (!f || !profile.collection[f.id]) throw Error('Unregistered partner')
      if (
        m.reservedClimax &&
        (!profile.collection[f.id].hidden.includes(m.reservedClimax) ||
          !content.canInherit(m.species, m.reservedClimax) ||
          content.index.getSkill(m.reservedClimax).category !== Category.Climax)
      )
        throw Error('Invalid reserved climax')
    }
    if (phase.kind === 'capture' || phase.kind === 'recruit') {
      const f = content.forSpecies(phase.target.species)
      if (!f || !content.canCapture(f, profile, run.wins === standardLength ? 'final' : 'wild'))
        throw Error('Unavailable capture')
      if (phase.kind === 'recruit') {
        const entry = profile.collection[f.id]
        if (!entry) throw Error('Missing recruit')
        if (phase.hidden && (!entry.hidden.includes(phase.hidden) || f.trial.includes(phase.hidden)))
          throw Error('Invalid recruitment move')
      }
    }
  }
}

export function checkpointForWrite(save: Checkpoint): Checkpoint {
  const next = writtenCheckpoint.parse(save)
  checkSlots(next)
  return next
}

export function checkpointFor(
  content: ExpeditionContent,
  owner: Owner,
  sequence: number,
  campaign: Campaign,
  parked?: Checkpoint['parked'],
): Checkpoint {
  // Writing a checkpoint does not replay choices or recompute what the player earned.
  return checkpointForWrite({
    format: 'arcadia.expedition',
    version: 1,
    owner,
    sequence,
    revision: content.revision,
    campaign,
    ...(parked?.length ? { parked } : {}),
  })
}

// The binding and compressed cloud snapshot are one opaque, device-local record.
// A download, merge or rollback can replace it in the checkpoint's CAS.
export type SyncUpdate = { expected: string | null; next: string }

// One conditional write covers the run, any pending decision and collection grants.
// Each platform provides its own storage and account namespace.
export interface SaveStore {
  readonly owner: Owner
  read(): Promise<unknown | null>
  readSync?(): Promise<string | null>
  compareAndSetSync?(sequence: number, expected: string | null, next: string): Promise<boolean>
  compareAndSet(
    previousSequence: number | null,
    next: Checkpoint,
    backup?: 'download' | 'rollback' | 'merge',
    sync?: SyncUpdate,
  ): Promise<boolean>
}
export async function commitCheckpoint(
  store: SaveStore,
  content: ExpeditionContent,
  previous: Checkpoint | null,
  campaign: Campaign,
  parked: Checkpoint['parked'] | null = previous?.parked,
  backup?: 'download' | 'rollback' | 'merge',
  sync?: SyncUpdate,
) {
  if (previous) assertCurrentCheckpointHeader(content, store.owner, previous)
  const expected = previous?.sequence ?? null
  const next = checkpointFor(content, store.owner, (expected ?? -1) + 1, campaign, parked ?? undefined)
  const saved = sync
    ? await store.compareAndSet(expected, next, backup, sync)
    : await store.compareAndSet(expected, next, backup)
  if (!saved) throw Error('Stale expedition save')
  return next
}

const checkpointHeader = checkpoint
  .pick({ format: true, version: true, owner: true, revision: true, sequence: true })
  .strip()

export function assertCurrentCheckpointHeader(content: ExpeditionContent, scope: Owner, input: unknown) {
  checkIdentity(content, scope, checkpointHeader.parse(input))
}

export function incompatibleCheckpointSequence(content: ExpeditionContent, owner: Owner, input: unknown) {
  const header = checkpointHeader.safeParse(input)
  if (!header.success) return
  const prior = header.data
  if (
    prior.owner.platform === owner.platform &&
    prior.owner.account === owner.account &&
    prior.revision !== content.revision
  )
    return prior.sequence
}

// Replace the old slot atomically. Keeping its sequence prevents stale tabs from writing over the new save.
export async function discardIncompatibleCheckpoint(
  store: SaveStore,
  content: ExpeditionContent,
  incompatibleSequence: number,
  fresh: Campaign,
) {
  const next = checkpointFor(content, store.owner, incompatibleSequence + 1, fresh)
  if (!(await store.compareAndSet(incompatibleSequence, next))) throw Error('Stale expedition save')
  return next
}

export function expeditionSlots(save: Checkpoint): z.infer<typeof savedRun>[] {
  const { run } = save.campaign
  return [...(run ? [{ run }] : []), ...(save.parked ?? [])].sort((a, b) => a.run.serial - b.run.serial)
}

export function lastDeparture(save: Checkpoint) {
  const { profile, attempts } = save.campaign
  // Older saves only recorded the starting lineup on the run and its archive.
  const serial = attempts - 1
  return (
    profile.lastStarters ??
    expeditionSlots(save).find(slot => slot.run.serial === serial)?.run.starters ??
    profile.history.find(record => record.serial === serial)?.starters
  )
}

export function selectExpedition(save: Checkpoint, serial: number | null) {
  const slots = expeditionSlots(save)
  const selected = slots.find(slot => slot.run.serial === serial)
  if (serial !== null && !selected) throw Error('Unknown expedition slot')
  return {
    campaign: { ...save.campaign, run: selected?.run ?? null },
    parked: slots.filter(slot => slot !== selected),
  }
}

// Older collections counted catches without recording their genders.
function fillLegacyGenders(content: ExpeditionContent, save: Checkpoint) {
  for (const [family, entry] of Object.entries(save.campaign.profile.collection)) {
    if (!entry.captured || entry.genders) continue
    const species = content.find(family)?.starter
    if (!species) continue
    const starter = content.index.getSpecies(species)
    entry.genders = [mostLikelyGender(starter.genderRatio)]
  }
  return save
}

// Only the storage boundary accepts an older content revision. Each record
// is checked independently so one unreadable record cannot erase the others.
const legacyCheckpoint = checkpoint.extend({
  campaign: campaignSchema.extend({
    profile: z.looseObject({ eggs: z.array(egg), history: z.array(z.unknown()).default([]) }),
    run: z.unknown().nullable(),
  }),
  parked: parkedSlots(savedRun.extend({ run: z.unknown() })),
})
type MigrationLoss = 'runs' | 'history'
export function readCheckpoint(
  content: ExpeditionContent,
  scope: Owner,
  input: unknown,
): {
  save: Checkpoint
  losses: MigrationLoss[]
} {
  if (incompatibleCheckpointSequence(content, scope, input) === undefined)
    return { save: fillLegacyGenders(content, restore(content, scope, input)), losses: [] }

  const old = legacyCheckpoint.parse(input)
  const { profile, run } = old.campaign
  // Keep the promised family and never extend incubation when a targeted egg changes tier.
  for (const egg of profile.eggs) {
    if ((egg.source !== 'candy' && egg.source !== 'trainer') || !egg.target) continue
    const offer = content.find(egg.target)?.egg
    if (offer && egg.tier !== offer.tier) {
      egg.tier = offer.tier
      egg.remaining = Math.min(egg.remaining, hatchWins[offer.tier])
    }
  }
  const losses = new Set<MigrationLoss>()
  const base = { ...old, revision: content.revision, parked: undefined }
  const readProfile = (history: unknown[]) =>
    restore(content, scope, {
      ...base,
      campaign: { ...old.campaign, profile: { ...profile, history }, run: null },
    }).campaign
  let campaign: Campaign
  try {
    campaign = readProfile(profile.history)
  } catch {
    // Never reset a collection, egg or currency to repair an archived team.
    readProfile([])
    campaign = readProfile(
      profile.history.filter(record => {
        try {
          readProfile([record])
          return true
        } catch {
          losses.add('history')
          return false
        }
      }),
    )
  }

  const retain = (candidate: unknown) => {
    try {
      const valid = restore(content, scope, { ...base, campaign: { ...campaign, run: candidate } }).campaign.run
      if (!valid) losses.add('runs')
      return valid
    } catch {
      losses.add('runs')
      return null
    }
  }
  const active = run === null ? null : retain(run)
  const parked = (old.parked ?? []).flatMap(slot => {
    const valid = retain(slot.run)
    return valid ? [{ ...slot, run: valid }] : []
  })
  const save = { ...base, campaign: { ...campaign, run: active }, parked: parked.length ? parked : undefined }
  checkSlots(save)
  return { save: fillLegacyGenders(content, save), losses: [...losses] }
}
