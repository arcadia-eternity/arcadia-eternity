import { individualValueSpread } from '@arcadia-eternity/const'
import assert from 'node:assert/strict'
import {
  captureWindow,
  initialFamilies,
  journeyBattleInput,
  launch,
  marketWindow,
  recallWindow,
  roadWindow,
  standardCampaign,
  starterOptions,
  type ExpeditionContent,
  type Journey,
} from '../packages/expedition/src'
import { openSlots } from '../packages/expedition/src/world/contracts'
import { exits, schedule } from '../packages/expedition/src/world/schedule'
import { eventCursor, grassReward } from '../packages/expedition/src/world/events'
import { createMember } from '../packages/expedition/src/run/party'
import { collect } from '../packages/expedition/src/profile/profile'
import { grow, loadout } from '../packages/expedition/src/world/roster'
import { breaks } from '../packages/expedition/src/world/registry'
import { tailwindMark } from '../packages/expedition/src/world/objectives'
import { guardianController, guardianLevel } from '../packages/expedition/src/standard/bosses'
import { guardian, guardianTraits } from '../packages/expedition/src/standard/guardians'

export async function verifyGuardianJourney(
  content: ExpeditionContent,
  {
    fight,
    save,
    shop,
    outfit,
  }: {
    fight: (c: Journey) => Promise<Journey>
    save: (c: Journey) => Journey
    shop: (c: Journey) => Journey
    outfit: (c: Journey) => Journey
  },
  coverage: 'all' | 'later' = 'all',
  selected?: readonly string[],
) {
  const world = content.world!
  const party = standardCampaign(content, 'guardian-road')
  const starters = initialFamilies.map(f => starterOptions(content, party.profile, f).choice)
  function choose(c: Journey, key: string) {
    const road = roadWindow(content, c)
    const action = road.choose(key)
    assert(road.actions.canExecute(action), `Unavailable event choice ${key}`)
    road.actions.execute(action)
    return save(road.actions.checkpoint.state)
  }
  function proceed(c: Journey) {
    const road = roadWindow(content, c)
    const ordinary = road.offers.find(o => !o.stop.invitation)
    assert(ordinary)
    road.actions.execute(road.proceed(ordinary.key))
    return save(road.actions.checkpoint.state)
  }
  async function win(c: Journey) {
    const next = save(await fight(c))
    assert.equal(next.run.wins, c.run.wins + 1, `Defeat on ${c.run.seed}, battle ${c.run.wins + 1}`)
    return next
  }
  function passCapture(c: Journey) {
    if (c.run.phase.kind !== 'capture') return c
    const capture = captureWindow(content, c)
    capture.actions.execute(capture.pass())
    return save(capture.actions.checkpoint.state)
  }
  // Only the entry checkpoint is staged after unlocking the trials.
  // The real event pool, action windows and native host own every step after it.
  function laterCheckpoint(region: string) {
    for (let i = 0; i < 8192; i++) {
      const seed = 'guardian-later-' + i
      const path: string[] = []
      for (let chapter = 0; chapter < 6; chapter++) {
        const choices = exits(world, seed, path).filter(id => chapter >= 2 || id !== region)
        if (!choices.length) break
        const exit = choices.includes(region) ? region : choices[i % choices.length]
        path.push(exit)
        if (exit !== region) continue
        const base = launch(content, party, seed, starters)
        const wins = eventCursor(world, { ...base.run, path }, chapter)
        if (wins === undefined) break
        const position = { ...base.run, wins, path }
        const wait = region === 'bug' ? 2 : 1
        const at = openSlots(world, position).find(n => n >= wins + wait)
        if (at === undefined || (region === 'bug' && at !== wins + 2)) break
        const cursor: Journey = { ...base, run: position }
        let grown = base.run
        for (let n = 1; n <= wins; n++) grown = grow(content, { ...grown, wins: n })
        // The offensive test policy lost the fly challenge with the natural
        // growth fixture. Give the late-route fixtures a level margin so this
        // verifies settlement independently of the strength of that policy.
        const margin = ['fly', 'wind', 'bug', 'psychic'].includes(region) ? 10 : 0
        const team = grown.team.map((m, index) => ({
          ...m,
          level: Math.min(100, m.level + margin),
          experience: margin ? undefined : m.experience,
          hp: index === 0 ? 0.7 : 1,
        }))
        const c: Journey = { ...cursor, run: { ...position, team, coins: 1000 } }
        if (region === 'grass') {
          c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
          if (!grassReward(content, c)) break
        } else if (roadWindow(content, c).event?.id !== 'trace-' + region) break
        if (region === 'psychic') {
          const member = c.run.team[0]
          const [forgotten, ...remaining] = member.skills
          assert(forgotten && remaining.length, 'The recall fixture needs at least two moves')
          member.skills = remaining
          member.forgotten = [...new Set([...(member.forgotten ?? []), forgotten])]
          return { c: save(c), at, chapter }
        }
        return { c: save(c), at, chapter }
      }
    }
    throw Error('No seeded checkpoint for ' + region)
  }

  const fullTeamRegions = ['grass', 'water', 'fire'] as const
  const regions = [
    ...(coverage === 'all' ? fullTeamRegions : []),
    'sand',
    'ground',
    'ice',
    'fly',
    'wind',
    'bug',
    'psychic',
  ]
  if (selected?.length)
    assert(
      selected.every(region => regions.includes(region)),
      'Unknown guardian region',
    )
  for (const region of regions.filter(region => !selected?.length || selected.includes(region))) {
    const id = 'trace-' + region
    const fullTeam = [...fullTeamRegions, 'wind', 'ground', 'psychic'].includes(region)
    const checkpoint = laterCheckpoint(region)
    let c = checkpoint.c
    const { at, chapter } = checkpoint
    assert(chapter >= 2 && at >= breaks[2])
    const wins = c.run.wins
    console.log('Guardian route', region, c.run.seed, 'clue after', wins, 'challenge at', at + 1)
    if (region === 'grass') {
      const market = marketWindow(content, c)
      assert(market.clue?.title.includes('半册日志'))
      assert(!shop(c).run.contract, 'Free reward should not track the clue')
      const before = market.actions.checkpoint.state.run.phase
      assert(before.kind === 'reward' && before.offers)
      const shelf = before.offers.shelf
      market.actions.execute(market.track())
      c = save(market.actions.checkpoint.state)
      assert(c.run.phase.kind === 'reward' && c.run.phase.offers)
      assert.deepEqual(c.run.phase.offers.free, [])
      assert.deepEqual(c.run.phase.offers.shelf, shelf)
      const resumed = marketWindow(content, c)
      assert(!resumed.actions.canExecute(resumed.track()))
      c = save(shop(c))
    } else {
      assert.equal(roadWindow(content, c).event?.id, id)
      const declined = choose(c, 'decline')
      assert(!declined.run.contract && !declined.run.nextRageCost)
      assert(declined.run.spentInvites?.includes(id))
      assert.equal(roadWindow(content, declined).event, undefined)
      assert.equal(proceed(declined).run.phase.kind, 'battle')
      if (region !== 'fire') {
        const option = roadWindow(content, c).event!.options.find(o =>
          region === 'psychic' ? o.rewardId === 'memory-mushroom' : o.key !== 'track' && o.key !== 'decline',
        )
        assert(option, 'Missing immediate alternative for ' + region)
        let immediate = choose(c, option.key)
        assert(immediate.run.spentInvites?.includes(id) && !immediate.run.contract)
        if (['water', 'ground', 'ice', 'bug'].includes(region)) {
          const before = c.run.team.find(m => m.id === option.key)!
          const after = immediate.run.team.find(m => m.id === option.key)!
          assert.equal(after.hp, Math.min(1, before.hp + 0.5))
        } else if (region === 'sand') {
          assert.equal(option.key, 'upgrade-0')
          assert(option.skill)
          assert(
            immediate.run.team.some(
              (m, i) =>
                Object.values(m.gems).flat().includes(option.skill!) &&
                JSON.stringify(m.gems) !== JSON.stringify(c.run.team[i].gems),
            ),
          )
        } else if (region === 'fly') {
          assert.equal(option.key, 'tailwind')
          const entered = save(outfit(immediate))
          assert(
            journeyBattleInput(content, entered).options?.opening?.pets?.[entered.run.lead]?.marks?.some(
              m => m.baseId === tailwindMark,
            ),
          )
          assert.equal((await win(entered)).run.tailwind, undefined)
        } else if (region === 'wind') {
          assert.equal(option.key, 'radar')
          assert.equal(immediate.run.scoutedUntil, breaks[chapter + 1])
          assert(roadWindow(content, immediate).offers.some(o => o.scouted?.length))
        } else if (region === 'psychic') {
          assert.equal(immediate.run.recall?.member, option.key)
          const recall = recallWindow(content, immediate)
          const choice = recall.choices.find(o => recall.member.forgotten?.includes(o.move))
          assert(choice)
          recall.actions.execute(recall.learn(choice.move, choice.equip ? null : choice.replace[0]))
          immediate = save(recall.actions.checkpoint.state)
          assert(!immediate.run.recall)
          assert(immediate.run.team.find(m => m.id === option.key)?.skills.includes(choice.move))
        }
      }
      const tracked = choose(c, 'track')
      assert.equal(tracked.run.wins - wins, (tracked.run.peacefulStops ?? 0) - (c.run.peacefulStops ?? 0))
      if (region === 'sand') {
        assert.equal(tracked.run.coins, c.run.coins)
        assert.deepEqual(tracked.run.team, c.run.team)
        assert(tracked.run.spentInvites?.includes(id))
      }
      c = tracked
    }
    const species = world.region(region).trial!.species
    assert.equal(c.run.contract?.id, id)
    assert.equal(c.run.contract.stages[0].at, at)
    assert.equal(roadWindow(content, c).contract?.remaining, at - c.run.wins)
    if (region === 'fire') assert.equal(c.run.nextRageCost, 15)
    if (region === 'bug') assert.equal(at - wins, 2)
    // Exercise both full-party replacement and recruitment into an open slot.
    {
      const reserves = ['pet_bingyite', 'pet_dianyite', ...(fullTeam ? ['pet_feiyite'] : [])]
      const { level, nature, ivs } = c.run.team[0]
      for (const species of reserves) {
        const member = createMember(content, c.run.seed + species, {
          species,
          level,
          nature,
          ivs,
          name: world.name(species),
          skills: loadout(content.index, species, level, true),
        })
        member.emblem = content.index.getSpecies(species).emblem[0]
        const profile = collect(content, c.profile, { family: content.forSpecies(species)!.id, nature, ivs }, 'capture')
        c = { ...c, profile, run: { ...c.run, team: [...c.run.team, member] } }
      }
      c = save(c)
      assert.equal(c.run.team.length, fullTeam ? 6 : 5)
    }
    if (roadWindow(content, c).event?.id === 'false-guardian') {
      c = choose(c, 'patrol')
      assert.equal(c.run.wins, wins + 1)
    }
    function checkRageCost(entered: Journey) {
      if (region === 'fire' && entered.run.nextRageCost) {
        const input = journeyBattleInput(content, entered)
        const withoutCost = journeyBattleInput(content, {
          ...entered,
          run: { ...entered.run, nextRageCost: undefined },
        })
        const opening = Object.values(input.options?.opening?.players ?? {})[0]
        const baseline = Object.values(withoutCost.options?.opening?.players ?? {})[0]
        assert.equal(opening.rage, (baseline?.rage ?? 20) - 15)
      }
    }
    while (c.run.wins < at) {
      const entered = outfit(c)
      checkRageCost(entered)
      c = passCapture(await win(save(entered)))
      assert.equal(c.run.nextRageCost, undefined)
      c = save(shop(c))
      assert.equal(roadWindow(content, c).contract?.remaining, at - c.run.wins)
    }
    const road = roadWindow(content, c)
    assert(road.contract?.arrived)
    assert.equal(road.event?.speaker, species)
    const cancelled = choose(c, 'decline')
    assert.deepEqual(cancelled.run.team, c.run.team)
    assert(!cancelled.run.contract && !roadWindow(content, cancelled).event)
    assert.deepEqual(
      roadWindow(content, cancelled).offers[0].stop,
      schedule(world, cancelled.run, cancelled.run.path!)[0],
    )
    const original = proceed(cancelled)
    assert(original.run.phase.kind === 'battle' && !original.run.phase.encounter.invitation)
    // Stage a trained challenger for the recruitment and save round trip.
    // Levels alone cannot outscale an opponent that follows the highest level.
    const team = c.run.team.map(m => {
      const base = content.index.getSpecies(m.species).baseStats
      const evs = individualValueSpread(0)
      evs[base.atk > base.spa ? 'atk' : 'spa'] = 252
      evs.spe = 252
      evs.hp = 6
      return {
        ...m,
        ivs: individualValueSpread(31),
        evs,
        ...(region === 'wind' && { hp: 1, skills: loadout(content.index, m.species, m.level, true) }),
      }
    })
    c = save({ ...c, run: { ...c.run, team } })
    const leads: Record<string, string> = { water: 'pet_xiuluosi', fire: 'pet_laaoye', fly: 'pet_dianyite' }
    const leader = team.find(m => m.species === (leads[region] ?? 'pet_dilante'))!
    if (leader.id !== c.run.lead) {
      const lineup = roadWindow(content, c)
      lineup.actions.execute(lineup.lead(leader.id))
      c = save(lineup.actions.checkpoint.state)
    }
    const trial = choose(c, 'accept')
    assert.deepEqual(trial.run.team, c.run.team)
    assert(trial.run.phase.kind === 'battle')
    assert.deepEqual(
      trial.run.phase.encounter.enemies.map(m => m.species),
      [species],
    )
    assert(
      Object.values(journeyBattleInput(content, trial).controllers ?? {}).includes(
        guardianController(species, guardianLevel(trial.run)),
      ),
    )
    checkRageCost(trial)
    c = await win(trial)
    assert.equal(c.run.nextRageCost, undefined)
    assert.deepEqual(
      c.run.team.map(m => [m.id, m.hp]),
      trial.run.team.map(m => [m.id, 1]),
    )
    assert(c.run.phase.kind === 'recruit')
    assert.equal(c.run.phase.target.species, species)
    const recruitment = captureWindow(content, c)
    recruitment.actions.execute(recruitment.recruit(fullTeam ? c.run.team.at(-1)!.id : 'append'))
    c = save(recruitment.actions.checkpoint.state)
    const member = c.run.team.find(m => m.species === species)
    assert(member)
    assert(c.profile.collection[content.forSpecies(species)!.id])
    const resumed = save(shop(c))
    assert(!roadWindow(content, resumed).contract)
    const next = proceed(resumed)
    const input = journeyBattleInput(content, next)
    assert(
      !input.options?.opening?.pets?.[member.id]?.marks?.some(
        m => m.baseId === guardian || guardianTraits.some(id => id === m.baseId),
      ),
    )
    console.log('Guardian recruited and route resumed', region, c.run.wins, species)
  }
}
