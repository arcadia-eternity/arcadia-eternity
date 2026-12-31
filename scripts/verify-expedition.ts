import { verifyStars, verifyStarBattles } from './verify-expedition-stars.ts'
import { selectStarPair } from '../packages/expedition/src/standard/starInvitation.ts'
import { fullKnightParty, knightChallenge, tunnelChallenge } from './verify-expedition-knights.ts'
import { sampleEvents } from './verify-expedition-events.ts'
import { adjustMoves } from '../packages/expedition/src/world/slots'
import { beginRecall, getRecallChoices } from '../packages/expedition/src/standard/memory'
import { fullParty, compareFullParties } from './verify-expedition-experience.ts'
import { memberMaxHp } from '../packages/expedition/src/run/member'
import { due } from '../packages/expedition/src/world/contracts'
import { verifyGrowth } from './verify-expedition-growth.ts'
import { verifyInvasion } from '../packages/expedition/test/invasion.ts'
import { verifyPhantom } from './verify-expedition-phantom.ts'
import { verifyTrialRoutes } from './verify-expedition-trials.ts'
import { verifyInvitations } from './verify-expedition-invitations.ts'
import { verifyGuardianJourney } from './verify-expedition-guardian-journey.ts'
import { verifyBarrier, verifyCounterplay, verifyGuardians } from './verify-expedition-guardians.ts'
import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import { mkdtemp, writeFile, rm, readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { expeditionRelease, readCommunityGroups, withExpeditionProject } from './expedition-release.ts'
import recipe from '../packages/expedition/standard-packages.ts'
import { resolve } from 'node:path'
import { prepareNpmProject, emptyNpmContentHost } from '@arcadia-eternity/pack-loader/node'
import { buildDisplayLocales } from '@arcadia-eternity/pack-loader/native'
import {
  individualValueSpread,
  BattleStatus,
  BattleMessageType,
  readNatureCatalog,
  elementMultiplier,
  ELEMENT_CHART,
} from '@arcadia-eternity/const'
import { chooseAction, battlePolicies, setGlobalLogger } from '@arcadia-eternity/battle/engine'
import {
  environmentDigest,
  prepareSandboxContent,
  type BundledEffects,
  type SandboxContent,
} from '@arcadia-eternity/battle/sandbox/effects'
import { createHostBattle, LocalBattleSystem } from '@arcadia-eternity/battle/host'
import {
  createMember,
  collect,
  bossStatus,
  addCapsules,
  captureActionId,
  experienceAt,
  captureWindow,
  checkpointFor,
  collectionGuide,
  standardCampaign,
  drawStory,
  expeditionExtension,
  standardBattleBundle,
  expeditionBackground,
  journey,
  journeyBattleInput,
  launch,
  learnable,
  recallWindow,
  marketWindow,
  starterOptions,
  observeBattle,
  initialFamilies,
  prepareExpedition,
  restore,
  roadWindow,
  standardPack,
  type ExpeditionContent,
  type Journey,
  type Member,
} from '../packages/expedition/src'

import { exits, schedule, chapterFor } from '../packages/expedition/src/world/schedule'
import { encounterFor, grow } from '../packages/expedition/src/world/roster'
import { treasureEligible } from '../packages/expedition/src/standard/treasure'

setGlobalLogger({ debug() {}, info() {}, warn: console.warn, error: console.error })
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    'guardian-region': { type: 'string', multiple: true },
    'guardian-later-only': { type: 'boolean' },
    'guardian-journey-only': { type: 'boolean' },
    'phantom-only': { type: 'boolean' },
    'experience-only': { type: 'boolean', default: false },
    'event-samples': { type: 'string' },
    'trial-input': { type: 'string' },
    'schedules-only': { type: 'boolean', default: false },
    'targeted-only': { type: 'boolean' },
    'level-bonus': { type: 'string', default: '0' },
  },
})
const bonus = Number(values['level-bonus'])
assert(Number.isInteger(bonus) && bonus >= 0 && bonus <= 10, 'Expected --level-bonus=0..10')
assert(positionals.length <= 1)
const owner = { platform: 'lamp', account: 'verification' } as const
function roundTrip(content: ExpeditionContent, c: Journey) {
  const save = checkpointFor(content, owner, c.run.wins, c)
  return journey(restore(content, owner, JSON.parse(JSON.stringify(save)), 'audit').campaign)
}

