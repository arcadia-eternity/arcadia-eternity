import { individualValueSpread } from '@arcadia-eternity/const'
import { loadout } from '../packages/expedition/src/world/roster'
import assert from 'node:assert/strict'
import {
  addCapsules,
  createHatchery,
  checkpointFor,
  readCheckpoint,
  continueOrdinaryEncounter,
  captureWindow,
  createMember,
  collect,
  initialFamilies,
  launch,
  roadWindow,
  selectableStories,
  standardCampaign,
  starterOptions,
  type ExpeditionContent,
  type Journey,
} from '../packages/expedition/src'
import { exits, chapterFor, schedule } from '../packages/expedition/src/world/schedule'
import { encounterFor } from '../packages/expedition/src/world/roster'
import { selectStarPair } from '../packages/expedition/src/standard/starInvitation'
import { encounterRules } from '../packages/expedition/src/standard/encounters'
import { soloStars, formation, stargazer, stargazerSkills } from '../packages/expedition/src/standard/starRoster'
import {
  invitePolicy,
  soloPolicy,
  formationPolicy,
  stargazerPolicy,
} from '../packages/expedition/src/standard/starPolicies'

export function verifyStars(content: ExpeditionContent, save: (content: ExpeditionContent, c: Journey) => Journey) {
  const world = content.world!
  const initial = standardCampaign(content, 'star-unlocks')
  const starters = initialFamilies.map(key => starterOptions(content, initial.profile, key).choice)
  const first = launch(content, initial, 'voyage-1', starters)
  assert.equal(first.run.story, 'stargazer')
  assert.deepEqual(selectableStories(content, initial.profile), [])
  assert.throws(() => launch(content, initial, 'voyage-0', starters, 'stargazer'), /not unlocked/)
  // Two-story saves replay their original roll even when the same seed now draws a third story.
  const legacy = save(content, { ...first, run: { ...first.run, storyChoice: undefined, story: 'satan' } })
  assert.equal(legacy.run.story, 'satan')
  const { rare, guards } = world.story('stargazer')
  assert.equal(rare.length, 6)
  assert.deepEqual(
    rare.map(site => site.species),
    guards,
  )
  assert.deepEqual([...soloStars.keys()], guards)
  assert(!content.families.some(f => f.id.endsWith('shengtu')))
  const owner = { platform: 'toy', account: 'retired-invite' } as const
  const hatchery = createHatchery(content)
  const archived = content.index.species.filter(s => s.id.endsWith('shengtu'))
  assert.equal(archived.length, 6)
  for (const species of archived) {
    const family = content.forSpecies(species.id)!
    assert(family.archived && !content.canCapture(family, first.profile, 'wild'))
    const entry = { ...first.profile.collection[initialFamilies[0]], candy: 10 }
    const profile = {
      ...first.profile,
      collection: { ...first.profile.collection, [family.id]: entry },
      serial: 1,
      eggs: [
        {
          serial: 0,
          target: family.id,
          tier: 'epic' as const,
          source: 'candy' as const,
          remaining: 2,
          focus: 'atk' as const,
        },
      ],
    }
    const restored = save(content, { ...first, profile }).profile
    assert.equal(restored.collection[family.id].candy, 10)
    assert.throws(() => starterOptions(content, restored, family.id), /Unavailable/)
    assert.throws(
      () => launch(content, { ...initial, profile: restored }, 'legacy', [{ ...starters[0], family: family.id }]),
      /Unavailable/,
    )
    assert(!hatchery.exchange.canExecute(restored, [family.id]))
    const incubating = hatchery.victory(restored).profile
    assert.deepEqual(incubating.eggs, [{ ...profile.eggs[0], remaining: 1 }])
    const result = hatchery.victory(incubating)
    assert.equal(result.profile.eggs.length, 0)
    assert.equal(result.hatched.length, 1)
    const replacement = content.family(result.hatched[0].family)
    assert(!replacement.archived && replacement.egg?.tier === 'epic')
    assert.deepEqual(result.profile.collection[family.id], restored.collection[family.id])
    assert.deepEqual(hatchery.victory(restored, 2).hatched, result.hatched)
  }
  const own = (profile: Journey['profile'], species: string) =>
    collect(
      content,
      profile,
      {
        family: content.forSpecies(species)!.id,
        ivs: first.run.team[0].ivs,
        nature: 'Hardy',
      },
      'capture',
    )
  const boss = content.forSpecies(stargazer)!
  const canSelect = (profile: Journey['profile']) => selectableStories(content, profile).some(s => s.id === 'stargazer')
  assert.throws(() => own(first.profile, stargazer), /locked/)
  for (const [index, missing] of rare.entries()) {
    const partial = rare.filter(s => s !== missing).reduce((p, s) => own(p, s.species), first.profile)
    assert(!canSelect(partial))
    assert(!content.canCapture(boss, partial, 'final'))
    const pair = selectStarPair(content, partial, first.run.seed)
    assert.equal(pair, index)
    const complete = own(partial, missing.species)
    const caught = own(complete, stargazer)
    assert(
      canSelect({
        ...first.profile,
        collection: { ...first.profile.collection, [boss.id]: caught.collection[boss.id] },
      }),
    )
    assert(canSelect(complete) && content.canCapture(boss, complete, 'final'))
    const c = save(content, launch(content, { ...initial, profile: complete }, 'voyage-0', starters, 'stargazer'))
    assert.equal(c.run.story, 'stargazer')
    assert.equal(launch(content, { ...initial, profile: complete }, 'voyage-0', starters).run.story, 'joseph')
    const path: string[] = []
    while (path.length < 6) path.push(exits(world, c.run.seed, path)[0])
    for (let wins = 56; wins <= 59; wins++) {
      // Switch to the completed collection mid-pair without rerolling either encounter.
      const cursor = { ...c, profile: wins === 56 ? partial : complete, run: { ...c.run, path, wins, starPair: pair } }
      const stop = schedule(world, cursor.run, path)[0]
      const encounter = encounterFor(content, cursor.run, stop)
      const rules = encounterRules(content, { ...cursor.run, phase: { kind: 'battle', encounter } })
      if (wins < 58) {
        const expected: string = rare[(pair + wins - 56) % rare.length].species
        if (wins === 57) {
          const target = { ...encounter.enemies[0], species: archived[index].id }
          const phase = { kind: 'capture' as const, target, attempt: 2, baseChance: 0.35 }
          const parked = { run: { ...cursor.run, wins: 58, phase } }
          const slot = checkpointFor(content, owner, 0, { ...cursor, run: null }, [parked])
          const restored = readCheckpoint(content, owner, { ...slot, revision: 'previous' })
          assert.deepEqual(restored.losses, [])
          assert.deepEqual(restored.save.parked![0].run.phase, { ...phase, target: encounter.enemies[0] })
          assert.deepEqual(readCheckpoint(content, owner, restored.save).save, restored.save)
        }
        assert.equal(rules.policy, soloPolicy)
        assert.equal(stop.level, 100)
        assert.equal(encounter.enemies.length, 1)
        assert.equal(encounter.enemies[0].species, expected)
        assert.deepEqual(encounter.enemies[0].skills, soloStars.get(expected))
        assert(
          encounter.capture &&
            !encounter.capture.hidden &&
            content.canCapture(content.forSpecies(expected)!, first.profile, 'wild'),
        )
      } else if (wins === 58) {
        assert.equal(rules.policy, formationPolicy)
        assert.deepEqual(
          encounter.enemies.map(m => m.species),
          guards,
        )
        assert.deepEqual(
          encounter.enemies.map(m => m.skills),
          formation,
        )
        assert(!encounter.capture)
      } else {
        assert.equal(rules.policy, stargazerPolicy)
        assert.deepEqual(rules.lead!.fighter!(100).skills, stargazerSkills)
        assert.equal(stargazerSkills.length, 14)
        assert.equal(encounter.enemies[0].skills.length, 5)
      }
    }
  }
  const shadowOnly = guards.reduce(own, first.profile)
  const invites: Journey[] = []
  for (const seed of ['voyage-0', 'voyage-1', 'voyage-2']) {
    const start = launch(content, initial, seed, starters)
    const path: string[] = []
    for (let wins = 31; wins < 56; wins++) {
      while (path.length <= chapterFor(wins)) path.push(exits(world, seed, path)[0])
      const c = { ...start, run: { ...start.run, path, wins } }
      const road = roadWindow(content, c)
      if (!road.offers.some(o => o.invitation)) continue
      assert.equal(road.event, undefined)
      assert.equal(road.offers.length, 2)
      assert.equal(continueOrdinaryEncounter(content, c), c)
      const [wild, challenge] = road.offers
      const original = schedule(world, c.run, path)[0]
      assert(original.ordinary && original.kind === 'wild')
      assert.deepEqual(wild.stop, original)
      assert(challenge.stop.invitation && challenge.invitation?.text)
      assert.deepEqual(challenge.path, wild.path)
      assert.equal(road.actions.canExecute(road.choose(challenge.stop.roster[0])), false)
      road.actions.execute(road.proceed(wild.key))
      const skipped = save(content, road.actions.checkpoint.state)
      assert.equal(skipped.run.wins, wins)
      assert(skipped.run.phase.kind === 'battle')
      assert.deepEqual(skipped.run.phase.encounter, encounterFor(content, c.run, original))
      assert(!skipped.run.contract && skipped.run.spentInvites?.includes('star-invitation'))
      // With one missing collection entry it must always be the only alternative.
      for (const missing of rare) {
        const profile = rare.filter(s => s !== missing).reduce((p, s) => own(p, s.species), first.profile)
        const alternative = roadWindow(content, { ...c, profile }).offers[1]
        assert.deepEqual(alternative.stop.roster, [missing.species])
        assert(alternative.invitation?.text.trim(), 'Missing invitation from ' + missing.species)
      }
      for (const state of [c, { ...c, profile: shadowOnly }]) {
        const r = roadWindow(content, save(content, state))
        const [, alternative] = r.offers
        assert(guards.includes(alternative.stop.roster[0]))
        if (state === c) assert.deepEqual(alternative, challenge)
        r.actions.execute(r.proceed(alternative.key))
        const entered = save(content, r.actions.checkpoint.state)
        const { phase } = entered.run
        assert(phase.kind === 'battle' && phase.encounter.invitation)
        assert(entered.run.spentInvites?.includes('star-invitation'))
        const [enemy] = phase.encounter.enemies
        assert.equal(enemy.species, alternative.stop.roster[0])
        assert.equal(enemy.level, world.spec.chapters[chapterFor(wins)].challenge)
        assert.deepEqual(enemy.skills, soloStars.get(enemy.species))
        const rules = encounterRules(content, entered.run)
        assert.equal(rules.policy, invitePolicy)
        assert(rules.continueOnDefeat && rules.lead?.divisions === 2)
        invites.push(entered)
      }
      break
    }
  }
  assert.equal(invites.length, 6)
  const old = invites[0]
  const slot = checkpointFor(content, owner, 0, old)
  const run = slot.campaign.run!
  assert(run.phase.kind === 'battle')
  const target = { ...run.phase.encounter.enemies[0], species: archived[0].id }
  run.phase.encounter.enemies = [target]
  const resume = () => readCheckpoint(content, owner, { ...slot, revision: 'previous' }).save.campaign.run!
  assert.equal(resume().phase.kind, 'road')
  const resumed = resume()
  assert.equal(resumed.contract, undefined)
  assert.equal(resumed.wins, old.run.wins)
  assert(!resumed.spentInvites?.includes('star-invitation'))
  assert(!resumed.seenEvents?.includes('star-invitation'))
  const replacement = roadWindow(content, { ...old, run: resumed }).offers.find(o => o.invitation)
  assert(replacement && guards.includes(replacement.stop.roster[0]))
  run.wins++
  run.phase = { kind: 'recruit', target, attempt: 0 }
  assert.equal(resume().phase.kind, 'reward')
  assert.equal(resume().wins, run.wins)
  console.log(
    'Verified 6 star pairs, 6 final prerequisites, script selection, legacy saves and cross-story invitations',
  )
  return invites
}

