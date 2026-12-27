import { kaiyiPair } from './run/kaiyiPair'
import { kaiyiPool } from './run/kaiyi'
import { restoreEventPace } from './world/eventPacing'
import { validateEventPage } from './world/events'
import { guardianSpecies, revivalEmblem } from './standard/growthEvents'
import { mostLikelyGender } from './run/party'
import { archiveJourney } from './run/history'
import { Category, assertSkillSlots, defaultEditorSkillSlots } from '@arcadia-eternity/const'
import { getRecallChoices, transferChoices } from './standard/memory'
import { validateBindings } from './rewards/market'
import { validateRoute } from './world/validate'
import { validateOriginalTrials, validateTrials } from './profile/trials'
import { z } from 'zod'
import type { ExpeditionContent } from './content'
import { count, egg, hatchWins, id } from './profile/eggs'
import { standardLength, campaignSchema, runSchema, type Campaign, type Member } from './run/state'
import { departureCost } from './profile/progression'
import { initialFamilies } from './standard/departure'

const owner = z.strictObject({ platform: z.enum(['lamp', 'toy']), account: id })
export type Owner = z.infer<typeof owner>
const snapshot = z.strictObject({ format: id, version: count, payload: z.string().min(1) })
export const expeditionSaveLimit = 3
const savedRun = z.strictObject({ run: runSchema, battle: snapshot.optional() })
const checkpoint = z.strictObject({
  format: z.literal('arcadia.expedition'),
  version: z.literal(1),
  owner,
  revision: id,
  sequence: count,
  campaign: campaignSchema,
  battle: snapshot.optional(),
  parked: z.array(savedRun).min(1).max(expeditionSaveLimit).optional(),
})
export type Checkpoint = z.infer<typeof checkpoint>
function validateMember(content: ExpeditionContent, m: Member, profile: Campaign['profile']) {
  content.index.getSpecies(m.species)
  content.index.getNature(m.nature)
  for (const move of m.skills) content.index.getSkill(move)
  for (const [key, skills] of Object.entries(m.gems)) {
    const gem = content.rewards.item('aim.' + key).gem
    if (!gem || gem.id !== key) throw Error('Invalid gem binding')
    for (const skill of skills) gem.validate(m, skill)
  }
  for (const key of Object.keys(m.partnerGems ?? {})) {
    const gem = content.rewards.item('partner.' + key).partnerGem
    if (gem?.id !== key) throw Error('Invalid partner gem')
    gem.validate?.(m)
  }
  if (m.ability) content.index.getMark(m.ability)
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
  if (m.emblem) {
    content.index.getMark(m.emblem)
    if (!m.blessing && !content.index.getSpecies(m.species).emblem.includes(m.emblem))
      throw Error('Incompatible emblem')
  }
}