// This exercises legal player inputs against the native opponent. It measures reachability only.
async function fight(
  host: SandboxContent,
  content: ExpeditionContent,
  c: Journey,
  options: { onSoloTurn?: (turn: number) => void; partnerCase?: 'starter' | 'wipe' } = {},
) {
  host.beginSession()
  try {
    const input = journeyBattleInput(content, c)
    if (options.partnerCase === 'wipe') {
      // Put both partners in lethal range without changing the expedition save.
      assert(c.run.phase.kind === 'battle' && c.run.phase.encounter.ally)
      input.options!.opening!.pets![c.run.phase.encounter.ally.id] = { hp: 1 }
    }
    const battle = createHostBattle(host.content, input)
    const system = new LocalBattleSystem(battle, host.content)
    const result = observeBattle(content, c.run, system)
    const starBoss = c.run.story === 'stargazer' && c.run.wins === 59
    const casts: string[] = []
    if (starBoss) {
      system.BattleEvent(e => {
        if (e.type === BattleMessageType.SkillUse && e.data.user === battle.playerB.team[0].id)
          casts.push(e.data.baseSkill)
      })
    }
    try {
      await system.ready()
      if (c.run.phase.kind === 'battle' && c.run.phase.encounter.lineup && !c.run.phase.encounter.ally) {
        assert.deepEqual(
          battle.playerA.activePets.map(m => m.id),
          c.run.phase.encounter.lineup.slice(0, 2),
        )
      }
      const objective = due(c.run)?.objective
      let inputs = 0
      for (;;) {
        const pending = await system.waitForPendingDecision()
        if (battle.status === BattleStatus.Ended) break
        assert(++inputs < 250, 'Input loop stalled')
        const ally = battle.playerA.doubles?.ally ?? (options.onSoloTurn ? battle.playerA.team[0] : undefined)
        if (
          ally &&
          !ally.isAlive &&
          battle.playerA.team.filter(p => p.isAlive).length === 1 &&
          battle.playerB.activePets.length > 1
        )
          options.onSoloTurn?.(battle.currentTurn)
        if (c.run.wins === 59) {
          const rival = battle.playerB
          const pet = rival.activePet.toMessage(rival.id, true)
          assert.equal(pet.level, 105, 'Final boss battle level')
          const status = bossStatus(c.run, pet, battle.currentTurn)
          assert(status, 'Missing final boss')
          console.log('Final', battle.currentTurn, pet.currentHp, rival.currentRage, status.title, status.phase)
        }
        // Keep the protected member alive for the optional contract reward.
        const retreat =
          objective?.kind === 'protect' && battle.playerA.activePet.id === objective.member
            ? pending.selections[0]?.find(action => action.type === 'switch-pet')
            : undefined
        await system.submitAction(retreat ?? chooseAction(battle.playerA, battlePolicies.offensive))
      }
      if (starBoss) {
        const rival = battle.playerB.team[0]
        assert.equal(rival.stat.maxHp, 1100)
        assert.equal(rival.skills.length, 14)
        assert.equal(casts[0], 'star-shadow-community:skill_xingchenhuandun')
        console.log('Stargazer casts', casts)
      }
      const settled = (await result.settle(c)).campaign
      if (c.run.phase.kind === 'battle' && (c.run.phase.encounter.ally || c.run.phase.encounter.lineup)) {
        const player = battle.playerA
        if ((c.run.phase.encounter.allyRole || !c.run.phase.encounter.ally) && settled.run.visit?.result === 'won')
          assert(battle.playerB.team.every(m => !m.isAlive))
        if (options.partnerCase === 'starter') {
          assert(!player.team[0].isAlive && player.team[1].isAlive, 'Expected the partner to win alone')
        }
        const party = player.team.filter(m => m !== player.doubles?.ally)
        if (party.every(m => !m.isAlive)) {
          assert.equal(settled.run.visit?.choice, 'lost')
          assert.deepEqual(
            settled.run.team,
            c.run.team.map(m => {
              if (!party.some(p => p.id === m.id)) return m
              const reserve = c.run.team.some(r => r.hp > 0 && !party.some(p => p.id === r.id))
              return { ...m, hp: !reserve && m.id === party[0].id ? 1 / memberMaxHp(content.index, m) : 0 }
            }),
          )
        } else assert.deepEqual(settled.run.team, c.run.team)
      }
      return settled
    } finally {
      result.dispose()
      await system.cleanup()
    }
  } finally {
    host.endSession()
  }
}

function shop(content: ExpeditionContent, c: Journey) {
  const market = marketWindow(content, c)
  const { actions } = market
  const state = () => actions.checkpoint.state
  // A surviving reserve buys another action against the final boss. Save the
  // last top-ups until the gatekeeper is down, and revive before healing.
  const lastStop = c.run.wins === 59
  const members = [...c.run.team].sort((a, b) => Number(!b.hp) - Number(!a.hp) || b.level - a.level)
  for (const member of members) {
    for (const key of member.hp === 0
      ? ['revive']
      : member.hp < 0.3
        ? ['potion.large', 'potion']
        : member.hp < (lastStop ? 0.75 : 0.48)
          ? ['potion']
          : []) {
      const buy = market.buy(key, member.id, 'supply')
      if (actions.canExecute(buy)) {
        actions.execute(buy)
        break
      }
    }
  }
  const phase = state().run.phase
  assert(phase.kind === 'reward' && phase.offers)
  const board = phase.offers
  if (lastStop) {
    for (const m of state().run.team) {
      if (m.hp <= 0 || m.hp >= 0.9) continue
      for (const key of ['potion.full', 'potion.large', 'potion']) {
        const buy = market.buy(key, m.id, 'supply')
        if (!actions.canExecute(buy)) continue
        actions.execute(buy)
        break
      }
    }
  }
  for (const key of board.shelf) {
    const reward = content.rewards.item(key)
    if (c.run.wins > 35) continue
    if (reward.category !== 'gem' && reward.category !== 'emblem') continue
    for (const target of market.targets(state(), key)) {
      const buy = market.buy(key, target, 'shop')
      if (
        actions.canExecute(buy) &&
        state().run.coins - market.price(state(), key, false) > content.rewards.base(c.run.wins) * 30
      ) {
        actions.execute(buy)
        break
      }
    }
  }
  const options = board.free
    .flatMap(key => {
      const d = content.rewards.item(key)
      return market.targets(state(), key).map(target => ({
        action: market.take(key, target),
        priority:
          d.category === 'money'
            ? 8
            : d.category === 'medicine'
              ? 7
              : d.category.startsWith('capsule.')
                ? 6
                : d.category === 'gem'
                  ? 5
                  : 1,
      }))
    })
    .sort((a, b) => b.priority - a.priority)
  const decision = options.find(x => actions.canExecute(x.action))?.action ?? market.pass()
  actions.execute(decision)
  const next = resolveRecall(content, state())
  if (next.run.phase.kind !== 'reward') return next
  const remaining = marketWindow(content, next)
  remaining.actions.execute(remaining.pass())
  return remaining.actions.checkpoint.state
}

