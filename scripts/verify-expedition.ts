import assert from 'node:assert/strict'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import pins from '../packages/expedition/standard-packages.json' with { type: 'json' }
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parse } from 'yaml'
import {
  prepareNpmProject,
  emptyNpmContentHost,
  withShippedEnvironmentProject,
  resolveNpmInvocation,
  npmProcessEnvironment,
} from '@arcadia-eternity/pack-loader/node'
import { buildDisplayLocales } from '@arcadia-eternity/pack-loader/native'
import {
  BattleStatus,
  readNatureCatalog,
  individualValueSpread,
  elementMultiplier,
  ELEMENT_CHART,
} from '@arcadia-eternity/const'
import { chooseAction, battlePolicies, setGlobalLogger } from '@arcadia-eternity/battle/engine'
import { prepareSandboxContent, type SandboxContent } from '@arcadia-eternity/battle/sandbox/effects'
import { createHostBattle, LocalBattleSystem } from '@arcadia-eternity/battle/host'
import {
  captureWindow,
  checkpointFor,
  collect,
  drawStory,
  expeditionExtension,
  journey,
  journeyBattleInput,
  launch,
  learnable,
  marketWindow,
  newProfile,
  observeBattle,
  ordinaryMoves,
  prepareExpedition,
  restore,
  roadWindow,
  standardPack,
  type ExpeditionContent,
  type Journey,
  type Member,
} from '../packages/expedition/src'

import { exits, schedule, chapterFor } from '../packages/expedition/src/world/schedule'
import { encounterFor } from '../packages/expedition/src/world/roster'

setGlobalLogger({ debug() {}, info() {}, warn: console.warn, error: console.error })
const owner = { platform: 'lamp', account: 'verification' } as const
function roundTrip(content: ExpeditionContent, c: Journey) {
  const save = checkpointFor(content, owner, c.run.wins, c)
  return journey(restore(content, owner, JSON.parse(JSON.stringify(save))).campaign)
}