export function restore(content: ExpeditionContent, scope: Owner, input: unknown): Checkpoint {
  const save = checkpoint.parse(input)
  if (scope.platform !== save.owner.platform || scope.account !== save.owner.account) throw Error('Wrong save owner')
  if (save.revision !== content.revision) throw Error('Content revision mismatch')
  const { run, profile, attempts } = save.campaign
  const slots = [...(run ? [{ run, battle: save.battle }] : []), ...(save.parked ?? [])]
  if (save.battle && !run) throw Error('Orphan battle snapshot')
  if (slots.length > expeditionSaveLimit || new Set(slots.map(slot => slot.run.serial)).size !== slots.length)
    throw Error('Invalid expedition slots')
  for (const [key, entry] of Object.entries(profile.collection)) {
    const family = content.family(key)
    departureCost(content, profile, key)
    const allowed = new Set([...family.common, ...family.rare, ...family.trial])
    if (entry.natures.some(n => !content.natures.includes(n)) || entry.hidden.some(m => !allowed.has(m)))
      throw Error('Invalid collection')
  }
  validateOriginalTrials(content, profile)
  for (const note of profile.discoveries ?? []) if (!content.forSpecies(note.species)) throw Error('Unknown discovery')
  for (const egg of profile.eggs) {
    if (!egg.target) continue
    if (egg.source === 'trainer' && !initialFamilies.some(id => id === egg.target)) throw Error('Invalid trainer egg')
    const offer = content.family(egg.target).egg
    if (offer?.tier !== egg.tier || (offer.requiresCollection && !profile.collection[egg.target]))
      throw Error('Invalid egg target')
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
    content.rewards.benefits(record)
  }
  for (const { run, battle } of slots) {
    restoreEventPace(content, run)
    if (battle && run.phase.kind !== 'battle') throw Error('Orphan battle snapshot')
    if (profile.history.some(record => record.serial === run.serial) && !['cleared', 'failed'].includes(run.phase.kind))
      throw Error('Already archived expedition')
    if (
      run.serial >= attempts ||
      run.starters.some(s => !profile.collection[s]) ||
      new Set(run.starters).size !== run.starters.length
    )
      throw Error('Invalid run')
    validateTrials(content, run, profile)
    if (run.report) {
      if (!run.wins || run.phase.kind === 'battle' || run.phase.kind === 'failed')
        throw Error('Unexpected victory report')
      const { trainerEgg, candyPerMember } = run.report
      if (trainerEgg && (!initialFamilies.some(id => id === trainerEgg) || !content.family(trainerEgg).egg))
        throw Error('Invalid trainer egg report')
      if (candyPerMember && run.wins !== standardLength) throw Error('Invalid clear reward')
      for (const hatch of run.report.hatched) {
        const f = content.family(hatch.family)
        const record = profile.collection[f.id]
        if (
          !f.egg ||
          !record?.hatched ||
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
    if (
      run.recall &&
      (!['road', 'reward'].includes(run.phase.kind) ||
        run.recall.remaining > 1 + content.rewards.benefits(run).extraRecall ||
        (run.recall.transfer
          ? run.recall.remaining !== 1 || !transferChoices(content, { ...save.campaign, run }, run.recall.member).length
          : !getRecallChoices(content, { ...save.campaign, run }, run.recall.member).length))
    )
      throw Error('Invalid recall')
    validateRoute(content, run)
    validateEventPage(content, { ...save.campaign, run })
    content.rewards.benefits(run)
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
    if (run.kaiyi) {
      const pair = kaiyiPair(run.team, run.kaiyi.members)
      if (!profile.kaiyiUnlocked || !pair) throw Error('Unavailable Kaiyi pair')
      const pool = kaiyiPool(content, pair)
      for (const { member, skill } of run.kaiyi.moves) {
        const source = pair.find(m => m.id === member)
        if (
          !source ||
          content.index.getSkill(skill).category === Category.Climax ||
          (!source.forgotten?.includes(skill) && !pool.some(p => p.member === member && p.skill === skill))
        )
          throw Error('Invalid Kaiyi move')
      }
    }
    const participants = [...run.team, ...others]
    if (new Set(participants.map(m => m.id)).size !== participants.length) throw Error('Duplicate participant')
    for (const m of participants) validateMember(content, m, profile)
    for (const m of run.team) {
      if (run.slotRules) assertSkillSlots(defaultEditorSkillSlots, m.skills, k => content.index.getSkill(k))
      const pool = [...m.skills, ...(m.forgotten ?? []), ...(m.unequipped ?? [])]
      if (new Set(pool).size !== pool.length) throw Error('Invalid move history')
      for (const k of pool) content.index.getSkill(k)
      if (m.taught?.some(k => !pool.includes(k) || content.index.getSkill(k).category === Category.Climax))
        throw Error('Invalid transferred move')
      const f = content.forSpecies(m.species)
      if (!f || !profile.collection[f.id]) throw Error('Unregistered partner')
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
  // Older saves may still have the summary screen open. Recover that one
  // result, without inventing entries for runs already dismissed.
  if (run && (run.phase.kind === 'cleared' || run.phase.kind === 'failed'))
    save.campaign = archiveJourney({ ...save.campaign, run })
  return save
}

export function checkpointFor(
  content: ExpeditionContent,
  owner: Owner,
  sequence: number,
  campaign: Campaign,
  battle?: Checkpoint['battle'],
  parked?: Checkpoint['parked'],
): Checkpoint {
  return restore(content, owner, {
    format: 'arcadia.expedition',
    version: 1,
    owner,
    sequence,
    revision: content.revision,
    campaign,
    ...(battle ? { battle } : {}),
    ...(parked?.length ? { parked } : {}),
  })
}

// One conditional write covers the run, any pending decision and collection grants.
// Each platform provides its own storage and account namespace.
export interface SaveStore {
  readonly owner: Owner
  read(): Promise<unknown | null>
  compareAndSet(
    previousSequence: number | null,
    next: Checkpoint,
    backup?: 'download' | 'rollback' | 'merge',
  ): Promise<boolean>
}
export async function commitCheckpoint(
  store: SaveStore,
  content: ExpeditionContent,
  previous: Checkpoint | null,
  campaign: Campaign,
  battle?: Checkpoint['battle'],
  parked: Checkpoint['parked'] | null = previous?.parked,
  backup?: 'download' | 'rollback' | 'merge',
) {
  const expected = previous ? restore(content, store.owner, previous).sequence : null
  const next = checkpointFor(content, store.owner, (expected ?? -1) + 1, campaign, battle, parked ?? undefined)
  if (!(await store.compareAndSet(expected, next, backup))) throw Error('Stale expedition save')
  return next
}

const checkpointHeader = checkpoint
  .pick({ format: true, version: true, owner: true, revision: true, sequence: true })
  .strip()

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
  return [...(run ? [{ run, battle: save.battle }] : []), ...(save.parked ?? [])].sort(
    (a, b) => a.run.serial - b.run.serial,
  )
}

export function selectExpedition(save: Checkpoint, serial: number | null) {
  const slots = expeditionSlots(save)
  const selected = slots.find(slot => slot.run.serial === serial)
  if (serial !== null && !selected) throw Error('Unknown expedition slot')
  return {
    campaign: { ...save.campaign, run: selected?.run ?? null },
    battle: selected?.battle,
    parked: slots.filter(slot => slot !== selected),
  }
}

// Older collections counted catches without recording their genders.
function fillLegacyGenders(content: ExpeditionContent, save: Checkpoint) {
  for (const [family, entry] of Object.entries(save.campaign.profile.collection)) {
    if (!entry.captured || entry.genders) continue
    const starter = content.index.getSpecies(content.family(family).starter)
    entry.genders = [mostLikelyGender(starter.genderRatio)]
  }
  return save
}

// Only the storage boundary accepts older content. Keep restore strict for live
// sessions and validate every retained record against the current content.
const legacyCheckpoint = checkpoint.extend({
  campaign: campaignSchema.extend({
    profile: z.looseObject({ eggs: z.array(egg), history: z.array(z.unknown()).default([]) }),
    run: z.unknown().nullable(),
  }),
  parked: z
    .array(savedRun.extend({ run: z.unknown() }))
    .min(1)
    .max(expeditionSaveLimit)
    .optional(),
})
type MigrationLoss = 'runs' | 'history' | 'battle'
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
  const { profile, attempts, run } = old.campaign
  // Keep the promised family and never extend incubation when a targeted egg changes tier.
  for (const egg of profile.eggs) {
    if ((egg.source !== 'candy' && egg.source !== 'trainer') || !egg.target) continue
    const offer = content.family(egg.target).egg
    if (offer && egg.tier !== offer.tier) {
      egg.tier = offer.tier
      egg.remaining = Math.min(egg.remaining, hatchWins[offer.tier])
    }
  }
  const losses = new Set<MigrationLoss>()
  const base = { ...old, revision: content.revision, battle: undefined, parked: undefined }
  const readProfile = (history: unknown[]) =>
    restore(content, scope, {
      ...base,
      campaign: { profile: { ...profile, history }, attempts, run: null },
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

  // Runtime snapshots are tied to the old engine. Restart the encounter
  // from its pre-battle run state without replaying completed encounters.
  const retain = (candidate: unknown, battle?: Checkpoint['battle']) => {
    try {
      const valid = runSchema.parse(candidate)
      restore(content, scope, { ...base, campaign: { ...campaign, run: valid }, battle })
      if (battle) losses.add('battle')
      return valid
    } catch {
      losses.add('runs')
      return null
    }
  }
  if (!run && old.battle) throw Error('Orphan battle snapshot')
  const active = run === null ? null : retain(run, old.battle)
  const parked = (old.parked ?? []).flatMap(slot => {
    const valid = retain(slot.run, slot.battle)
    return valid ? [{ run: valid }] : []
  })
  const save = checkpointFor(content, scope, old.sequence, { ...campaign, run: active }, undefined, parked)
  return { save: fillLegacyGenders(content, save), losses: [...losses] }
}
