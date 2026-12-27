import { objectiveAmount, perMove, type Objective } from './objectives'
import type { ExpeditionContent } from '../content'
import type { Encounter, Member, Run } from '../run/state'
import type { BattleEvidence } from '../run/evidence'
import type { Profile } from './profile'
import { hiddenCandyPrice } from './progression'

export interface TrialContext {
  content: ExpeditionContent
  run: Run
  facts: BattleEvidence
  amount: number
  total: number
}

// Original conditions use the participant's pre-growth form and persist across runs.
export type OriginalTrial = {
  goal: number
} & (
  | Objective
  | { kind: 'victories' | 'battles' | 'openingDefeat' | 'fullHpDefeat' | 'loweredDefeat' | 'maxAttackDefeat' }
  | { kind: 'lowHpDefeat'; denominator: 4 | 8 }
  | { kind: 'roundVictory'; rounds: number }
  | { kind: 'comboDefeat'; moves: readonly [string, string] }
  | { kind: 'casts' | 'direct' | 'castVictories'; id: string }
  | { kind: 'weatherDefeat'; mark: string; id?: string }
)

// Expedition-specific counters remain scoped to one journey member.
export interface SkillTrial {
  learners?: readonly string[]
  teamForms?: readonly string[]
  hint: string
  profileProgress?: (profile: Profile) => string
  exclusive?: boolean
  participants?: boolean
  original?: ReadonlyMap<string, readonly OriginalTrial[]>
  progress?: { kind: 'spent' | 'casts'; id: string; goal: number } | { kind: 'victories'; goal: number }
  accepts: (member: Member, opponent: Encounter, context: TrialContext) => boolean
}
// Author-defined packs may still declare a generic invitation reward. Every
// special move in the standard edition has an explicit trial instead.
const challenge: SkillTrial = {
  hint: '在场赢得邀战',
  accepts: (_, encounter) => !!encounter.invitation,
}
export function trialDefinition(content: ExpeditionContent, skill: string) {
  return content.trial(skill) ?? challenge
}
export function trialHint(rule: SkillTrial, profile: Profile) {
  return rule.profileProgress ? rule.hint + ' · ' + rule.profileProgress(profile) : rule.hint
}
export function trialSkills(content: ExpeditionContent, f: ReturnType<ExpeditionContent['family']>) {
  return [...f.common.filter(id => content.trial(id)), ...f.rare.filter(id => content.trial(id)), ...f.trial]
}
export function acquisitionHint(
  content: ExpeditionContent,
  family: ReturnType<ExpeditionContent['family']>,
  skill: string,
) {
  if (family.trial.includes(skill) || content.trial(skill)?.exclusive) return ''
  const bounty = content.events.some(
    e => e.id === 'bounty' && e.recruits?.some(r => content.forSpecies(r.species) === family),
  )
  const routes: string[] = []
  if (family.egg) routes.push(family.rare.includes(skill) ? '精元孵化 · 稀有隐技' : '精元孵化')
  if (
    family.common.includes(skill) &&
    content.world?.spec.regions.some(r =>
      [...r.common, ...r.uncommon].some(s => content.forSpecies(s.species) === family),
    )
  )
    routes.push('捕捉携带此招的伙伴')
  if (bounty) routes.push('悬赏指定隐技奖励')
  return routes.join('或')
}
export function skillTrials(
  content: ExpeditionContent,
  profile: Profile,
  m: Member,
  run?: Run,
  skillName: (id: string) => string = id => id,
) {
  const family = content.forSpecies(m.species)
  if (!family) return []
  const record = profile.collection[family.id]
  const forms = content.formsOf(family.id).filter(id => content.forSpecies(id) === family)
  return trialSkills(content, family).flatMap(skill => {
    if (!record || record.hidden.includes(skill)) return []
    const rule = trialDefinition(content, skill)
    const eligible = !rule.learners || rule.learners.some(id => forms.includes(id))
    // Keep the source form as the save key even when another family member earns progress.
    const sources = forms.filter(id => rule.original?.has(id))
    const done = run?.trialProgress?.[m.id]?.[skill] ?? 0
    const expedition = !eligible
      ? ''
      : run && rule.progress
        ? rule.hint + ' · ' + done + '/' + rule.progress.goal
        : trialHint(rule, profile)
    const extra = sources.flatMap(id => originalTrialHints(rule, profile, id, skill, skillName, true))
    if (!expedition && !extra.length) return []
    const hint = [...new Set([expedition, ...extra].filter(Boolean))].join('；或')
    return [
      {
        family: family.id,
        skill,
        ...rule,
        eligible,
        forms: content.hiddenForms(family.id, skill),
        sources,
        hint,
        acquisition: run ? acquisitionHint(content, family, skill) : undefined,
        candyPrice: hiddenCandyPrice(content, family.id, skill),
      },
    ]
  })
}