// This exercises legal player inputs against the native opponent. It measures reachability only.
async function fight(host: SandboxContent, content: ExpeditionContent, c: Journey) {
  host.beginSession()
  try {
    const battle = createHostBattle(host.content, journeyBattleInput(content, c))
    const system = new LocalBattleSystem(battle, host.content)
    const result = observeBattle(content, c.run, system)
    try {
      await system.ready()
      let inputs = 0
      for (;;) {
        await system.waitForPendingDecision()
        if (battle.status === BattleStatus.Ended) break
        assert(++inputs < 250, 'Input loop stalled')
        await system.submitAction(chooseAction(battle.playerA, battlePolicies.offensive))
      }
      return (await result.settle(c)).campaign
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
  for (const member of [...c.run.team].sort((a, b) => b.level - a.level)) {
    for (const key of member.hp === 0
      ? ['revive']
      : member.hp < 0.3
        ? ['potion.large', 'potion']
        : member.hp < 0.75
          ? ['potion']
          : []) {
      const buy = market.buy(key, member.id, 'supply')
      if (actions.canExecute(buy)) actions.execute(buy)
    }
  }
  const phase = state().run.phase
  assert(phase.kind === 'reward' && phase.offers)
  const board = phase.offers
  const options = board.free
    .flatMap(key => {
      const d = content.rewards.item(key)
      return d.targets(state().run).map(target => ({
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
  actions.execute(options.find(x => actions.canExecute(x.action))?.action ?? market.pass())
  return state()
}

function outfit(content: ExpeditionContent, c: Journey) {
  const road = roadWindow(content, c)
  const { actions } = road
  const offer = road.offers.find(o => o.stop.invitation) ?? road.offers[0]
  const opponent = content.index.getSpecies(offer.stop.roster[0])
  const strength = (move: string) => {
    const s = content.index.getSkill(move)
    return (
      (((s.power * s.accuracy) / 100) * elementMultiplier(ELEMENT_CHART, s.element, opponent.element)) /
      (1 + s.rage / 50)
    )
  }
  const best = (m: Member) => Math.max(...m.skills.map(strength))
  for (const m of c.run.team) {
    for (const move of learnable(content, c, m)) {
      const current = actions.checkpoint.state.run.team.find(p => p.id === m.id)!
      const weakest = [...current.skills].sort((a, b) => strength(a) - strength(b))[0]
      if (
        strength(move) > strength(weakest) &&
        [...current.skills.filter(s => s !== weakest), move].some(
          id => content.index.getSkill(id).rage <= 10 && strength(id) > 0,
        )
      )
        actions.execute(road.replace(m.id, weakest, move))
    }
  }
  const lead = actions.checkpoint.state.run.team
    .filter(m => m.hp > 0)
    .sort((a, b) => best(b) * b.hp - best(a) * a.hp)[0]
  if (lead.id !== c.run.lead) actions.execute(road.lead(lead.id))
  actions.execute(road.proceed(offer.key))
  return actions.checkpoint.state
}

async function verify(host: SandboxContent, content: ExpeditionContent, seed: string, story: string, boss: number) {
  const world = content.world!
  let profile = newProfile(seed)
  const starters = ['dilan', 'xiuxiu', 'laao'].map(family => {
    const species = content.family(family).starter
    const choice = {
      family,
      name: world.name(species),
      nature: 'Hardy',
      skills: ordinaryMoves(content.index, species, world.spec.startLevel),
    }
    profile = collect(content, profile, { ...choice, ivs: individualValueSpread(24) }, 'starter')
    return choice
  })
  let c = launch(content, { attempts: 0, profile, run: null }, seed, starters)
  assert.equal(c.run.story, story)
  const trace: string[] = []
  for (let n = 1; n <= 60; n++) {
    const next = outfit(content, roundTrip(content, c))
    assert.deepEqual(next, outfit(content, c))
    c = roundTrip(content, next)
    const phase = c.run.phase
    assert(phase.kind === 'battle')
    const e = phase.encounter
    trace.push(e.kind)
    if (n === 60) assert.equal(content.index.getSpecies(e.enemies[0].species).num, boss)
    console.log(
      seed,
      n,
      e.region,
      e.location,
      e.enemies.map(m => m.name).join('/'),
      c.run.team.map(m => m.level + '@' + Math.round(m.hp * 100)).join(' '),
    )
    c = roundTrip(content, await fight(host, content, c))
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
          ball && choice !== 'keep' && target.level >= weak.level - 5 ? capture.throwBall(ball) : capture.pass(),
        )
      }
      c = capture.actions.checkpoint.state
    }
    if (n < 60) c = shop(content, roundTrip(content, c))
  }
  const end = roundTrip(content, c)
  assert.equal(end.run.phase.kind, 'cleared')
  assert.equal(end.profile.clears, 1)
  assert.equal(end.profile.wins, 60)
  assert.equal(end.run.path?.length, 6)
  assert.equal(trace.filter(k => k === 'trainer').length, 9)
  assert.deepEqual(trace.slice(-4), ['wild', 'wild', 'champion', 'final'])
  console.log('Cleared', story, end.run.path)
}

// Check route generation separately from playable full runs. A valid deck must
// be able to materialize every offered encounter, including declined challenges.
function checkSchedules(content: ExpeditionContent) {
  const world = content.world!
  const visited = new Set<string>()
  const rare = new Set<string>()
  const stories = world.spec.stories.map(s => s.id)
  for (let i = 0; i < 128; i++) {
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
      const position = { seed, wins, story }
      for (const stop of schedule(world, position, path)) {
        const e = encounterFor(content, position, stop)
        if (wins === 56 || wins === 57) rare.add(e.enemies[0].species)
      }
    }
  }
  assert.deepEqual(visited, new Set(world.spec.regions.map(r => r.id)))
  assert(rare.has('pet_aodaili') && rare.has('pet_heben'))
  console.log('Validated 128 schedules in', visited.size, 'regions.')
}

async function main(root: string) {
  const lock = JSON.parse(await readFile(resolve(root, 'package-lock.json'), 'utf8'))
  assert.deepEqual(Object.keys(lock.packages).sort(), ['', ...pins.map(p => 'node_modules/' + p.name)].sort())
  for (const pin of pins) {
    const installed = lock.packages['node_modules/' + pin.name]
    assert.equal(installed.version, pin.version, pin.name)
    if (pin.integrity) assert.equal(installed.integrity, pin.integrity, pin.name)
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
      baseGroups: parse(await readFile(new URL('../packs/base/content-groups.yaml', import.meta.url), 'utf8')),
      speciesName: key => (names[key] as { name: string }).name,
      natures: readNatureCatalog(env.data.natures).map(n => n.id),
    })
    const content = prepareExpedition(pack, env.sandbox.data, env.revision, env.content.effectIds)
    for (const key of ['aodaili', 'heben']) {
      assert.equal(content.forSpecies('pet_' + key)?.id, key)
      assert.equal(content.family(key).starter, 'pet_' + key)
      assert.equal(content.world!.evolution('pet_' + key), undefined)
      assert(content.world!.story('satan').rare.some(s => s.species === 'pet_' + key))
    }
    checkSchedules(content)
    const host = await prepareSandboxContent(env.sandbox, { extension: expeditionExtension })
    try {
      await verify(host, content, 'voyage-0', 'joseph', 1000)
      await verify(host, content, 'voyage-1', 'satan', 496)
    } finally {
      host.dispose()
    }
  } finally {
    await env.dispose()
  }
}

if (process.argv[2]) await main(process.argv[2])
else
  await withShippedEnvironmentProject(resolve('packs/base'), async root => {
    const additions = pins.filter(p => p.integrity).map(p => p.name + '@' + p.version)
    const npm = await resolveNpmInvocation([
      'install',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      '--save-exact',
      '--prefer-offline',
      ...additions,
    ])
    await promisify(execFile)(npm.file, npm.args, { cwd: root, env: npmProcessEnvironment(process.env) })
    await main(root)
  })
