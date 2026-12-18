import type { ExpeditionContent } from '../content'
import type { Encounter, Member, Run } from '../run/state'
import type { BattleEvidence } from '../run/evidence'
import type { Profile } from './profile'

export interface TrialContext {
  content: ExpeditionContent
  run: Run
  facts: BattleEvidence
  amount: number
  total: number
}

// Evaluate against each participant's pre-growth form. Counters are scoped
// to a particular journey member, never shared by duplicates of a species.
export interface SkillTrial {
  hint: string
  exclusive?: boolean
  participants?: boolean
  progress?: { kind: 'spent' | 'casts'; id: string; goal: number } | { kind: 'victories'; goal: number }
  accepts: (member: Member, opponent: Encounter, context: TrialContext) => boolean
}
// Author-defined packs may still declare a generic invitation reward. Every
// special move in the standard edition has an explicit trial instead.
const challenge: SkillTrial = {
  hint: '以该形态在场赢得邀战',
  accepts: (_, encounter) => !!encounter.invitation,
}
export function trialDefinition(content: ExpeditionContent, skill: string) {
  return content.trial(skill) ?? challenge
}
export function trialSkills(content: ExpeditionContent, f: ReturnType<ExpeditionContent['family']>) {
  return [...f.common.filter(id => content.trial(id)), ...f.rare.filter(id => content.trial(id)), ...f.trial]
}
export function skillTrials(content: ExpeditionContent, profile: Profile, m: Member, run?: Run) {
  const family = content.forSpecies(m.species)
  if (!family) return []
  const record = profile.collection[family.id]
  const learned = content.index.getSpecies(m.species).learnable_skills
  return trialSkills(content, family).flatMap(skill => {
    if (!record || record.hidden.includes(skill) || !learned.some(s => s.hidden && s.skill_id === skill)) return []
    const rule = trialDefinition(content, skill)
    const done = run?.trialProgress?.[m.id]?.[skill] ?? 0
    const hint = run && rule.progress ? rule.hint + ' · ' + done + '/' + rule.progress.goal : rule.hint
    return [{ family: family.id, skill, ...rule, hint }]
  })
}

export function settleTrials(
  content: ExpeditionContent,
  initial: Profile,
  run: Run,
  active: string,
  e: Encounter,
  facts: BattleEvidence = [],
) {
  let profile = initial
  const unlocked: NonNullable<Run['unlock']>[] = []
  const progress: NonNullable<Run['trialProgress']> = {}
  const team = run.team.filter(m => m.id === active || facts.some(row => row.member === m.id))
  for (const m of team) {
    const row = facts.find(f => f.member === m.id)
    for (const trial of skillTrials(content, profile, m)) {
      if (!trial.participants && (m.id !== active || m.hp === 0)) continue
      const { skill, family, progress: metric } = trial
      const amount = metric?.kind === 'victories' ? Number(!!row) : metric ? (row?.[metric.kind]?.[metric.id] ?? 0) : 0
      const total = (run.trialProgress?.[m.id]?.[skill] ?? 0) + amount
      if (!trial.accepts(m, e, { content, run, facts, amount, total })) {
        if (metric && total > 0) (progress[m.id] ??= {})[skill] = total
        continue
      }
      const entry = profile.collection[family]
      profile = {
        ...profile,
        collection: { ...profile.collection, [family]: { ...entry, hidden: [...entry.hidden, skill] } },
      }
      unlocked.push({ family, skill, wins: run.wins })
    }
  }
  // Preserve progress during bench time or a temporary change of form, but
  // never transfer it after replacement or retain it after family-wide unlock.
  for (const member of run.team) {
    const family = content.forSpecies(member.species)
    if (!family) continue
    for (const [skill, value] of Object.entries(run.trialProgress?.[member.id] ?? {}))
      (progress[member.id] ??= {})[skill] ??= value
    const record = progress[member.id]
    if (record) {
      for (const skill of profile.collection[family.id]?.hidden ?? []) delete record[skill]
      if (!Object.keys(record).length) delete progress[member.id]
    }
  }
  return { profile, unlocked, progress: Object.keys(progress).length ? progress : undefined }
}

export function achieveTrial(...args: Parameters<typeof settleTrials>) {
  const { profile, unlocked } = settleTrials(...args)
  if (unlocked.length) return { profile, unlock: unlocked[0] }
}

export function validateTrials(content: ExpeditionContent, run: Run, profile: Profile) {
  if (run.phase.kind === 'battle') {
    const enemies = new Set(run.phase.encounter.enemies.map(e => e.id))
    for (const row of run.phase.evidence ?? []) {
      if (
        row.defeated?.some(id => !enemies.has(id)) ||
        (row.defeated?.length ?? 0) > row.defeats ||
        (row.openingDefeat && !row.defeats) ||
        Object.keys(row.casts ?? {}).some(skill => !row.moves.includes(skill))
      )
        throw Error('Invalid battle evidence')
    }
  }
  if (!run.unlock && run.otherUnlocks) throw Error('Orphan trial unlocks')
  const seen = new Set<string>()
  for (const unlock of run.unlock ? [run.unlock, ...(run.otherUnlocks ?? [])] : []) {
    const key = JSON.stringify([unlock.family, unlock.skill])
    if (
      seen.has(key) ||
      unlock.wins !== run.wins ||
      !trialSkills(content, content.family(unlock.family)).includes(unlock.skill) ||
      !profile.collection[unlock.family]?.hidden.includes(unlock.skill)
    )
      throw Error('Invalid trial unlock')
    seen.add(key)
  }
  for (const [id, progress] of Object.entries(run.trialProgress ?? {})) {
    const member = run.team.find(m => m.id === id)
    const family = member && content.forSpecies(member.species)
    if (!family) throw Error('Missing trial member')
    for (const [skill, amount] of Object.entries(progress)) {
      const metric = content.trial(skill)?.progress
      if (!metric || amount >= metric.goal || !trialSkills(content, family).includes(skill))
        throw Error('Invalid trial progress')
    }
  }
}