export function originalTrialHints(
  rule: SkillTrial,
  profile: Profile,
  species: string,
  skill: string,
  skillName: (id: string) => string,
  showProgress = false,
) {
  return (rule.original?.get(species) ?? []).map((trial, i) => {
    if (trial.kind === 'objective' && perMove(trial)) {
      const prefix = trial.task === 'eachCast' ? '分别使用' : '分别用下列招式击倒对手 · '
      return (
        prefix +
        trial.args
          .map(
            (id, j) =>
              skillName(id) +
              ' ' +
              (showProgress
                ? (profile.originalTrialProgress?.[species]?.[originalKey(skill, i) + '|m' + j] ?? 0) + '/'
                : '') +
              trial.goal +
              '次',
          )
          .join('、')
      )
    }
    return originalHint(
      trial,
      showProgress ? (profile.originalTrialProgress?.[species]?.[originalKey(skill, i)] ?? 0) : undefined,
      skillName,
    )
  })
}

function originalHint(trial: OriginalTrial, done: number | undefined, skillName: (id: string) => string) {
  const name = 'id' in trial && trial.id ? skillName(trial.id) : ''
  const count = trial.goal > 1 ? (done === undefined ? ` · 累计 ${trial.goal} 次` : ` · ${done}/${trial.goal}`) : ''
  if (trial.kind === 'objective') {
    if (trial.task === 'comeback')
      return done === undefined
        ? trial.label
        : done >= 20
          ? '参战并获胜 · 0/1'
          : '被对手击倒 · ' + done + '/20，随后参战获胜'
    return trial.label + count
  }
  if (trial.kind === 'weatherDefeat') {
    const weather =
      new Map([
        ['mark_global_yutian', '雨天'],
        ['mark_global_qingtian', '晴天'],
        ['mark_global_yanre', '炎热'],
        ['mark_global_yemu', '夜幕'],
        ['mark_global_baofengxue', '暴风雪'],
        ['mark_global_guzhanchang', '古战场'],
      ]).get(trial.mark) ?? trial.mark
    return weather + '时' + (name ? '用' + name : '') + '击倒对手' + count
  }
  const task = (() => {
    switch (trial.kind) {
      case 'victories':
        return '参战并获胜'
      case 'battles':
        return '参加战斗'
      case 'openingDefeat':
        return '首回合击败对手'
      case 'lowHpDefeat':
        return '体力低于 1/' + trial.denominator + ' 时击倒对手'
      case 'fullHpDefeat':
        return '满血时击倒对手'
      case 'loweredDefeat':
        return '自身能力下降时击倒对手'
      case 'maxAttackDefeat':
        return '物攻和特攻都强化至 6 级时击倒对手'
      case 'comboDefeat':
        return '同一战使用' + trial.moves.map(skillName).join('和') + '后击倒对手'
      case 'roundVictory':
        return '参战并在第 ' + trial.rounds + ' 回合获胜'
      case 'direct':
        return '用' + name + '击败对手'
      case 'castVictories':
        return '使用' + name + '并获胜'
      case 'casts':
        return '使用' + name
    }
  })()
  return task + count
}

function originalKey(skill: string, alternative: number) {
  return alternative ? skill + '|' + alternative : skill
}

function originalAmount(trial: OriginalTrial, row: BattleEvidence[number], won: boolean, first: boolean, done: number) {
  switch (trial.kind) {
    case 'objective':
      return objectiveAmount(trial, row, won, first, done)
    case 'victories':
      return Number(won && first)
    case 'battles':
      return Number(first)
    case 'weatherDefeat':
      return (
        row.weatherDefeats?.filter(hit => hit.mark === trial.mark && (!trial.id || hit.skill === trial.id)).length ?? 0
      )
    case 'openingDefeat':
      return Number(!!row.openingDefeat)
    case 'direct':
      return row.direct.filter(id => id === trial.id).length
    case 'castVictories':
      return Number(won && first && row.moves.includes(trial.id))
    case 'casts':
      return row.casts?.[trial.id] ?? 0
    case 'lowHpDefeat':
      return row.lowHpDefeats?.[trial.denominator] ?? 0
    case 'fullHpDefeat':
      return row.fullHpDefeats ?? 0
    case 'loweredDefeat':
      return row.loweredDefeats ?? 0
    case 'maxAttackDefeat':
      return row.maxAttackDefeats ?? 0
    case 'comboDefeat':
      return row.comboDefeats ?? 0
    case 'roundVictory':
      return Number(won && row.lastTurn === trial.rounds)
  }
}

