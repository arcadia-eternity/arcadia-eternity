import assert from 'node:assert/strict'
import { Category, BattleMessageType, individualValueSpread } from '@arcadia-eternity/const'
import { LocalBattleSystem, createHostBattle } from '@arcadia-eternity/battle/host'
import type { SandboxContent } from '@arcadia-eternity/battle/sandbox/effects'
import {
  bossStatus,
  createMember,
  depart,
  enterBattle,
  journeyBattleInput,
  observeBattle,
  standardCampaign,
  starterOptions,
  type ExpeditionContent,
} from '../packages/expedition/src'
import { guardian, guardianTraits, guardianBoss, guardianWarning } from '../packages/expedition/src/standard/guardians'
import { breaks } from '../packages/expedition/src/world/registry'
import { exits, schedule } from '../packages/expedition/src/world/schedule'
import { encounterFor } from '../packages/expedition/src/world/roster'

const parasite = 'southern-soul-beasts-community:mark_shifuchong'
const north = 'northern-spirit-beasts-community:mark_'

// Exercise the invitation supported by pre-commission saves, using real routes,
// levels and opponents. The harness controls only the test team and battle opening.
function scenario(content: ExpeditionContent, region: string, evolved = false) {
  const world = content.world!
  const campaign = standardCampaign(content, 'guardian')
  const first = starterOptions(content, campaign.profile, 'xiuxiu').choice
  for (let n = 0; n < 512; n++) {
    const seed = 'guardian-' + n
    const c = depart(content, campaign, seed, [first], {
      level: world.spec.startLevel,
      budget: world.spec.budget,
      stories: world.spec.stories.map(s => s.id),
    })
    const path: string[] = []
    for (let i = 0; i < 6; i++) {
      const next = exits(world, seed, path)
      const choices = i < 2 ? next.filter(key => key !== region) : next
      if (!choices.length) break
      path.push(choices.includes(region) ? region : choices[n % choices.length])
      if (path[i] !== region) continue
      const run = c.run
      run.wins = breaks[i + 1] - 2
      run.path = path
      const species = world.region(region).trial!.species
      const stop = schedule(world, run, path).find(s => s.invitation && s.roster[0] === species)
      assert(stop, region)
      const enemy = encounterFor(content, run, stop)
      const foe = enemy.enemies[0]
      assert(guardianWarning(species))
      const partner = createMember(content, seed + 'switch', {
        species: 'pet_dilan',
        name: '迪兰',
        skills: ['skill_paida'],
        level: 100,
        nature: 'Hardy',
        ivs: individualValueSpread(31),
      })
      const lead = evolved
        ? createMember(content, seed + 'lead', {
            species: 'pet_xiuluosi',
            name: '休罗斯',
            skills: ['skill_qili', 'skill_lizhua'],
            level: 100,
            nature: 'Hardy',
            ivs: individualValueSpread(31),
          })
        : { ...run.team[0], level: 100, skills: ['skill_qili', 'skill_lizhua'] }
      run.team = [lead, partner]
      run.lead = lead.id
      const companion = createMember(content, seed + 'partner', {
        name: foe.name,
        species: foe.species,
        level: foe.level,
        skills: foe.skills,
        nature: foe.nature,
        ivs: foe.ivs,
      })
      run.team.push(companion)
      const battle = enterBattle(c, enemy)
      const original = structuredClone(battle)
      const input = journeyBattleInput(content, battle)
      assert.deepEqual(battle, original)
      assert.equal(input.actions, undefined)
      assert.equal(Object.values(input.controllers!)[0], guardian)
      assert(!input.options?.opening?.pets?.[companion.id]?.marks?.some(m => m.baseId === guardian))
      const marks = input.options?.opening?.pets?.[foe.id]?.marks ?? []
      assert.equal(marks.filter(m => guardianTraits.some(id => id === m.baseId)).length, 1)
      assert(!input.options?.opening?.pets?.[companion.id]?.marks?.some(m => guardianTraits.some(id => id === m.baseId)))
      assert.deepEqual(companion.skills, foe.skills)
      assert.equal(companion.ability, content.index.getSpecies(foe.species).ability[0])
      return { input, foe, run: battle.run, campaign: battle }
    }
  }
  throw Error('Missing invitation ' + region)
}