function resolveRecall(content: ExpeditionContent, state: Journey): Journey {
  if (!state.run.recall) return state
  const choice = recallWindow(content, state)
  const add = choice.choices.find(v => v.equip)
  choice.actions.execute(add ? choice.learn(add.move, null) : choice.stop())
  return resolveRecall(content, choice.actions.checkpoint.state)
}

function outfit(content: ExpeditionContent, c: Journey): Journey {
  const road = roadWindow(content, c)
  if (c.run.arena) {
    road.actions.execute(road.choose('leave'))
    return outfit(content, roundTrip(content, road.actions.checkpoint.state))
  }
  if (road.event) {
    const choice =
      road.event.options.find(o => o.skill) ??
      road.event.options.find(o => o.emblem && !c.run.team.find(m => o.key.startsWith(m.id + '/'))?.emblem) ??
      road.event.options[0]
    // A cancelled camp mushroom reopens the same menu. Only start it if we can learn a move.
    const skip =
      choice.key.startsWith('recall/') &&
      !getRecallChoices(content, c, choice.key.slice('recall/'.length)).some(v => v.equip)
    road.actions.execute(road.choose(skip ? 'leave' : choice.key))
    const next = roundTrip(content, resolveRecall(content, road.actions.checkpoint.state))
    assert.equal(next.run.wins - c.run.wins, (next.run.peacefulStops ?? 0) - (c.run.peacefulStops ?? 0))
    if (next.run.phase.kind === 'battle') return next
    if (next.run.phase.kind === 'recruit' && next.run.phase.gift) {
      const offer = captureWindow(content, next)
      offer.actions.execute(offer.recruit('keep'))
      return outfit(content, roundTrip(content, offer.actions.checkpoint.state))
    }
    return outfit(content, next)
  }
  const { actions } = road
  const offer = road.offers.find(o => o.stop.invitation) ?? road.offers[0]
  const opponent = content.index.getSpecies(offer.stop.roster[0])
  // Estimate moves from the same projection as the player's loadout, including inactive gems on recalled moves.
  function evaluate(m: Member, move: string) {
    const s = content.index.getSkill(move)
    const owner = content.index.getSpecies(m.species)
    const stats = content.rewards.preview?.(m, move) ?? s
    const hits = Array.isArray(s.multihit) ? (s.multihit[0] + s.multihit[1]) / 2 : (s.multihit ?? 1)
    const strength =
      (stats.power *
        hits *
        (s.sureHit ? 1 : stats.accuracy / 100) *
        elementMultiplier(ELEMENT_CHART, s.element, opponent.element) *
        (owner.element === s.element ? 1.5 : 1)) /
      (1 + stats.rage / 50)
    return { strength, rage: stats.rage }
  }
  function best(m: Member) {
    const moves = m.skills.map(id => evaluate(m, id)).filter(s => s.rage <= 20)
    const incoming = elementMultiplier(ELEMENT_CHART, opponent.element, content.index.getSpecies(m.species).element)
    return (Math.max(0, ...moves.map(s => s.strength)) * m.level * m.hp) / Math.max(0.5, incoming)
  }
  for (const m of c.run.team) {
    const strength = (id: string) => evaluate(m, id).strength
    for (const move of learnable(content, c, m)) {
      const equip = road.equip(m.id, move)
      if (strength(move) <= 0) continue
      if (actions.canExecute(equip)) actions.execute(equip)
      else {
        const old = road.moveOptions(m, move).replace.sort((a, b) => strength(a) - strength(b))[0]
        if (old && strength(move) > strength(old)) actions.execute(road.replaceNewMove(m.id, move, old))
      }
    }
  }
  const lead = actions.checkpoint.state.run.team.filter(m => m.hp > 0).sort((a, b) => best(b) - best(a))[0]
  if (lead.id !== c.run.lead) actions.execute(road.lead(lead.id))
  actions.execute(road.proceed(offer.key))
  return actions.checkpoint.state
}

