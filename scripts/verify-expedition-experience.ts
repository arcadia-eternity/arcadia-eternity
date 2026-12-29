import assert from 'node:assert/strict'
import {
  collect,
  createMember,
  type Encounter,
  type ExpeditionContent,
  type Journey,
  type Run,
} from '../packages/expedition/src'
import { grow, loadout } from '../packages/expedition/src/world/roster'

// The normal departure still uses the starter budget. Stage three additional
// members at the same level to compare all six seats over identical encounters.
export function fullParty(content: ExpeditionContent, c: Journey) {
  const world = content.world!
  const team = [...c.run.team]
  let profile = c.profile
  const { level, nature, ivs } = team[0]
  for (const species of ['pet_anke', 'pet_huoke', 'pet_xiaoshugen']) {
    profile = collect(content, profile, { family: content.forSpecies(species)!.id, nature, ivs }, 'capture')
    team.push(
      createMember(content, c.run.seed + species, {
        name: world.name(species),
        species,
        nature,
        ivs,
        level,
        skills: loadout(content.index, species, level),
      }),
    )
  }
  assert.equal(team.length, 6)
  return { ...c, profile, run: { ...c.run, team } }
}

export function compareFullParties(content: ExpeditionContent, party: Journey) {
  const initial = party.run
  const trainerGaps = new Map<number, number[]>()
  const samples = new Map<string, number[][]>()
  function sample(key: string, run: Run) {
    const rows = samples.get(key) ?? []
    rows.push(run.team.map(m => m.level))
    samples.set(key, rows)
  }
  return {
    simulate(encounters: Encounter[]) {
      assert.equal(encounters.length, 60)
      for (const plan of [
        'solo',
        'rotate',
        'all',
        'share1',
        'share2',
        'rotate1',
        'rotate2',
        'rotate2-fruit',
        'rotate-late',
      ]) {
        const layers = plan.endsWith('1') ? 1 : plan.includes('2') ? 2 : 0
        let run: Run = {
          ...initial,
          modifiers: { ...initial.modifiers, relics: layers ? { 'experience-share': layers } : {} },
        }
        for (const [i, e] of encounters.entries()) {
          // Measure before the fight. The opening trainer is intentionally below the party.
          if (plan === 'solo' && e.kind === 'trainer' && i >= 10) {
            const gaps = trainerGaps.get(i + 1) ?? []
            gaps.push(e.enemies[0].level - run.team[1].level)
            trainerGaps.set(i + 1, gaps)
          }
          if (plan === 'rotate-late' && (i === 10 || i === 30))
            run = content.rewards.grantRelic(run, 'experience-share')
          const finisher = plan.startsWith('rotate') || plan === 'all' ? i % 6 : 0
          const facts = run.team.flatMap((m, j) => {
            if (j !== finisher && plan !== 'all') return []
            const defeated = j === finisher ? e.enemies.map(p => p.id) : []
            return [
              { member: m.id, defeats: defeated.length, defeated, direct: [], indirect: 0, shieldDamage: 0, moves: [] },
            ]
          })
          run = grow(content, { ...run, wins: i + 1 }, facts, e)
          if (i === 47 && plan === 'rotate2-fruit') {
            const fruit = content.rewards.item('training.level')
            const target = run.team[0].id
            assert(fruit.targets(run).includes(target))
            const state = { ...party, run }
            run = fruit.apply(state, target, content.rewards.benefits(run), content).run
          }
          if (i === 50 || i === 58 || i === 59) sample(plan + ' after ' + (i + 1), run)
        }
      }
    },
    summarize() {
      assert(trainerGaps.size > 0)
      for (const [slot, gaps] of trainerGaps) {
        assert.equal(gaps.length, 128)
        gaps.sort((a, b) => a - b)
        const median = (gaps[63] + gaps[64]) / 2
        console.log('Before trainer', slot, 'bench gap min/median/max', gaps[0], median, gaps[127])
        assert(median >= 1 && median <= 2, 'Unexpected bench gap before trainer ' + slot)
      }
      for (const [key, rows] of samples) {
        assert.equal(rows.length, 128)
        const medians = initial.team.map((_, i) => {
          const levels = rows.map(row => row[i]).sort((a, b) => a - b)
          return (levels[63] + levels[64]) / 2
        })
        console.log('6 members / 128 routes', key, medians)
      }
    },
  }
}