export async function verifyGuardians(host: SandboxContent, content: ExpeditionContent) {
  const cases = content.world!.spec.regions.filter(r => r.trial && guardianBoss(r.trial.species))
  assert(cases.length >= 10)
  for (const { id: region } of cases) {
    const { input, foe, run } = scenario(content, region)
    const opening = input.options!.opening!
    const opponent = Object.keys(input.controllers!)[0]
    const [player] = Object.keys(opening.players!)
    const openings: Array<[1 | 2, number, number?]> = [[1, 20], [2, 45], [1, 100]]
    if (foe.species.endsWith(':pet_huanlingshou')) openings.push([1, 100, 100])
    if (foe.species.endsWith(':pet_yuanhunshou')) openings.push([1, 45, 1], [1, 45, 4])
    for (const [phase, rage, stacks] of openings) {
      host.beginSession()
      const start = () => {
        const battle = createHostBattle(host.content, {
          ...input,
          options: {
            ...input.options,
            opening: {
              players: {
                ...opening.players,
                [player]: { ...opening.players![player], rage: 100 },
                [opponent]: { rage },
              },
              pets: {
                ...opening.pets,
                [run.lead]: { marks: phase === 2 && region === 'bug' ? [{ baseId: parasite, stack: 2 }] : [] },
                [foe.id]: {
                  hp: { ratio: phase === 1 ? 1 : 0.45 },
                  marks: [
                    ...opening.pets![foe.id].marks!,
                    ...(stacks ? [{
                      baseId: rage === 100 ? north + 'chucunnuqi' : 'southern-soul-beasts-community:mark_fuhelichang',
                      stack: stacks,
                    }] : []),
                    ...(phase === 2 && region === 'fly'
                      ? [{ baseId: north + 'shengkong', stack: 2 }, { baseId: north + 'tengfei' }]
                      : []),
                  ],
                },
              },
            },
          },
        })
        return new LocalBattleSystem(battle, host.content)
      }
      let system = start()
      const state = () => system.getState(undefined, true)
      const active = async (i: number) => {
        const side = (await state()).players[i]
        return side.team!.find(p => p.id === side.activePet)!
      }
      const view = async () => {
        await system.waitForPendingDecision()
        const current = await state()
        const status = bossStatus(run, await active(1), current.currentTurn, current.players[1].rage)
        assert(status, region + ' phase ' + phase)
        assert.equal(status.phase, phase, region)
        assert(status.trait)
        assert(!status.title.includes('决胜阶段'))
        const conditional = /坚守|疾袭/.test(status.title)
        assert.equal(status.trait.active, !conditional || phase === 2)
        if (conditional) assert.match(status.title, phase === 1 ? /50%/ : /已生效/)
        assert(status.intent?.includes('怒'), region + ' ' + status.intent)
        return status
      }
      const act = async (switchOut = false) => {
        const moves = (await active(0)).skills!
        const pending = await system.waitForPendingDecision()
        const a = pending.selections[0].find(a =>
          switchOut
            ? a.type === 'switch-pet'
            : a.type === 'use-skill' && moves.some(s => s.id === a.skill && s.baseId === 'skill_qili'),
        )
        assert(a, 'Missing action for ' + region)
        const announced = await view()
        const enemy = await active(1)
        const mark = enemy.marks.find(m => m.baseId === guardian)!
        const expected = guardianBoss(foe.species)!.plannedSkill(mark.stack)
        assert(expected && enemy.skills!.some(skill => skill.baseId === expected))
        const actions: string[] = []
        const costs: number[] = []
        const off = system.BattleEvent(e => {
          if (e.type === BattleMessageType.SkillUse && e.data.user === foe.id) {
            actions.push(e.data.baseSkill)
            costs.push(e.data.rage)
          }
        })
        try {
          await system.submitAction(a)
          await system.waitForPendingDecision()
          assert.equal(costs.length, 1)
          assert(announced.intent?.endsWith(' · ' + costs[0] + ' 怒'), region + ' forecast cost')
          assert.deepEqual(actions, [expected], region + ' phase ' + phase)
        } finally {
          off()
        }
      }
      try {
        await system.ready()
        const before = await view()
        const snapshot = await system.createRuntimeSnapshot()
        await system.cleanup()
        system = start()
        await system.restoreRuntimeSnapshot(snapshot)
        await system.ready()
        assert.deepEqual(await view(), before)
        const enemy = await active(1)
        const finishers = enemy.skills!.filter(s => s.category === Category.Climax)
        assert.equal(finishers.length, 2)
        const mark = enemy.marks.find(m => m.baseId === guardian)!
        const move = guardianBoss(foe.species)!.plannedSkill(mark.stack)
        assert(move)
        if (rage === 100) {
          assert(finishers.some(skill => skill.baseId === move), region + ' full rage: ' + move)
          if (foe.species.endsWith(':pet_huanlingshou'))
            assert(move.endsWith(stacks ? 'skill_fenhuotianqu' : 'skill_shenhuan'), move)
        }
        if (stacks && rage === 45)
          assert(move.endsWith(stacks === 1 ? 'skill_cichangli' : 'skill_dianchangli'), move)
        if (phase === 2 && region === 'bug') assert(move.endsWith('skill_shichongfenlie'))
        if (phase === 2 && region === 'fly') assert(move.endsWith('skill_fuchongcaita'))
        await act()
        if (phase === 2) {
          const after = await view()
          if (region === 'grass') {
            const pet = await active(1)
            assert(pet.currentHp > pet.maxHp / 2, 'Restored HP must not rewind the trial')
            assert.equal(after.trait?.active, true)
          }
          if (region === 'fly')
            assert(
              !(await active(1)).marks.some(m => m.baseId === north + 'shengkong' || m.baseId === north + 'tengfei'),
            )
          if (region === 'bug') assert.match(after.intent!, /5 层 × 30 = 150/)
          await act(region === 'bug')
          if (region === 'bug') {
            const replacement = await active(0)
            assert.notEqual(replacement.id, run.lead)
            assert.equal(replacement.currentHp, replacement.maxHp, 'Detonation must resolve against the new target')
          }
        }
      } finally {
        await system.cleanup()
      }
    }
  }
  await verifyCrossing(host, content)
  console.log('Verified guardian moves, native costs, phases and restored decision windows', cases.length)
}