async function verify(host: SandboxContent, content: ExpeditionContent, seed: string, story: string, boss: number) {
  const initial = standardCampaign(content, seed)
  const starters = initialFamilies.map(key => starterOptions(content, initial.profile, key).choice)
  let c = launch(content, initial, seed, starters)
  if (bonus) {
    console.log('Mechanics test only: initial party level bonus', bonus)
    for (const member of c.run.team) member.level += bonus
  }
  assert.equal(c.run.story, story)
  const trace: string[] = []
  while (c.run.wins < 60) {
    const next = outfit(content, roundTrip(content, c))
    assert.deepEqual(next, outfit(content, c))
    c = roundTrip(content, next)
    const n = c.run.wins + 1
    const phase = c.run.phase
    assert(phase.kind === 'battle')
    const e = phase.encounter
    if (e.loaners || e.ally || e.lineup) {
      const result = roundTrip(content, await fight(host, content, c))
      assert.equal(result.run.wins, c.run.wins)
      if (e.loaners) assert.deepEqual(result.run.team, c.run.team)
      assert.deepEqual(result.profile, c.profile)
      const road = roadWindow(content, result)
      if ((e.ally || e.lineup) && result.run.visit?.choice === 'lost') {
        assert.notEqual(road.event?.id, result.run.visit.id)
        c = result
        continue
      }
      const reward = e.loaners && result.run.visit?.result === 'won' ? 'tickets' : 'leave'
      const choice = road.event?.options.find(o => o.key === reward) ?? road.event?.options.find(o => !o.disabled)
      if (choice) road.actions.execute(road.choose(choice.key))
      c = roundTrip(content, road.actions.checkpoint.state)
      continue
    }
    const originallyScheduled = schedule(content.world!, c.run, c.run.path!)[0]
    if (originallyScheduled.kind === 'trainer') assert.equal(e.kind, 'trainer', 'Lost a scheduled trainer')
    if (n >= 57) console.log('Reserve', c.run.coins, 'coins', c.run.team.map(m => m.name).join('/'))
    if (n === 60) assert.equal(content.index.getSpecies(e.enemies[0].species).num, boss)
    console.log(
      seed,
      n,
      e.region,
      e.location,
      e.enemies.map(m => m.name).join('/'),
      c.run.team.map(m => m.level + '@' + Math.round(m.hp * 100)).join(' '),
    )
    const before = c
    c = roundTrip(content, await fight(host, content, c))
    if (c.run.phase.kind === 'road' && c.run.visit?.choice === 'lost') {
      assert.equal(c.run.wins, before.run.wins)
      if (due(before.run)?.twinGate || before.run.contract?.id === 'star-invitation')
        assert.deepEqual(c.run.team, before.run.team)
      assert.deepEqual(c.profile, before.profile)
      assert.deepEqual(roadWindow(content, c).offers[0].stop, originallyScheduled)
      continue
    }
    trace.push(e.kind === 'trainer' && originallyScheduled.kind !== 'trainer' ? 'event' : e.kind)
    assert.equal(c.run.wins, n, 'Defeat at ' + seed + ' battle ' + n)
    while (c.run.phase.kind === 'capture' || c.run.phase.kind === 'recruit') {
      const capture = captureWindow(content, c)
      const target = c.run.phase.target
      const weak = [...c.run.team].sort((a, b) => a.hp - b.hp)[0]
      const choice = c.run.team.length < 6 ? 'append' : weak.hp < 0.5 ? weak.id : 'keep'
      if (c.run.phase.kind === 'recruit') capture.actions.execute(capture.recruit(choice))
      else {
        const ball = (['regular', 'great', 'ultra', 'rogue', 'master'] as const).find(key => c.run.capsules[key])
        capture.actions.execute(
          ball && choice !== 'keep' && (choice === 'append' || target.level >= weak.level - 5)
            ? capture.throwBall(ball)
            : capture.pass(),
        )
      }
      c = capture.actions.checkpoint.state
    }
    if (n < 60) c = shop(content, roundTrip(content, c))
  }
  const end = roundTrip(content, c)
  assert.equal(end.run.phase.kind, 'cleared')
  assert.equal(end.profile.clears, 1)
  assert.deepEqual(end.profile.history, [
    {
      serial: 0,
      seed,
      story,
      cleared: true,
      wins: 60,
      ...(end.run.peacefulStops && { peacefulStops: end.run.peacefulStops }),
      path: end.run.path,
      starters: end.run.starters,
      team: end.run.team,
      relics: end.run.modifiers.relics,
    },
  ])
  assert.equal(end.profile.wins, 60 - (end.run.peacefulStops ?? 0))
  assert.equal(end.run.path?.length, 6)
  assert.equal(trace.filter(k => k === 'trainer').length, 9)
  assert.deepEqual(trace.slice(-4), ['wild', 'wild', 'champion', 'final'])
  console.log('Cleared', story, end.run.path)
}

function checkRoutesWithoutEvents(content: ExpeditionContent) {
  const fixtures: Journey[] = []
  content = { ...content, events: [] }
  for (const [seed, story] of [
    ['voyage-0', 'joseph'],
    ['voyage-2', 'satan'],
    ['voyage-1', 'stargazer'],
  ] as const) {
    const campaign = standardCampaign(content, 'declined-' + story)
    const choices = initialFamilies.map(key => starterOptions(content, campaign.profile, key).choice)
    let c = launch(content, campaign, seed, choices)
    assert.equal(c.run.story, story)
    for (let wins = 0; wins < 60; wins++) {
      const road = roadWindow(content, c)
      const offer = road.offers.find(o => !o.stop.invitation)
      assert(offer, 'No ordinary path without optional content: ' + story + ' / ' + wins)
      road.actions.execute(road.proceed(offer.key))
      const entered = roundTrip(content, road.actions.checkpoint.state)
      assert(entered.run.phase.kind === 'battle' && !entered.run.contract)
      assert.equal(entered.run.phase.encounter.kind === 'final', wins === 59)
      if (wins === 0 && seed === 'voyage-0') {
        const catchable = addCapsules(entered, 'master')
        fixtures.push(catchable, roundTrip(content, fullParty(content, catchable)))
      }
      if (wins === 59) {
        assert.equal(offer.stop.level, 105)
        fixtures.push(entered)
      }
      const encounter = entered.run.phase.encounter
      const member = entered.run.team[0]
      if (wins === 51) {
        assert.equal(offer.stop.level, 97)
        console.log(
          'Before trainer 52',
          story,
          entered.run.team.map(m => m.level),
        )
        assert.equal(member.level, offer.stop.level)
        for (const reserve of entered.run.team.slice(1)) assert.equal(reserve.level, offer.stop.level - 2)
      }
      const run = grow(
        content,
        { ...entered.run, wins: wins + 1 },
        [
          {
            member: member.id,
            defeats: encounter.enemies.length,
            defeated: encounter.enemies.map(m => m.id),
            direct: [],
            indirect: 0,
            shieldDamage: 0,
            moves: [],
          },
        ],
        encounter,
      )
      if (wins === 55 && story === 'stargazer') run.starPair = selectStarPair(content, entered.profile, seed)
      c = { ...entered, run: { ...run, phase: { kind: 'road' } } }
      if (wins === 59) {
        assert.equal(run.team[0].level, 100)
        console.log(
          '60 scheduled victories',
          story,
          run.team.map(m => m.level),
        )
      }
    }
  }
  console.log('Validated all three finales through the road action and checkpoint without optional events.')
  return fixtures
}

