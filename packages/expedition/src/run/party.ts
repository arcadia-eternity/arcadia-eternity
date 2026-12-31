import { GameRng, type Species } from '@arcadia-eternity/battle/engine'
import {
  assertSkillSlots,
  defaultEditorSkillSlots,
  Gender,
  sha256Hex,
  individualValueSpread,
  type StatOutBattle,
} from '@arcadia-eternity/const'
import type { ExpeditionContent } from '../content'
import { departureCost } from '../profile/progression'
import type { Member, Campaign, Journey } from './state'
import { auditMember, meetsMoveLevel } from './member'
import { id } from '../profile/eggs'

export function identity(...parts: (string | number)[]) {
  return sha256Hex(JSON.stringify(parts)).slice(0, 21)
}
interface MemberInput {
  species: string
  name: string
  level: number
  skills: string[]
  nature: string
  ivs: StatOutBattle
}

type GenderRatio = Species['genderRatio']

export function mostLikelyGender(ratio: GenderRatio) {
  if (ratio === 'Fusion') return Gender.Fusion
  if (!ratio || (!ratio[0] && !ratio[1])) return Gender.NoGender
  return ratio[0] > ratio[1] ? Gender.Female : Gender.Male
}

function rollGender(ratio: GenderRatio, rng: GameRng) {
  if (!ratio || ratio === 'Fusion') return mostLikelyGender(ratio)
  // Keep the same draw for every numeric ratio so height and weight stay deterministic.
  const roll = rng.next()
  if (!ratio[0] || !ratio[1]) return mostLikelyGender(ratio)
  return roll * (ratio[0] + ratio[1]) < ratio[0] ? Gender.Female : Gender.Male
}

export function starterGenders(ratio: GenderRatio, captured: readonly Gender[] = []) {
  if (!ratio || ratio === 'Fusion' || !ratio[0] || !ratio[1]) {
    const fixed = mostLikelyGender(ratio)
    return captured.includes(fixed) ? [fixed] : []
  }
  return captured.filter(gender => gender === Gender.Female || gender === Gender.Male)
}

function starterSeed(seed: string, position: number) {
  return identity(seed, 'starter', position)
}

export function previewStarterGender(ratio: GenderRatio, seed: string, position: number) {
  return rollGender(ratio, new GameRng(starterSeed(seed, position)))
}

export function createMember(content: ExpeditionContent, seed: string, spec: MemberInput): Member {
  const prototype = content.index.getSpecies(spec.species)
  const rng = new GameRng(seed)
  const gender = rollGender(prototype.genderRatio, rng)
  const sample = ([lo, hi]: [number, number]) => Math.round((lo + rng.next() * (hi - lo)) * 100) / 100
  return auditMember.parse({
    ...spec,
    name: id.parse(spec.name),
    ...(content.world && prototype.ability.length ? { ability: prototype.ability[0] } : {}),
    id: identity('member', seed),
    hp: 1,
    gender,
    height: sample(prototype.heightRange),
    weight: sample(prototype.weightRange),
    evs: individualValueSpread(0),
  })
}

export interface Starter {
  family: string
  gender?: Gender
  name: string
  nature: string
  skills: string[]
}
export interface DepartureRules {
  stories: readonly string[]
  budget: number
  level: number
}
export function drawStory(seed: string, stories: readonly string[]) {
  if (!stories.length || new Set(stories).size !== stories.length) throw Error('Invalid story pool')
  return id.parse(stories[new GameRng(JSON.stringify([seed, 'story'])).nextInt(0, stories.length - 1)])
}
export function selectableStories(content: ExpeditionContent, profile: Campaign['profile']) {
  return (content.world?.spec.stories ?? []).filter(s => {
    const family = content.forSpecies(s.final.species)
    return family && content.canCapture(family, profile, 'final')
  })
}

export function depart(
  content: ExpeditionContent,
  c: Campaign,
  seed: string,
  choices: readonly Starter[],
  rules: DepartureRules,
  selected?: string,
): Journey {
  if (c.run && !['failed', 'cleared'].includes(c.run.phase.kind)) throw Error('Expedition in progress')
  if (
    !rules.stories.length ||
    new Set(rules.stories).size !== rules.stories.length ||
    !Number.isFinite(rules.budget) ||
    id.parse(seed) !== seed
  )
    throw Error('Invalid expedition configuration')
  const world = content.world
  if (
    world &&
    (rules.level !== world.spec.startLevel ||
      rules.budget !== world.spec.budget ||
      JSON.stringify(rules.stories) !== JSON.stringify(world.spec.stories.map(s => s.id)))
  )
    throw Error('Departure rules differ from the active world')
  const starters = choices.map(s => s.family)
  if (
    !choices.length ||
    choices.length > 6 ||
    new Set(starters).size !== choices.length ||
    starters.reduce((sum, key) => sum + departureCost(content, c.profile, key), 0) > rules.budget
  )
    throw Error('Invalid departure team')
  if (selected !== undefined && !selectableStories(content, c.profile).some(s => s.id === selected))
    throw Error('Story is not unlocked')
  const story = selected ?? drawStory(seed, rules.stories)
  const team = choices.map(({ family, name, skills, nature, gender }, i) => {
    const { starter, archived } = content.family(family)
    if (archived) throw Error('Unavailable partner')
    const record = c.profile.collection[family]
    const species = content.index.getSpecies(starter)
    const genders = starterGenders(species.genderRatio, record.genders)
    if (gender !== undefined && !genders.includes(gender)) throw Error('Locked starter gender')
    const legal = new Set(
      species.learnable_skills.filter(s => !s.hidden && s.level <= rules.level).map(s => s.skill_id),
    )
    for (const skill of record.hidden) if (content.canInherit(starter, skill)) legal.add(skill)
    if (!record.natures.includes(nature) || skills.some(s => !legal.has(s))) throw Error('Locked starter selection')
    if (world) assertSkillSlots(defaultEditorSkillSlots, skills, k => content.index.getSkill(k))
    const reservedClimax = skills.find(k => !meetsMoveLevel(content.index, rules.level, k))
    const opening = skills.filter(k => meetsMoveLevel(content.index, rules.level, k))
    if (!opening.length) throw Error('Missing opening move')
    const partner = createMember(content, starterSeed(seed, i), {
      name,
      species: starter,
      skills: opening,
      nature,
      ivs: record.best,
      level: rules.level,
    })
    if (reservedClimax) partner.reservedClimax = reservedClimax
    partner.gender = gender ?? genders[0] ?? partner.gender
    return partner
  })
  return {
    profile: c.profile,
    attempts: c.attempts + 1,
    run: {
      seed,
      serial: c.attempts,
      story,
      ...(selected !== undefined
        ? { storyChoice: 'selected' as const }
        : rules.stories.includes('stargazer')
          ? { storyChoice: 'random' as const }
          : {}),
      ...(world ? { path: [] } : {}),
      starters,
      wins: 0,
      team,
      lead: team[0].id,
      coins: content.rewards.initial,
      modifiers: { relics: {} },
      capsules: { regular: 5, great: 0, ultra: 0, rogue: 0, master: 0 },
      phase: { kind: 'road' },
    },
  }
}
