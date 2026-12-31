import { activePair } from '../run/pairs'
import { GameRng } from '@arcadia-eternity/battle/engine'
import { trainerStop } from '../standard/trainers'
import { wildDoubleChance } from '../run/nectar'
import { identity } from '../run/party'
import type { Run, Encounter } from '../run/state'
import { breaks, chapterFor, type Site, type World, type WorldDefinition } from './registry'

type Position = Pick<
  Run,
  'seed' | 'wins' | 'story' | 'starPair' | 'dream' | 'openingPool' | 'themedTrainers' | 'contracts' | 'wildDoubles'
> & { modifiers?: Run['modifiers']; team?: Run['team']; fusion?: Run['fusion'] }
export interface Stop {
  id: string
  kind: Encounter['kind']
  region: string
  location: string
  roster: string[]
  level: number
  moves?: string[]
  ordinary?: boolean
  capture?: number
  invitation?: true
  trainer?: Encounter['trainer']
}
const stream = (seed: string, path: string[], label: string) => new GameRng(identity('voyage', seed, ...path, label))
export function exits(world: World, seed: string, path: string[], all = false) {
  const rng = stream(seed, path, 'exits')
  if (!path.length) return rng.shuffle([...world.spec.origins]).slice(0, 1)
  if (path.length >= 6) return []
  const current = world.region(path.at(-1)!)
  const local = rng.shuffle(current.exits ?? world.south.filter(key => key !== current.id))
  if (path.length < 2) return all ? local : local.slice(0, 2)
  const across = rng.shuffle([...world.crossings(current.id)])
  if (!across.length) return all ? local : local.slice(0, 2)
  return rng.shuffle(all ? [...local, ...across] : [local[0], across[0]])
}
export function routeExits(world: World, run: Run, path: string[], all: boolean) {
  const options = exits(world, run.seed, path, all)
  if (
    path.at(-1) === 'grass' &&
    run.storyFlags?.includes('friendship-pollen') &&
    !options.includes('water') &&
    exits(world, run.seed, path, true).includes('water')
  )
    options.push('water')
  if (run.routeErrand?.chapter !== path.length) return options
  const target = run.routeErrand.kind === 'ice' ? 'ice' : 'grass'
  return !options.includes(target) && exits(world, run.seed, path, true).includes(target)
    ? [...options, target]
    : options
}

// Chapters are zero-based. New regional trials start in the third region.
export const firstTrialChapter = 2

export { chapterFor } from './registry'

export const seahorseCount = 5
export const seahorseEscort = 'seahorse-escort'
export const seahorseGuide = 'seahorse-guide'

// A second departure from grass is possible only in chapter three.
export function seahorseJourney(run: Run) {
  const grass = run.storyFlags?.includes('seahorse-return') ? 2 : (run.path?.indexOf('grass') ?? -1)
  if (grass < 0 || grass >= 3) return
  const departure = breaks[grass + 1]
  const escorted = !!run.spentInvites?.includes(seahorseEscort)
  const aboard = run.wins - departure + 1
  const waterbound = escorted && run.wins === departure
  const inWater = escorted && run.path?.[grass + 1] === 'water' && run.wins < breaks[grass + 2]
  return {
    waterbound,
    passengers: (waterbound || inWater) && aboard >= 1 && aboard <= seahorseCount ? aboard : undefined,
    reunited: inWater && aboard >= seahorseCount,
    photo: run.wins === breaks[grass + 2] && !!run.spentInvites?.includes(seahorseGuide),
  }
}