// Stage only the pre-battle collection and progress. The actual first
// scheduled opponent, native battle and recall action must complete the route.
async function verifyCommunityLearning(host: SandboxContent, content: ExpeditionContent, fixture: Journey) {
  const ns = 'seven-purgatories-community:'
  const species = ns + 'pet_yilidan'
  const skill = ns + 'skill_moji'
  const family = content.forSpecies(species)!.id
  const actor = createMember(content, 'trial-learner', {
    species,
    name: '伊利丹',
    level: 45,
    skills: ['skill_lizhua'],
    ivs: individualValueSpread(31),
    nature: 'Hardy',
  })
  const profile = collect(content, fixture.profile, { family, ivs: actor.ivs, nature: actor.nature }, 'capture')
  assert.deepEqual(profile.collection[family].hidden, [])
  profile.originalTrialProgress = { [species]: { [skill]: 29 } }
  const sent = roundTrip(content, { ...fixture, profile, run: { ...fixture.run, team: [actor], lead: actor.id } })
  const won = roundTrip(content, await fight(host, content, sent))
  assert(won.profile.collection[family].hidden.includes(skill))
  assert(!won.profile.originalTrialProgress?.[species]?.[skill])
  assert.equal(won.profile.collection[family].hidden.filter(m => m === skill).length, 1)
  assert.equal(won.run.phase.kind, 'reward')
  // A free slot auto-equips the unlocked move. Replace it before testing recall.
  assert(won.run.team[0].skills.includes(skill))
  const unequipped = adjustMoves(content.index, won.run.team[0], skill, ns + 'skill_moguang')
  assert(unequipped && !unequipped.skills.includes(skill))
  const recall = recallWindow(content, beginRecall({ ...won, run: { ...won.run, team: [unequipped] } }, actor.id, 1))
  recall.actions.execute(recall.learn(skill, null))
  assert(roundTrip(content, recall.actions.checkpoint.state).run.team[0].skills.includes(skill))
  console.log('Verified native community first-turn unlock and recall', skill)
}

async function verifyBattleGrowth(host: SandboxContent, content: ExpeditionContent, fixtures: Journey[]) {
  for (const c of fixtures) {
    host.beginSession()
    try {
      const battle = createHostBattle(host.content, journeyBattleInput(content, c))
      const system = new LocalBattleSystem(battle, host.content)
      const observer = observeBattle(content, c.run, system)
      try {
        await system.ready()
        const pending = await system.waitForPendingDecision()
        if (c.run.wins === 59) {
          assert.equal(battle.playerB.activePet.level, 105)
          const pet = battle.playerB.activePet.toMessage(battle.playerB.id, true)
          assert.equal(pet.level, 105)
          const status = bossStatus(c.run, pet, battle.currentTurn)
          assert(status && !('skill' in status) && !('intent' in status), c.run.story + ' exposed its selection')
          assert.equal(battle.playerA.activePet.level, 100)
          console.log('Verified Lv.105', c.run.story)
          continue
        }
        const ball = pending.selections[0].find(
          s => s.type === 'action' && s.action === captureActionId && s.option === 'master',
        )
        assert(ball)
        await system.submitAction(ball)
        const caught = roundTrip(content, (await observer.settle(c)).campaign)
        assert(caught.run.phase.kind === 'recruit')
        assert(c.run.phase.kind === 'battle')
        const enemy = c.run.phase.encounter.enemies[0]
        const base = content.experienceYields!.get(enemy.species)!
        const raw = Math.floor((base * enemy.level) / 7)
        const lead = c.run.team[0]
        const expected = Math.floor(
          raw * (3 + 0.32 * enemy.level) * ((2 * enemy.level + 10) / (enemy.level + lead.level + 10)) ** 2.5,
        )
        assert(expected > 0)
        assert.equal(caught.run.team[0].experience, experienceAt(lead.level) + expected)
        assert(caught.run.team.every(m => (m.experience ?? 0) > experienceAt(8)))
        const capture = captureWindow(content, caught)
        const full = caught.run.team.length === 6
        if (full) assert(!capture.actions.canExecute(capture.recruit('append')))
        capture.actions.execute(capture.recruit(full ? caught.run.team[5].id : 'append'))
        const joined = roundTrip(content, capture.actions.checkpoint.state)
        assert.equal(joined.run.team.length, full ? 6 : 4)
        assert.deepEqual(joined.run.team.slice(0, -1), full ? caught.run.team.slice(0, -1) : caught.run.team)
        assert.equal(joined.run.team.at(-1)?.id, enemy.id)
        assert.equal(joined.run.team.at(-1)?.experience, undefined)
        console.log(
          'Verified native capture',
          full ? 'replace' : 'append',
          caught.run.team.map(m => m.experience! - experienceAt(8)),
        )
      } finally {
        observer.dispose()
        await system.cleanup()
      }
    } finally {
      host.endSession()
    }
  }
}