export function settleOriginalTrials(
  content: ExpeditionContent,
  initial: Profile,
  run: Run,
  facts: BattleEvidence,
  victory: boolean,
) {
  let profile = initial
  const unlocked: NonNullable<Run['unlock']>[] = []
  const learned: { member: string; skill: string }[] = []
  const progress = { ...initial.originalTrialProgress }
  const countedBattles = new Set<string>()
  for (const row of facts) {
    const member = run.team.find(m => m.id === row.member)
    if (!member) continue
    for (const { skill, family, original, sources } of skillTrials(content, profile, member)) {
      sourcesLoop: for (const source of sources) {
        const trials = original?.get(source) ?? []
        for (const [i, trial] of trials.entries()) {
          const counter = originalKey(skill, i)
          const key = source + '/' + counter
          const first = !countedBattles.has(key)
          const record = { ...progress[source] }
          let amount: number
          if (trial.kind === 'objective' && perMove(trial)) {
            const values = trial.args.map((id, j) => {
              const part = counter + '|m' + j
              const change =
                trial.task === 'eachCast' ? (row.casts?.[id] ?? 0) : row.direct.filter(a => a === id).length
              if (change) record[part] = Math.min(trial.goal, (record[part] ?? 0) + change)
              return record[part] ?? 0
            })
            if (Object.keys(record).length) progress[source] = record
            amount = values.every(v => v === trial.goal) ? trial.goal : 0
          } else amount = originalAmount(trial, row, victory, first, record[counter] ?? 0)
          if (!amount) continue
          countedBattles.add(key)
          const total = (record[counter] ?? 0) + amount
          if (total >= trial.goal) {
            const entry = profile.collection[family]
            profile = {
              ...profile,
              collection: { ...profile.collection, [family]: { ...entry, hidden: [...entry.hidden, skill] } },
            }
            if (content.canInherit(member.species, skill)) learned.push({ member: member.id, skill })
            unlocked.push({ family, skill, wins: run.wins })
            break sourcesLoop
          }
          record[counter] = total
          progress[source] = record
        }
      }
    }
  }
  for (const [species, row] of Object.entries(progress)) {
    const family = content.forSpecies(species)
    const hidden = family && profile.collection[family.id]?.hidden
    if (!hidden?.length) continue
    const kept = Object.fromEntries(Object.entries(row).filter(([id]) => !hidden.includes(id.split('|')[0])))
    if (Object.keys(kept).length) progress[species] = kept
    else delete progress[species]
  }
  if (Object.keys(progress).length || profile.originalTrialProgress) {
    const { originalTrialProgress: _, ...rest } = profile
    profile = Object.keys(progress).length ? { ...rest, originalTrialProgress: progress } : rest
  }
  return { profile, learned, unlocked }
}

export function validateOriginalTrials(content: ExpeditionContent, profile: Profile) {
  for (const [species, row] of Object.entries(profile.originalTrialProgress ?? {})) {
    const family = content.forSpecies(species)
    if (!family || !profile.collection[family.id] || !Object.keys(row).length)
      throw Error('Invalid original trial species')
    for (const [key, amount] of Object.entries(row)) {
      const id = key.split('|')[0]
      const trial = content
        .trial(id)
        ?.original?.get(species)
        ?.find((t, i) =>
          t.kind === 'objective' && perMove(t)
            ? t.args.some((_, j) => originalKey(id, i) + '|m' + j === key)
            : originalKey(id, i) === key,
        )
      if (
        !trial ||
        amount > trial.goal ||
        (amount === trial.goal && !perMove(trial)) ||
        !trialSkills(content, family).includes(id)
      )
        throw Error('Invalid original trial progress')
    }
  }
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
  const learned: { member: string; skill: string }[] = []
  const progress: NonNullable<Run['trialProgress']> = {}
  const team = run.team.filter(m => m.id === active || facts.some(row => row.member === m.id))
  for (const m of team) {
    const row = facts.find(f => f.member === m.id)
    for (const trial of skillTrials(content, profile, m)) {
      if (!trial.eligible) continue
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
      if (content.canInherit(m.species, skill)) learned.push({ member: m.id, skill })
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
  return { profile, learned, unlocked, progress: Object.keys(progress).length ? progress : undefined }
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
        row.bombs?.some(id => !enemies.has(id)) ||
        (row.finishes?.length ?? 0) > row.defeats ||
        row.finishes?.some(f => f.at > (row.history?.length ?? 0) || (f.skill && !row.direct.includes(f.skill))) ||
        row.history?.some(id => !row.moves.includes(id)) ||
        (row.defeated?.length ?? 0) > row.defeats ||
        (row.weatherDefeats?.length ?? 0) > row.defeats ||
        [
          ...Object.values(row.lowHpDefeats ?? {}),
          row.fullHpDefeats,
          row.loweredDefeats,
          row.maxAttackDefeats,
          row.comboDefeats,
        ].some(count => (count ?? 0) > row.defeats) ||
        row.weatherDefeats?.some(hit => hit.skill && !row.direct.includes(hit.skill)) ||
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