// Stage a trained party at the chapter boundary. From there use normal road,
// capture and market actions, including the actual native defeat settlement.
export async function verifyStarBattles(
  content: ExpeditionContent,
  invites: Journey[],
  save: (c: Journey) => Journey,
  fight: (c: Journey) => Promise<Journey>,
  shop: (c: Journey) => Journey,
) {
  const world = content.world!
  function trained(c: Journey) {
    let profile = c.profile
    const team = [322, 328, 331, 334, 337, 366].map(num => {
      const species = content.index.species.find(s => s.num === num && !s.battleOnly)!
      const ivs = individualValueSpread(31),
        nature = 'Hardy',
        level = 100
      profile = collect(content, profile, { family: content.forSpecies(species.id)!.id, nature, ivs }, 'capture')
      const m = createMember(content, c.run.seed + species.id, {
        name: world.name(species.id),
        species: species.id,
        level,
        nature,
        ivs,
        skills: loadout(content.index, species.id, level),
      })
      m.evs[species.baseStats.atk > species.baseStats.spa ? 'atk' : 'spa'] = 252
      m.evs.spe = 252
      m.evs.hp = 6
      m.partnerGems = { survival: 1, berserk: 1 }
      return m
    })
    return save({ ...c, profile, run: { ...c.run, team, lead: team[0].id } })
  }
  const weak = invites[0]
  const lost = save(await fight(weak))
  assert.equal(lost.run.phase.kind, 'road')
  assert.equal(lost.run.wins, weak.run.wins)
  assert.deepEqual(lost.run.team, weak.run.team)
  assert.deepEqual(lost.profile, weak.profile)
  assert(!roadWindow(content, lost).event)
  assert.equal(roadWindow(content, lost).offers.length, 1)
  assert.deepEqual(roadWindow(content, lost).offers[0].stop, schedule(world, weak.run, weak.run.path!)[0])
  const keep = (c: Journey) => {
    const r = captureWindow(content, c)
    r.actions.execute(r.recruit('keep'))
    return save(r.actions.checkpoint.state)
  }
  for (const state of [invites[0], invites[1]]) {
    const won = save(await fight(trained(state)))
    assert.equal(won.run.wins, state.run.wins + 1)
    assert(won.run.phase.kind === 'recruit' && won.run.phase.attempt === 0)
    assert(won.profile.collection[content.forSpecies(won.run.phase.target.species)!.id])
    assert.equal(keep(won).run.phase.kind, 'reward')
  }
  const journey = invites[2]
  const { rare } = world.story('stargazer')
  let profile = journey.profile
  for (const site of rare)
    if (site !== rare[0])
      profile = collect(
        content,
        profile,
        { family: content.forSpecies(site.species)!.id, nature: 'Hardy', ivs: individualValueSpread(31) },
        'capture',
      )
  const path = [...journey.run.path!]
  while (path.length < 6) path.push(exits(world, journey.run.seed, path)[0])
  const c = launch(
    content,
    { profile, run: null, attempts: 0 },
    journey.run.seed,
    initialFamilies.map(id => starterOptions(content, profile, id).choice),
  )
  let state = trained({ ...c, run: { ...c.run, path, wins: 55, coins: 3000 } })
  state = addCapsules(addCapsules(state, 'master'), 'master')
  for (let n = 56; n <= 60; n++) {
    const road = roadWindow(content, state)
    road.actions.execute(road.proceed(road.offers[0].key))
    const entered = save(road.actions.checkpoint.state)
    state = save(await fight(entered))
    console.log(
      'Star trial',
      n,
      state.run.phase.kind,
      state.run.team.map(m => Math.round(100 * m.hp)),
    )
    assert.equal(state.run.wins, n)
    assert.equal(state.run.starPair, 0)
    if (n === 56 || n === 57 || n === 58 || n === 60) {
      assert.equal(state.run.phase.kind, 'capture')
      const r = captureWindow(content, state)
      const capture = n === 57 || n === 60
      r.actions.execute(capture ? r.throwBall('master') : r.pass())
      state = save(r.actions.checkpoint.state)
      if (capture) state = keep(state)
    }
    if (n === 59) assert.equal(state.run.phase.kind, 'reward')
    assert.equal(content.canCapture(content.forSpecies(stargazer)!, state.profile, 'final'), n >= 57)
    if (n < 60) state = save(shop(state))
  }
  assert.equal(state.run.phase.kind, 'cleared')
  assert(state.profile.collection[content.forSpecies(stargazer)!.id])
  console.log('Verified invitation victory and defeat, final pair, formation and first capture of the stargazer')
}