// Check route generation separately from playable full runs. A valid deck must
// be able to materialize every offered encounter, including declined challenges.
function checkSchedules(
  content: ExpeditionContent,
  backgrounds: ReadonlySet<string>,
  relations: import('@arcadia-eternity/const').EffectMarkRelations,
) {
  const world = content.world!
  // Check every full-map route, including return journeys, independently of sampled runs.
  for (const origin of world.spec.origins) {
    const reachable = new Set<string>()
    function visit(path: string[]) {
      const here = path.at(-1)!
      reachable.add(here)
      if (path.length === 6) return
      const choices = exits(world, 'atlas', path, true)
      const local = world.region(here).exits ?? world.south.filter(id => id !== here)
      const bridges = world.spec.regions.filter(r => r.crossings?.includes(here)).map(r => r.id)
      const across = world.region(here).crossings ?? bridges
      assert(across.length > 0)
      assert.deepEqual(new Set(choices), new Set(path.length < 2 ? local : [...local, ...across]))
      const ordinary = exits(world, 'atlas', path)
      assert.equal(ordinary.length, 2)
      assert.equal(ordinary.filter(id => across.includes(id)).length, path.length < 2 ? 0 : 1)
      for (const next of choices) visit([...path, next])
    }
    visit([origin])
    assert.deepEqual(reachable, new Set(world.spec.regions.map(r => r.id)))
  }
  const campaign = standardCampaign(content, 'full-party')
  const starters = initialFamilies.map(key => starterOptions(content, campaign.profile, key).choice)
  const full = compareFullParties(content, fullParty(content, launch(content, campaign, 'schedule-0', starters)))
  const visited = new Set<string>()
  const rare = new Set<string>()
  const encounters = new Set<string>()
  const wild = new Set<string>()
  const seenLeaders = new Set<string>()
  const southernLeaders = new Map([
    ['bug', ['pet_temiti', 'skill_yuhua', 'skill_eqiming']],
    ['psychic', ['pet_fanerni', 'skill_wujinzhiyuan', 'skill_shinengyazhi']],
    ['shadow', ['pet_salaier', 'skill_shijianwane', 'skill_xiaomodunxie']],
  ])
  const opponents = new Map<string, ReturnType<typeof encounterFor>>()
  const stories = world.spec.stories.map(s => s.id)
  for (let i = 0; i < 128; i++) {
    const battles: ReturnType<typeof encounterFor>[] = []
    const seed = 'schedule-' + i
    const story = drawStory(seed, stories)
    const path: string[] = []
    for (let wins = 0; wins < 60; wins++) {
      if (path.length <= chapterFor(wins) && path.length < 6) {
        const choices = exits(world, seed, path)
        const key = choices[i % choices.length]
        visited.add(key)
        path.push(key)
      }
      const position = {
        seed,
        wins,
        story,
        contracts: 1 as const,
        themedTrainers: 2 as const,
        openingPool: 1 as const,
      }
      for (const stop of schedule(world, position, path)) {
        const e = encounterFor(content, position, stop)
        const expected = stop.kind === 'leader' && southernLeaders.get(stop.region)
        if (expected) {
          const [species, ...moves] = expected
          assert.deepEqual(
            e.enemies.map(m => m.species),
            [species],
          )
          assert(e.capture && moves.every(id => e.enemies[0].skills.includes(id)), species)
          assert(treasureEligible(content, e, wins + 1), species)
          seenLeaders.add(stop.region)
        }
        if (battles.length === wins) battles.push(e)
        for (const enemy of e.enemies) {
          opponents.set(content.index.getSpecies(enemy.species).element, e)
          opponents.set(enemy.species, e)
          opponents.set(enemy.gender, e)
        }
        const scene = expeditionBackground({ story, phase: { kind: 'battle', encounter: e } })
        assert(scene && backgrounds.has(scene), 'Unknown background for ' + stop.region)
        if (e.capture || e.invitation) {
          encounters.add(content.forSpecies(e.enemies[0].species)!.id)
          if (e.kind === 'wild') wild.add(e.enemies[0].species)
        }
        if (wins === 56 || wins === 57) rare.add(e.enemies[0].species)
      }
    }
    full.simulate(battles)
  }
  full.summarize()
  verifyTrialRoutes(content, opponents, relations)
  assert.deepEqual(visited, new Set(world.spec.regions.map(r => r.id)))
  assert.deepEqual(seenLeaders, new Set(southernLeaders.keys()))
  assert(rare.has('pet_aodaili') && rare.has('pet_heben'))
  const guide = collectionGuide(content, standardCampaign(content, 'guide').profile)
  assert.equal(guide.length, content.families.length)
  for (const g of guide) {
    assert(g.sources.length, 'No collection source: ' + g.family)
    assert.equal(g.forms[0], content.family(g.family).starter)
    for (const form of g.forms) assert(world.name(form), 'Missing species name: ' + form)
  }
  for (const family of verifyInvitations(content)) encounters.add(family)
  const unavailable = content.families.filter(f => (!f.egg || f.egg.requiresCollection) && !encounters.has(f.id))
  const noOpener = content.families.filter(
    f => !content.index.getSpecies(f.starter).learnable_skills.some(s => !s.hidden && s.level <= world.spec.startLevel),
  )
  console.log(
    'Collection',
    content.families.length,
    'encounters',
    encounters.size,
    'wild forms',
    wild.size,
    'egg pools',
    content.families.filter(f => f.egg).length,
  )
  assert.deepEqual(
    unavailable.map(f => f.id),
    [],
    'No egg, invitation or capture route',
  )
  assert.deepEqual(
    noOpener.map(f => f.id),
    [],
    'Starter cannot leave without unlocking moves',
  )
  for (const f of content.families) {
    if (!f.finale) continue
    const required = new Set([...f.finale.required, ...f.finale.roster])
    for (const key of required) assert(encounters.has(key), 'Unseen finale prerequisite: ' + key)
    console.log(f.id, 'reachable prerequisite families', required.size)
  }
  for (const key of ['skill_lingdangshouhu', 'skill_yitedaluandou'])
    assert(
      content.families.some(f => f.trial.includes(key)),
      'Missing special trial: ' + key,
    )
  console.log('Validated 128 schedules in', visited.size, 'regions.')
}

