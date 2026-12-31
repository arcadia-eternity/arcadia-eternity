import { individualValueSpread } from '@arcadia-eternity/const'
import assert from 'node:assert/strict'
import {
  captureWindow,
  initialFamilies,
  journeyBattleInput,
  launch,
  recallWindow,
  roadWindow,
  standardCampaign,
  starterOptions,
  type ExpeditionContent,
  type Journey,
} from '../packages/expedition/src'
import { exits, schedule } from '../packages/expedition/src/world/schedule'
import { regionalTrial } from '../packages/expedition/src/world/regionalTrial'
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
  function training(species: string) {
    const base = content.index.getSpecies(species).baseStats
    const evs = individualValueSpread(0)
    evs[base.atk > base.spa ? 'atk' : 'spa'] = 252
    evs.spe = 252
    evs.hp = 6
    return { ivs: individualValueSpread(31), evs }
  }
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
        const trialPlan = regionalTrial(content, base.run, path)?.plan
        if (!trialPlan) break
        const { at: wins, battle: at } = trialPlan
        const position = {
          ...base.run,
          wins,
          path,
          trialPlan,
          eventPace: { gap: 0, history: Array.from({ length: Math.round(wins / 6) }, () => 'story' as const) },
        }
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
        if (roadWindow(content, c).event?.id !== 'trace-' + region) break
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
    'shadow',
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
    {
      assert.equal(roadWindow(content, c).event?.id, id)
      const declined = choose(c, 'decline')
      assert(!declined.run.trialBooking && !declined.run.modifiers.fatigue)
      assert(declined.run.spentInvites?.includes(id))
      assert.notEqual(roadWindow(content, declined).event?.id, id)
      assert.deepEqual(declined.run.eventPace, c.run.eventPace)
      assert.deepEqual(
        roadWindow(content, declined).event,
        roadWindow(content, { ...c, run: { ...c.run, trialPlan: undefined } }).event,
      )
      assert.equal(proceed(declined).run.phase.kind, 'battle')
      if (region !== 'fire' && region !== 'grass') {
        const option = roadWindow(content, c).event!.options.find(o =>
          region === 'psychic' ? o.rewardId === 'memory-mushroom' : o.key !== 'track' && o.key !== 'decline',
        )
        assert(option, 'Missing immediate alternative for ' + region)
        let immediate = choose(c, option.key)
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
          assert.equal((await win(entered)).run.modifiers.tailwind, undefined)
        } else if (region === 'wind') {
          assert.equal(option.key, 'radar')
          assert.equal(immediate.run.modifiers.scout, breaks[chapter + 1])
          assert(roadWindow(content, immediate).offers.some(o => o.scouted?.length))
        } else if (region === 'shadow') {
          assert.equal(option.key, 'sever')
          assert.equal(immediate.run.modifiers.rally, true)
          assert(!regionalTrial(content, { ...c.run, spentInvites: ['invasion'] }, c.run.path!))
        } else if (region === 'psychic') {
          assert.equal(immediate.run.recall?.member, option.key)
          assert.deepEqual(immediate.run.recall?.pending, { event: id, choice: option.key })
          assert(!immediate.run.spentInvites?.includes(id) && !immediate.run.trialBooking)
          const recall = recallWindow(content, immediate)
          const choice = recall.choices.find(o => recall.member.forgotten?.includes(o.move))
          assert(choice)
          recall.actions.execute(recall.learn(choice.move, choice.equip ? null : choice.replace[0]))
          immediate = save(recall.actions.checkpoint.state)
          assert(!immediate.run.recall)
          assert(immediate.run.team.find(m => m.id === option.key)?.skills.includes(choice.move))
        }
        assert(immediate.run.spentInvites?.includes(id) && !immediate.run.trialBooking)
      }
      const tracked = choose(c, 'track')
      assert.equal(tracked.run.wins, wins)
      assert.deepEqual(tracked.run.eventPace, c.run.eventPace)
      if (region === 'sand') {
        assert.equal(tracked.run.coins, c.run.coins)
        assert.deepEqual(tracked.run.team, c.run.team)
        assert(tracked.run.spentInvites?.includes(id))
      }
      c = tracked
    }
    const species = world.region(region).trial!.species
    assert.equal(c.run.trialBooking?.id, id)
    assert.equal(c.run.trialBooking.stages[0].at, at)
    assert.equal(roadWindow(content, c).contract?.remaining, at - c.run.wins)
    if (region === 'fire') assert.equal(c.run.modifiers.fatigue, true)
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
          skills: loadout(content.index, species, level),
        })
        member.emblem = content.index.getSpecies(species).emblem[0]
        const profile = collect(content, c.profile, { family: content.forSpecies(species)!.id, nature, ivs }, 'capture')
        c = { ...c, profile, run: { ...c.run, team: [...c.run.team, member] } }
      }
      // The trainer before the psychic trial already faces a level-capped party.
      if (region === 'psychic') c.run.team = c.run.team.map(m => ({ ...m, ...training(m.species) }))
      c = save(c)
      assert.equal(c.run.team.length, fullTeam ? 6 : 5)
    }
    if (roadWindow(content, c).event?.id === 'false-guardian') {
      c = choose(c, 'patrol')
      assert.equal(roadWindow(content, c).event?.options[0].label, '继续')
      c = choose(c, 'patrol')
      assert.equal(c.run.wins, wins + 1)
    }
    function checkRageCost(entered: Journey) {
      if (region === 'fire' && entered.run.modifiers.fatigue) {
        const input = journeyBattleInput(content, entered)
        const withoutCost = journeyBattleInput(content, {
          ...entered,
          run: { ...entered.run, modifiers: { ...entered.run.modifiers, fatigue: undefined } },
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
      assert.equal(c.run.modifiers.fatigue, undefined)
      c = save(shop(c))
      assert.equal(roadWindow(content, c).contract?.remaining, at - c.run.wins)
    }
    const road = roadWindow(content, c)
    assert(road.contract?.arrived)
    assert.equal(road.event?.speaker, species)
    const cancelled = choose(c, 'decline')
    // Declining releases the wild slot, including any ordinary event rolled there.
    const unbooked = { ...c, run: { ...c.run, trialBooking: undefined } }
    assert.deepEqual(cancelled, save(unbooked))
    const restored = roadWindow(content, cancelled)
    assert.deepEqual(restored.event, roadWindow(content, unbooked).event)
    assert.notEqual(restored.event?.id, id)
    assert.deepEqual(restored.offers[0].stop, schedule(world, cancelled.run, cancelled.run.path!)[0])
    const original = restored.event ? save(outfit(cancelled)) : proceed(cancelled)
    assert(original.run.phase.kind === 'battle' && !original.run.phase.encounter.invitation)
    // Stage a trained challenger for the recruitment and save round trip.
    // Levels alone cannot outscale an opponent that follows the highest level.
    const team = c.run.team.map(m => ({
      ...m,
      ...training(m.species),
      hp: 1,
      // Survive the low-HP spear and retaliate during the depleted-hook window.
      ...(region === 'shadow' && m.species === 'pet_dilante' && { partnerGems: { survival: 1, berserk: 1 } }),
      skills: loadout(content.index, m.species, m.level),
    }))
    c = save({ ...c, run: { ...c.run, team } })
    const leads: Record<string, string> = {
      grass: 'pet_xiuluosi',
      ice: 'pet_xiuluosi',
      water: 'pet_xiuluosi',
      fire: 'pet_dilante',
      sand: 'pet_laaoye',
      bug: 'pet_xiuluosi',
      fly: 'pet_dianyite',
    }
    const leader = team.find(m => m.species === (leads[region] ?? 'pet_dilante'))!
    if (leader.id !== c.run.lead) {
      const lineup = roadWindow(content, c)
      lineup.actions.execute(lineup.lead(leader.id))
      c = save(lineup.actions.checkpoint.state)
    }
    // Train the party for sustained damage against healing and stacking debuffs.
    if (['grass', 'sand', 'bug'].includes(region))
      c = save({
        ...c,
        run: {
          ...c.run,
          modifiers: { ...c.run.modifiers, rally: true },
          team: c.run.team.map(m => ({ ...m, partnerGems: { survival: 1, berserk: 1 } })),
        },
      })
    if (region === 'grass') {
      // Keep the fire opener ahead of the guardian's healing after the first phase.
      const gem = content.rewards.item('aim.force')
      const target = leader.id + '/skill_nuhuomenggong'
      assert(gem.targets(c.run).includes(target))
      c = save(gem.apply(c, target, content.rewards.benefits(c.run)))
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
    assert.equal(c.run.modifiers.fatigue, undefined)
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