// Exercise a real crossing, not just the half-health openings above. A lethal
// hit on the same rules must go directly to recruitment without a free action.
async function verifyCrossing(host: SandboxContent, content: ExpeditionContent) {
  for (const lethal of [false, true]) {
    host.beginSession()
    const { input, foe, run, campaign } = scenario(content, lethal ? 'grass' : 'wind', true)
    const opening = input.options!.opening!
    const battle = createHostBattle(host.content, {
      ...input,
      options: {
        ...input.options,
        opening: {
          ...opening,
          pets: { ...opening.pets, [foe.id]: { ...opening.pets![foe.id], hp: lethal ? 1 : { ratio: 0.51 } } },
        },
      },
    })
    const system = new LocalBattleSystem(battle, host.content)
    const observer = observeBattle(content, run, system)
    try {
      await system.ready()
      const pending = await system.waitForPendingDecision()
      const move = pending.selections[0].find(
        a => a.type === 'use-skill' && battle.getSkillByID(a.skill).baseId === 'skill_lizhua',
      )
      assert(move)
      const side = battle.playerB
      const show = () => bossStatus(run, side.activePet.toMessage(side.id, true), battle.currentTurn, side.currentRage)
      assert.equal(show()?.phase, lethal ? 2 : 1)
      const attacks: string[] = []
      const off = system.BattleEvent(e => {
        if (e.type === BattleMessageType.SkillUse && e.data.user === foe.id) attacks.push(e.data.baseSkill)
      })
      try {
        await system.submitAction(move)
        await system.waitForPendingDecision()
        if (lethal) {
          assert.equal(side.activePet.currentHp, 0)
          assert.deepEqual(attacks, [])
          const result = await observer.settle(campaign)
          const phase = result.campaign.run.phase
          assert(phase.kind === 'recruit')
          assert.equal(phase.attempt, 0)
          assert.deepEqual(phase.target, foe)
        } else {
          assert.equal(attacks.length, 1)
          assert.match(attacks[0], /skill_(tafeng|qiangjingxi|jufengxiao|yizhao)$/)
          assert(
            side.activePet.currentHp * 2 <= side.activePet.stat.maxHp,
            JSON.stringify([side.activePet.currentHp, side.activePet.stat.maxHp, show()]),
          )
          assert.equal(show()?.phase, 2)
          assert.match(show()!.intent!, /强劲袭|飓风啸|飓风龙卷|瞳神/)
        }
      } finally {
        off()
      }
    } finally {
      observer.dispose()
      await system.cleanup()
    }
  }
}