async function main(root: string) {
  const lock = JSON.parse(await readFile(resolve(root, 'package-lock.json'), 'utf8'))
  const pins = [recipe.base, ...recipe.extensions]
  assert.deepEqual(Object.keys(lock.packages).sort(), ['', ...pins.map(p => 'node_modules/' + p.name)].sort())
  for (const pin of pins) {
    const installed = lock.packages['node_modules/' + pin.name]
    assert.equal(installed.version, pin.version, pin.name)
    if ('integrity' in pin) assert.equal(installed.integrity, pin.integrity, pin.name)
  }
  const env = await prepareNpmProject(
    resolve(root),
    emptyNpmContentHost,
    { policy: { profile: 'self-hosted' } },
    { effectPreparation: 'prebuilt-only' },
  )
  try {
    const names = buildDisplayLocales(env.presentation, {}, env.data).bundles['zh-CN'].species
    const pack = standardPack({
      communityGroups: await readCommunityGroups(root),
      eggPools: await readFile(new URL('../packages/expedition/egg-pools.yaml', import.meta.url), 'utf8'),
      departureCosts: await readFile(new URL('../packages/expedition/departure-costs.yaml', import.meta.url), 'utf8'),
      baseGroups: JSON.parse(
        await readFile(new URL('../packs/base/dist/content-groups.json', import.meta.url), 'utf8'),
      ),
      speciesName: key => (names[key] as { name: string }).name,
      natures: readNatureCatalog(env.data.natures).map(n => n.id),
    })
    const content = prepareExpedition(
      pack,
      env.sandbox.data,
      env.revision,
      env.content.effectIds,
      env.authoring?.effectMarkRelations,
    )
    if (values['event-samples'] !== undefined) return sampleEvents(content, Number(values['event-samples']))
    if (values['trial-input']) {
      const locale = buildDisplayLocales(env.presentation, {}, env.data).bundles['zh-CN']
      await writeFile(
        values['trial-input'],
        JSON.stringify({
          names,
          skills: locale.skill,
          marks: locale.mark,
          data: content.index.skills,
          species: content.index.species.filter(s => !s.battleOnly && content.forSpecies(s.id)),
          authored: content.index.skills.flatMap(s =>
            (content.trial(s.id)?.learners ?? []).map(form => [form, s.id, content.trial(s.id)!.hint]),
          ),
        }),
      )
      return
    }
    const world = content.world!
    assert.equal(world.form('pet_duomosang', 27), 'pet_duomo')
    assert.equal(world.form('pet_duomosang', 28), 'pet_duomosang')
    assert.equal(world.evolution('pet_duomo')?.level, 28)
    assert.equal(world.evolution('pet_nigu')?.level, 28)
    assert.equal(world.evolution('pet_nilu'), undefined)
    for (const family of content.families) {
      if (!family.id.startsWith('seven-purgatories-community:')) continue
      const forms = content.formsOf(family.id)
      assert.deepEqual(
        forms.map(id => world.evolution(id)?.level),
        [26, 46, undefined],
      )
    }
    for (const key of ['aodaili', 'heben']) {
      assert.equal(content.forSpecies('pet_' + key)?.id, key)
      assert.equal(content.family(key).starter, 'pet_' + key)
      assert.equal(content.world!.evolution('pet_' + key), undefined)
      assert(content.world!.story('satan').rare.some(s => s.species === 'pet_' + key))
    }
    const backgrounds = new Set<string>()
    for (const pack of env.presentation) {
      if (pack.namespace) continue
      for (const row of pack.manifest.resources ?? []) if (row.tags?.includes('background')) backgrounds.add(row.id)
    }
    const starInvites = verifyStars(content, roundTrip)
    checkSchedules(content, backgrounds, env.authoring?.effectMarkRelations ?? {})
    const fixtures = checkRoutesWithoutEvents(content)
    if (values['schedules-only']) return
    const release = await expeditionRelease()
    assert.equal(environmentDigest(env.sandbox), release.digest, 'Installed expedition differs from the trusted build')
    const build = await mkdtemp(resolve('node_modules/.expedition-'))
    const factories = new Map<string, BundledEffects['factories'] extends ReadonlyMap<string, infer F> ? F : never>()
    try {
      for (const [i, { id, source }] of release.modules.entries()) {
        const file = resolve(build, i + '.mjs')
        await writeFile(file, source)
        factories.set(id, await import(pathToFileURL(file).href))
      }
    } finally {
      await rm(build, { recursive: true, force: true })
    }
    const bundle: BundledEffects = { environmentSha256: release.digest, factories }
    const host = await prepareSandboxContent(env.sandbox, {
      extension: expeditionExtension,
      bundle: standardBattleBundle(bundle),
    })
    console.log(
      'Trusted expedition',
      bundle.environmentSha256,
      bundle.factories.size,
      'native modules',
      release.swfs.length,
      'movies',
    )
    try {
      await verifyStarBattles(
        content,
        starInvites,
        c => roundTrip(content, c),
        c => fight(host, content, c),
        c => shop(content, c),
      )
      for (const scenario of ['recruit', 'starter', 'wipe'] as const) {
        const ownYida = scenario !== 'recruit'
        const state = roundTrip(content, tunnelChallenge(content, ownYida))
        if (ownYida) state.run.team[0].hp = 1 / memberMaxHp(content.index, state.run.team[0])
        const road = roadWindow(content, state)
        road.actions.execute(road.choose('fight'))
        const entered = roundTrip(content, road.actions.checkpoint.state)
        const settled = roundTrip(
          content,
          await fight(host, content, entered, {
            partnerCase: scenario === 'recruit' ? undefined : scenario,
          }),
        )
        assert.equal(settled.run.wins, state.run.wins)
        assert.equal(settled.run.phase.kind, 'road')
        assert.deepEqual(settled.profile, state.profile)
        const next = roadWindow(content, settled)
        console.log('Time traveler', scenario, state.run.seed, state.run.team[0].name, settled.run.visit)
        if (scenario === 'starter') {
          assert.equal(settled.run.visit?.result, 'won')
          assert.match(next.event!.text, /两只伊达/)
          const invite = roadWindow(content, settled)
          invite.actions.execute(invite.choose('join'))
          const joined = roundTrip(content, invite.actions.checkpoint.state)
          assert.equal(joined.run.team.at(-1)?.species, 'pet_yida')
          assert.deepEqual(joined.run.team.slice(0, 2), state.run.team)
          next.actions.execute(next.choose('leave'))
          const left = roundTrip(content, next.actions.checkpoint.state)
          assert.deepEqual(left.run.team, state.run.team)
          assert.deepEqual(left.profile, state.profile)
        } else if (scenario === 'wipe') {
          assert.equal(settled.run.visit?.choice, 'lost')
          assert(!next.event)
          assert.deepEqual(settled.run.team[1], state.run.team[1])
          assert.deepEqual(next.offers[0].stop, schedule(content.world!, state.run, state.run.path!)[0])
        } else {
          assert.equal(settled.run.visit?.result, 'won')
          next.actions.execute(next.choose('join'))
          const joined = roundTrip(content, next.actions.checkpoint.state)
          assert.equal(joined.profile.collection.yida.captured, 1)
          assert.equal(joined.run.team.length, 2)
          assert.equal(joined.run.team[1].species, 'pet_yiluda')
          assert(!roadWindow(content, joined).event)
        }
      }
      // Exercise a full party at route level, a one-against-two comeback and a party wipe.
      for (const level of [48, 70, 66, 28]) {
        const base = knightChallenge(content, level)
        const state = level === 48 ? fullKnightParty(content, base) : base
        // Without an owned Yiluda, the autonomous guest still joins a normal lead.
        if (level === 70) state.run.team[1] = fullKnightParty(content, base).run.team[2]
        const road = roadWindow(content, state, level === 70 ? 'phantom-knights' : undefined)
        road.actions.execute(road.choose('guard'))
        const entered = roundTrip(content, road.actions.checkpoint.state)
        const soloTurns: number[] = []
        const settled = roundTrip(
          content,
          await fight(host, content, entered, { onSoloTurn: turn => soloTurns.push(turn) }),
        )
        if (level === 70 || level === 28)
          assert(soloTurns.length, 'Expected a playable turn against two opponents after Yiluda fell')
        assert.equal(settled.run.wins, state.run.wins)
        assert.equal(settled.run.phase.kind, 'road')
        const next = roadWindow(content, settled)
        assert.deepEqual(settled.profile, state.profile)
        if (level === 48 || level === 70) {
          assert.equal(settled.run.visit?.result, 'won')
          next.actions.execute(next.choose(level === 48 ? 'phantom-knights-community:pet_leidian' : 'pet_youming'))
          let joined = roundTrip(content, next.actions.checkpoint.state)
          if (level === 48) {
            const swap = captureWindow(content, joined)
            swap.actions.execute(swap.recruit(joined.run.team.at(-1)!.id))
            joined = roundTrip(content, swap.actions.checkpoint.state)
          }
          assert.equal(joined.run.team.at(-1)?.name, level === 48 ? '幻蹄雷电' : '幻翼幽冥')
        } else {
          assert.equal(settled.run.visit?.choice, 'lost')
          assert(!next.event)
          assert.deepEqual(next.offers[0].stop, schedule(content.world!, state.run, state.run.path!)[0])
        }
        console.log('Knight challenge', level, settled.run.visit, { soloTurns })
      }
      await verifyCommunityLearning(host, content, fixtures[0])
      await verifyBattleGrowth(host, content, fixtures)
      if (values['experience-only']) return
      const verifyJourney = (coverage?: 'later') =>
        verifyGuardianJourney(
          content,
          {
            fight: c => fight(host, content, c),
            save: c => roundTrip(content, c),
            shop: c => shop(content, c),
            outfit: c => outfit(content, c),
          },
          coverage,
          values['guardian-region'],
        )
      if (values['guardian-later-only']) {
        await verifyJourney('later')
        return
      }
      if (values['guardian-journey-only']) {
        await verifyJourney()
        return
      }
      await verifyInvasion(content, host)
      await verifyBarrier(host, content)
      await verifyPhantom(host, content)
      if (values['phantom-only']) return
      await verifyGuardians(host, content)
      await verifyCounterplay(host, content, fixtures)
      await verifyJourney()
      await verifyGrowth(host, content)
      if (values['targeted-only']) return
      const failures: unknown[] = []
      for (const [seed, story, boss] of [
        ['voyage-0', 'joseph', 1000],
        ['voyage-2', 'satan', 496],
        ['voyage-1', 'stargazer', 503],
      ] as const) {
        try {
          await verify(host, content, seed, story, boss)
        } catch (error) {
          failures.push(error)
          console.error(error)
        }
      }
      if (failures.length) throw new AggregateError(failures, 'Expedition verification failed')
    } finally {
      host.dispose()
    }
  } finally {
    await env.dispose()
  }
}

if (positionals[0]) await main(positionals[0])
else await withExpeditionProject(main)
