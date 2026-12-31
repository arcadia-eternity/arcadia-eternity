import { auditArena } from '../standard/arena'
import { openSlots, validateContract, due, promisedMember } from './contracts'
import type { ExpeditionContent } from '../content'
import { validLineup, type Campaign, type Run } from '../run/state'
import { eventPartner } from '../run/capture'
import { selectableStories, drawStory } from '../run/party'
import { trialPositions } from './regionalTrial'
import { breaks } from './registry'
import { chapterFor, firstTrialChapter, routeExits, savedStops, schedule } from './schedule'
import { eventBattle, friendlyLineup } from './events'
import { encounterFor } from './roster'

export function validateRoute(content: ExpeditionContent, r: Run, profile?: Campaign['profile']) {
  const world = content.world
  if (!world) {
    if (r.path) throw Error('Unexpected path')
    return
  }
  const stories = world.spec.stories.map(s => s.id)
  if (r.storyChoice === 'selected') {
    if (!profile || !selectableStories(content, profile).some(s => s.id === r.story))
      throw Error('Story is not unlocked')
  } else {
    const pool = r.storyChoice ? stories : stories.filter(id => id !== 'stargazer')
    if (r.story !== drawStory(r.seed, pool)) throw Error('Story does not match the expedition seed')
  }
  if ((r.story === 'stargazer' && r.wins >= 56) !== (r.starPair !== undefined)) throw Error('Invalid star pair')
  const path = r.path
  const entered = r.wins + Number(r.phase.kind === 'battle' || r.phase.kind === 'failed')
  const visited = breaks.slice(0, -1).filter(start => entered > start).length
  if (
    !path ||
    path.length !== visited ||
    path.some((key, i) => !routeExits(world, r, path.slice(0, i), content.rewards.benefits(r).mapRoutes).includes(key))
  )
    throw Error('Invalid path')
  if (r.recruited) for (const family of r.recruited) content.family(family)
  const plan = r.trialPlan
  if (plan) {
    const chapter = path.length - 1
    const trial = content.events.find(e => e.id === plan.id)?.trial
    if (
      !r.contracts ||
      r.trialBooking ||
      !trial ||
      chapter < firstTrialChapter ||
      trial.region !== path[chapter] ||
      plan.at < r.wins ||
      r.spentInvites?.includes(plan.id) ||
      r.contract?.stages.some(s => s.at === plan.battle) ||
      !trialPositions(openSlots(world, r, breaks[chapter] + 1), trial.wait).some(
        p => p.at === plan.at && p.battle === plan.battle,
      )
    )
      throw Error('Invalid regional trial plan')
  }
  validateContract(content, world, r)
  const ordinary = (wins: number, species: string) => {
    if (!wins || wins > r.wins || wins > 56) return false
    const [stop] = schedule(world, { ...r, wins: wins - 1, dream: undefined }, path.slice(0, chapterFor(wins - 1) + 1))
    return stop.ordinary && stop.roster[0] === species
  }
  if (r.missed && !ordinary(r.missed.wins, r.missed.species)) throw Error('Invalid missed encounter')
  if (r.dream) {
    const { wins, species, source } = r.dream
    const chapter = breaks.findIndex(n => n === wins)
    const region = path[chapter - 1]
    const valid =
      source === 'camp'
        ? ((region === 'grass' && species === 'pet_gusi') || (region === 'water' && species === 'pet_hema')) &&
          !!content.forSpecies(species)
        : source > breaks[chapter - 1] && source <= wins && ordinary(source, species)
    if (chapter < 1 || wins > r.wins || !valid) throw Error('Invalid dream encounter')
  }
  if (r.visit && (r.visit.wins > r.wins || !content.events.some(e => e.id === r.visit?.id)))
    throw Error('Invalid event visit')
  if (r.arena) return auditArena(content, r)
  const visit = r.visit
  const match = visit && visit.wins === r.wins ? content.events.find(e => e.id === visit.id)?.friendly : undefined
  // Existing saves may have booked the same choice as a regular contract.
  const friendly =
    match && match.choice === visit?.choice && !due(r) && r.seenEvents?.includes(match.seenKey ?? visit.id)
      ? match
      : undefined
  if (visit?.result && (!friendly || r.phase.kind !== 'road')) throw Error('Invalid friendly result')
  if (r.phase.kind === 'battle') {
    const saved = JSON.stringify(r.phase.encounter)
    if (r.phase.encounter.loaners || r.phase.encounter.ally || r.phase.encounter.lineup || friendly) {
      const { lineup, ...roster } = r.phase.encounter
      if (!friendly || JSON.stringify(roster) !== JSON.stringify(friendly.build(content, r)))
        throw Error('Invalid friendly roster')
      const selection = friendlyLineup(friendly, r)
      if (selection ? !lineup || !validLineup(r, lineup, selection.limit, selection.fixedLead) : lineup)
        throw Error('Invalid escort lineup')
      return
    }
    const battle = eventBattle(content, world, r)
    const stops = battle ? [battle] : savedStops(world, r, path)
    if (!stops.some(s => JSON.stringify(encounterFor(content, r, s)) === saved))
      throw Error('Encounter does not belong to this route')
  }
  const phase = r.phase
  const wildPair = phase.kind === 'recruit' && phase.wildPair
  if (wildPair && (phase.gift || !phase.attempt || !r.wildDoubles)) throw Error('Invalid double capture')
  // A road gift can arrive at camp, after a peaceful stop or alongside an optional invitation.
  if (phase.kind === 'recruit' && phase.gift) {
    const visit = r.visit
    const family = content.forSpecies(phase.target.species)
    const event = content.events.find(e => e.id === visit?.id)
    if (
      !visit ||
      !event ||
      r.wins - visit.wins > 1 ||
      r.team.length !== 6 ||
      phase.attempt !== 0 ||
      phase.hidden ||
      !family ||
      family.finale ||
      !r.recruited?.includes(family.id) ||
      (event.recruits && !event.recruits.some(item => item.species === phase.target.species))
    )
      throw Error('Invalid event gift')
    const expected = eventPartner(content, { ...r, wins: visit.wins }, phase.target.species, phase.gift)
    if (JSON.stringify(expected) !== JSON.stringify(phase.target)) throw Error('Invalid event partner')
    return
  }
  if (phase.kind === 'capture' || phase.kind === 'recruit') {
    const previous = { ...r, wins: r.wins - 1 }
    const stage = due(previous)
    if (stage) {
      if (wildPair) throw Error('Invalid reserved recruit')
      const second = stage.twinGate?.secondRecruit === phase.target.species
      const promised = promisedMember(content, previous, second ? 'second' : 'first')
      const valid = stage.wild
        ? phase.kind === 'capture'
          ? !phase.hidden
          : phase.attempt > 0
        : phase.kind === 'recruit' && phase.attempt === 0
      if (!promised || !valid || JSON.stringify(promised) !== JSON.stringify(phase.target))
        throw Error('Invalid reserved recruit')
      return
    }
    const valid = savedStops(world, previous, path, wildPair ? 'settled' : 'saved').some(stop => {
      if (!stop.capture && !(stop.invitation && phase.kind === 'recruit')) return false
      const expected = encounterFor(content, previous, stop)
      if (wildPair) {
        if (stop.kind !== 'wild' || expected.enemies.length !== 2) return false
        return expected.enemies.some(
          (target, i) =>
            JSON.stringify(target) === JSON.stringify(phase.target) &&
            (!phase.hidden || phase.hidden === (i === 0 ? expected.capture?.hidden : expected.capture?.secondHidden)),
        )
      }
      if (phase.kind === 'capture' && phase.hidden !== expected.capture?.hidden) return false
      const [target] = expected.enemies
      return JSON.stringify(target) === JSON.stringify(phase.target)
    })
    if (!valid) throw Error('Partner does not belong to this route')
  }
}