function ending(world: World, position: Position, path: string[]): Stop {
  const { story, seed, wins } = position
  const s = world.story(story)
  const offset = wins - breaks[6]
  const level = world.spec.ending[offset]
  if (!level) throw Error('No further encounters')
  const region = s.title
  const draw = (label: string) => stream(seed, [...path, story], label)
  if (s.id === 'stargazer' && offset < 3) {
    if (offset === 2)
      return { region, id: s.guardSite, location: s.guardSite, kind: 'champion', roster: [...s.guards], level }
    // Preview tools without a profile sample from the complete set.
    const pair = position.starPair ?? draw('star-pair').nextInt(0, s.guards.length - 1)
    const site = s.rare[(pair + offset) % s.rare.length]
    return {
      region,
      id: world.name(site.species),
      location: site.location,
      kind: 'wild',
      roster: [site.species],
      level,
      capture: 0.2,
    }
  }
  const guards = draw('guard')
    .shuffle([...s.guards])
    .slice(0, s.guardCount)
  if (offset === 3)
    return {
      region,
      id: world.name(s.final.species),
      location: s.final.location,
      kind: 'final',
      roster: [s.final.species],
      level,
      moves: s.moves,
      capture: 0.25,
    }
  if (offset === 2) {
    // Keep the two rare encounters unchanged. Prefer reserves that were not just encountered.
    const roster = position.themedTrainers
      ? [
          ...new Set([
            ...draw('guard').shuffle([...s.guards]),
            ...draw('rare')
              .shuffle([...s.rare])
              .reverse()
              .map(site => world.form(site.species, level)),
          ]),
        ].slice(0, 6)
      : guards
    return { region, id: s.guardSite, location: s.guardSite, kind: 'champion', roster, level }
  }
  const rare = draw('rare')
    .shuffle([...s.rare])
    .sort((a, b) => Number(guards.includes(a.species)) - Number(guards.includes(b.species)))
  const site = rare[offset]
  return {
    region,
    id: world.name(site.species),
    location: site.location,
    kind: 'wild',
    roster: [site.species],
    level,
    capture: 0.2,
  }
}

function wildSlots(world: World, chapter: number) {
  const length = breaks[chapter + 1] - breaks[chapter]
  const trainers = world.spec.chapters[chapter].trainers
  return Array.from({ length: length - 1 }, (_, i) => i + 1).filter(n => !trainers.includes(n))
}
export function clue(world: World, position: Position, path: string[]) {
  const chapter = chapterFor(position.wins)
  if (chapter >= 6 || !world.region(path[chapter]).uncommon.length) return
  const battle = breaks[chapter] + wildSlots(world, chapter).at(-2)!
  if (position.wins >= battle) return
  const [target] = schedule(world, { ...position, wins: battle - 1 }, path)
  return { battle, location: target.location, species: target.roster[0] }
}
// One-based itinerary slot. Optional event replacements do not change the baseline.
export function scheduledLevel(spec: WorldDefinition, slot: number) {
  const chapter = chapterFor(slot - 1)
  if (chapter === 6) return spec.ending[slot - breaks[6] - 1]
  const local = slot - breaks[chapter]
  const length = breaks[chapter + 1] - breaks[chapter]
  const tuning = spec.chapters[chapter]
  if (local === length) return tuning.challenge
  const base = Math.round(tuning.first + ((tuning.last - tuning.first) * (local - 1)) / (length - 2))
  return base + (local === 5 && !tuning.trainers.includes(local) ? 2 : 0)
}

export function schedule(world: World, position: Position, path: string[]): Stop[] {
  return routeStops(world, position, path, 'live')
}

// A pending battle or recruit from an older save must still validate against its original offers.
export function savedStops(
  world: World,
  position: Position,
  path: string[],
  mode: 'saved' | 'settled' = 'saved',
): Stop[] {
  return routeStops(world, position, path, mode)
}

