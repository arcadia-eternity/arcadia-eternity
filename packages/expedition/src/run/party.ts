import { GameRng } from '@arcadia-eternity/battle/engine'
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
import { member, type Member, type Campaign, type Journey } from './state'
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
export function createMember(content: ExpeditionContent, seed: string, spec: MemberInput): Member {
  const prototype = content.index.getSpecies(spec.species)
  const rng = new GameRng(seed)
  const ratio = prototype.genderRatio
  const gender =
    ratio === 'Fusion'
      ? Gender.Fusion
      : !ratio
        ? Gender.NoGender
        : rng.next() * (ratio[0] + ratio[1]) < ratio[0]
          ? Gender.Female
          : Gender.Male
  const sample = ([lo, hi]: [number, number]) => Math.round((lo + rng.next() * (hi - lo)) * 100) / 100
  return member.parse({
    ...spec,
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
export function depart(
  content: ExpeditionContent,
  c: Campaign,
  seed: string,
  choices: readonly Starter[],
  rules: DepartureRules,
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
  const story = drawStory(seed, rules.stories)
  const team = choices.map(({ family, name, skills, nature }, i) => {
    const starter = content.family(family).starter
    const record = c.profile.collection[family]
    const legal = new Set(
      content.index
        .getSpecies(starter)
        .learnable_skills.filter(s => !s.hidden && s.level <= rules.level)
        .map(s => s.skill_id),
    )
    for (const skill of record.hidden) legal.add(skill)
    if (!record.natures.includes(nature) || skills.some(s => !legal.has(s))) throw Error('Locked starter selection')
    if (world) assertSkillSlots(defaultEditorSkillSlots, skills, k => content.index.getSkill(k))
    return createMember(content, identity(seed, 'starter', i), {
      name,
      species: starter,
      skills,
      nature,
      ivs: record.best,
      level: rules.level,
    })
  })
  return {
    profile: c.profile,
    attempts: c.attempts + 1,
    run: {
      seed,
      serial: c.attempts,
      story,
      ...(world ? { path: [] } : {}),
      starters,
      wins: 0,
      team,
      lead: team[0].id,
      coins: content.rewards.initial,
      relics: {},
      capsules: { regular: 5, great: 0, ultra: 0, rogue: 0, master: 0 },
      phase: { kind: 'road' },
    },
  }
}