function routeStops(world: World, position: Position, path: string[], mode: 'live' | 'saved' | 'settled'): Stop[] {
  const { wins, seed } = position
  const chapter = chapterFor(wins)
  if (chapter === 6) return [ending(world, position, path)]
  const area = world.region(path[chapter])
  const region = area.id
  const local = wins - breaks[chapter] + 1
  const length = breaks[chapter + 1] - breaks[chapter]
  const tuning = world.spec.chapters[chapter]
  const level = scheduledLevel(world.spec, wins + 1)
  const rng = (label: string) => stream(seed, path, label)
  const single = (site: Site, level: number): Pick<Stop, 'location' | 'region' | 'roster' | 'id' | 'level'> => ({
    region,
    location: site.location,
    roster: [site.species],
    level,
    id: world.name(site.species),
  })
  if (local === length) {
    const leader = rng('leader').shuffle([...area.leaders])[0]
    return [{ ...single(leader, level), kind: 'leader', capture: 0.35 }]
  }
  // Check the actual encounter form, not the fully evolved habitat entry.
  // Older saves must reproduce their original deck for encounter validation.
  const eligible = (species: string) => !position.openingPool || chapter !== 0 || world.baseStatTotal(species) < 950
  const allowedSite = (site: Site) => eligible(world.form(site.species, level))
  if (tuning.trainers.includes(local)) {
    if (position.themedTrainers)
      return [trainerStop(world, path, chapter, local, level, rng('trainer-' + local), eligible)]
    const picks = rng('trainer-' + local)
      .shuffle([...area.common, ...area.uncommon])
      .filter(allowedSite)
      .slice(0, 2 + Math.floor(chapter / 3))
    return [
      {
        id: area.name + '训练师 ' + local,
        region,
        location: picks[0].location,
        level,
        kind: 'trainer',
        roster: picks.map(p => world.form(p.species, level)),
      },
    ]
  }

  // A trainer takes a battle slot but never advances the wild deck. Reserve the
  // announced uncommon family for the last guaranteed wild slot before invitations.
  const slots = wildSlots(world, chapter)
  const cursor = slots.indexOf(local)
  const common = rng('common')
    .shuffle([...area.common])
    .filter(allowedSite)
  const uncommon = rng('uncommon')
    .shuffle([...area.uncommon])
    .filter(allowedSite)
  const target = uncommon.shift()
  const pool = [...common, ...uncommon]
  const promised = slots.length - 2
  const site =
    target && cursor === promised ? target : pool[(cursor - Number(!!target && cursor > promised)) % pool.length]
  const wild: Stop = {
    ...single(site, level),
    id: site.location,
    kind: 'wild',
    roster: [world.form(site.species, level)],
    ordinary: common.includes(site),
    capture: site === target ? 0.25 : 0.45,
  }
  if (local === 1 && position.dream?.wins === wins)
    return [
      {
        ...wild,
        ordinary: false,
        location:
          position.dream.source === 'camp'
            ? position.dream.species === 'pet_gusi'
              ? '小小葵的梦境'
              : '乌达的梦境'
            : '精灵梦境',
        id: world.name(position.dream.species),
        roster: [position.dream.species],
      },
    ]
  if (position.wildDoubles && chapter > 0 && wild.ordinary && common.length > 1 && position.team) {
    // A double already won can have consumed the last nectar or lost a party member.
    // Recreate the partner independently of the roll and the chapter's original deck.
    const doubles =
      mode === 'settled'
        ? position.team.length > 1
        : position.team.filter(m => m.hp > 0).length >
            (activePair({ team: position.team, fusion: position.fusion }) ? 2 : 1) &&
          rng('wild-double-' + local).next() < wildDoubleChance(position)
    if (doubles) {
      // Region pools already contain distinct families, including before evolution.
      const others = common.filter(s => s !== site)
      const partner = others[rng('wild-partner-' + local).nextInt(0, others.length - 1)]
      wild.roster.push(world.form(partner.species, level))
    }
  }
  const options = [wild]
  if (!position.contracts && local === length - 1) {
    const candidates = area.trial && (mode !== 'live' || chapter >= firstTrialChapter) ? [area.trial] : []
    if (world.spec.invitations.length) candidates.push(rng('challenge').shuffle([...world.spec.invitations])[0])
    for (const trial of candidates)
      options.push({ ...single(trial, tuning.challenge), kind: 'leader', invitation: true })
  }
  return options
}

export function forecast(world: World, run: Run) {
  const path = run.path
  if (!path) throw Error('Missing path')
  const story = world.story(run.story)
  const revealed = run.wins >= 40
  const finale =
    run.wins >= 56 ? Array.from({ length: 4 }, (_, i) => ending(world, { ...run, wins: 56 + i }, path)) : undefined
  return {
    hint: run.wins >= 10 ? story.hint : undefined,
    title: revealed ? story.title : undefined,
    warning: revealed ? story.warning : undefined,
    finale,
  }
}
