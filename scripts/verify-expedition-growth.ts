import assert from 'node:assert/strict'
import { BattleMessageType, individualValueSpread } from '@arcadia-eternity/const'
import { LocalBattleSystem, createHostBattle } from '@arcadia-eternity/battle/host'
import type { SandboxContent } from '@arcadia-eternity/battle/sandbox/effects'
import {
  collect,
  captureWindow,
  observeBattle,
  captureActionId,
  checkpointFor,
  createMember,
  journey,
  journeyBattleInput,
  launch,
  restore,
  roadWindow,
  standardCampaign,
  starterOptions,
  type ExpeditionContent,
  type Journey,
} from '../packages/expedition/src'
import { breaks } from '../packages/expedition/src/world/registry'
import { adjustMoves } from '../packages/expedition/src/world/slots'
import { getRecallChoices } from '../packages/expedition/src/standard/memory'
import { exits } from '../packages/expedition/src/world/schedule'
import { guardianSpecies, revivalEmblem } from '../packages/expedition/src/standard/growthEvents'

const owner = { platform: 'lamp', account: 'expedition-growth-verification' } as const
// Start from a real family entry and projected checkpoint. No mutation of
// local saves or authored content. All decisions below use the normal actions.
function setup(content: ExpeditionContent, species: string) {
  const c = standardCampaign(content, 'research')
  const f = content.forSpecies(species)!
  const nature = 'Hardy'
  const ivs = individualValueSpread(24)
  c.profile = collect(content, c.profile, { family: f.id, nature, ivs }, 'capture')
  const active = launch(content, c, 'growth-camp', [starterOptions(content, c.profile, 'dilan').choice])
  active.run.team.push(
    createMember(content, 'research-companion', {
      species,
      name: content.world!.name(species),
      level: 40,
      nature,
      ivs,
      skills: content.index
        .getSpecies(species)
        .learnable_skills.filter(s => !s.hidden && s.level <= 40)
        .slice(0, 3)
        .map(s => s.skill_id),
    }),
  )
  active.run.team[0].level = 40
  return active
}
function camp(content: ExpeditionContent, c: Journey, chapter: number, choice: string) {
  const path: string[] = []
  for (let i = 0; i < chapter; i++) path.push(exits(content.world!, c.run.seed, path)[0])
  const state = { ...c, run: { ...c.run, path, wins: breaks[chapter] } }
  const window = roadWindow(content, state)
  assert(
    window.event?.options.some(o => o.key === choice),
    'Missing camp choice ' + choice,
  )
  window.actions.execute(window.choose(choice))
  const saved = checkpointFor(content, owner, chapter, window.actions.checkpoint.state)
  const result = journey(restore(content, owner, JSON.parse(JSON.stringify(saved))).campaign)
  assert.equal(roadWindow(content, result).event, undefined)
  return result
}

function seek(content: ExpeditionContent, region: string, event: string, choice: string) {
  const world = content.world!
  const c = standardCampaign(content, 'growth-legends')
  // This fixture samples individual stops without playing through the first arena invitation.
  if (region === 'sand') c.profile.sandArenaInvited = true
  for (let i = 0; i < 128; i++) {
    const state = launch(content, c, 'legend-' + i, [starterOptions(content, c.profile, 'dilan').choice])
    state.run.team[0].level = 100
    state.run.team[0].skills = ['skill_tuoli', 'skill_shuipao', 'skill_paida']
    for (let chapter = 0; chapter < 4; chapter++) {
      const path = state.run.path!
      const next = exits(world, state.run.seed, path)
      path.push(next.includes(region) ? region : next[0])
      if (path.at(-1) !== region) continue
      for (let n = 2; n <= 5; n++) {
        state.run.wins = breaks[chapter] + n
        const road = roadWindow(content, state)
        if (road.event?.id !== event) continue
        road.actions.execute(road.choose(choice))
        const settled = road.actions.checkpoint.state
        const checkpoint = checkpointFor(content, owner, 1, settled)
        return journey(restore(content, owner, JSON.parse(JSON.stringify(checkpoint))).campaign)
      }
    }
  }
  throw Error('Unreachable event: ' + event)
}

async function verifyDiscoveries(host: SandboxContent, content: ExpeditionContent) {
  const special = seek(content, 'grass', 'wooden-bridge', 'jog')
  assert.equal(special.run.team.at(-1)?.species, 'pet_kadunjiujiu_171')
  assert(special.profile.discoveries?.some(note => note.species === 'pet_kadunjiujiu_171'))
  assert(!special.profile.collection[content.forSpecies('pet_kadunqiujiu')!.id])
  const laboratory = seek(content, 'ground', 'yite-research', 'adopt')
  assert.equal(laboratory.run.team.at(-1)?.species, 'pet_yite')
  let sand = seek(content, 'sand', 'sand-shock', 'follow')
  if (sand.run.phase.kind === 'road') {
    const booking = sand.run.contract!
    sand.run.wins = booking.stages[0].at
    const reserved = roadWindow(content, sand)
    reserved.actions.execute(reserved.proceed(reserved.offers[0].key))
    sand = reserved.actions.checkpoint.state
  }
  assert(sand.run.phase.kind === 'battle')
  const foe = sand.run.phase.encounter.enemies[0]
  assert.equal(foe.species, 'pet_shayite')
  sand.run.capsules.master = 1
  await verifySpecialCapture(host, content, sand, true)
  await verifySpecialCapture(host, content, sand, false)
}
async function verifySpecialCapture(host: SandboxContent, content: ExpeditionContent, state: Journey, during: boolean) {
  const sand = journey(restore(content, owner, checkpointFor(content, owner, 2, state)).campaign)
  assert(sand.run.phase.kind === 'battle')
  const foe = sand.run.phase.encounter.enemies[0]
  const input = journeyBattleInput(content, sand)
  host.beginSession()
  const system = new LocalBattleSystem(createHostBattle(host.content, input), host.content)
  const actions: string[] = []
  const stop = system.BattleEvent(e => {
    if (e.type === BattleMessageType.SkillUse && e.data.user === foe.id) actions.push(e.data.baseSkill)
  })
  const observation = observeBattle(content, sand.run, system)
  try {
    await system.ready()
    for (let turn = 0; turn < 20; turn++) {
      const pending = await system.waitForPendingDecision()
      const player = pending.selections[0]
      if (!player?.length) break
      if (during && turn === 1) {
        const throwBall = player.find(o => o.type === 'action' && o.action === captureActionId && o.option === 'master')
        assert(throwBall)
        await system.submitAction(throwBall)
        break
      }
      const skills = (await system.getState(undefined, true)).players[0].team![0].skills!
      const option = player.find(
        o =>
          o.type === 'use-skill' &&
          skills.some(s => s.id === o.skill && (turn === 0 ? s.baseId === 'skill_tuoli' : s.baseId !== 'skill_tuoli')),
      )
      assert(option, JSON.stringify(player))
      await system.submitAction(option)
    }
    assert.equal(actions[0], 'skill_shuimaibo')
    const { campaign } = await observation.settle(sand)
    assert.equal(campaign.run.phase.kind, during ? 'recruit' : 'capture')
    let restored = journey(restore(content, owner, checkpointFor(content, owner, 3, campaign)).campaign)
    if (!during) {
      const ready = captureWindow(content, restored)
      ready.actions.execute(ready.throwBall('master'))
      restored = journey(
        restore(content, owner, checkpointFor(content, owner, 4, ready.actions.checkpoint.state)).campaign,
      )
    }
    assert.equal(restored.run.capsules.master, 0)
    const receipt = captureWindow(content, restored)
    receipt.actions.execute(receipt.recruit('append'))
    const next = receipt.actions.checkpoint.state
    assert(next.profile.discoveries?.some(d => d.species === 'pet_shayite'))
    const guest = next.run.team.at(-1)!
    assert.deepEqual(guest.skills, ['skill_shuimaibo', 'skill_shabaozhen', 'skill_zhuangji'])
    const changed = adjustMoves(content.index, guest, 'skill_shuimaibo', 'skill_shalieshe')
    assert(changed)
    next.run.team[next.run.team.length - 1] = changed
    const saved = journey(restore(content, owner, checkpointFor(content, owner, 5, next)).campaign)
    assert(getRecallChoices(content, saved, guest.id).some(choice => choice.move === 'skill_shuimaibo'))
    assert(!next.profile.collection.yite.hidden.includes('skill_shuimaibo'))
    assert(!starterOptions(content, next.profile, 'yite').moves.includes('skill_shuimaibo'))
  } finally {
    stop()
    observation.dispose()
    await system.cleanup()
  }
}

export async function verifyGrowth(host: SandboxContent, content: ExpeditionContent) {
  for (const species of ['pet_yingfei', 'pet_lanbo', 'pet_lanboni', 'pet_lafa', 'pet_lali'])
    assert.equal(content.world!.evolution(species), undefined)
  assert.equal(content.world!.evolution('pet_yingfeidi')?.level, 41)
  assert.equal(content.rewards.items.filter(r => r.category === 'chip').length, 24)
  assert.equal(content.rewards.item('chip.pet_nigulasi').category, 'chip')
  assert.notEqual(content.forSpecies('pet_kadunjiujiu_171'), content.forSpecies('pet_kadunqiujiu'))
  await verifyDiscoveries(host, content)
  const initial = setup(content, 'pet_yite')
  let team = camp(content, initial, 1, 'assistant')
  team = camp(content, team, 2, 'assistant')
  for (const [i, key] of ['pet_fengyite', 'pet_dianyite', 'pet_bingyite'].entries()) {
    team = camp(content, team, 3 + i, team.run.team[i + 1].id + '/' + key)
    assert.equal(team.run.team[i + 1].species, key)
  }
  assert.equal(new Set(team.run.team.map(m => m.id)).size, 4)
  assert.equal(team.profile.collection.yite.captured, 3)
  const party = setup(content, guardianSpecies)
  const blessed = camp(content, party, 1, 'revive/' + party.run.lead)
  const m = blessed.run.team[0]
  assert.equal(m.emblem, revivalEmblem)
  assert.equal(m.blessing, 'revival')
  assert(!content.index.getSpecies(m.species).emblem.includes(revivalEmblem))
  const edited = structuredClone(blessed)
  delete edited.run.team[0].blessing
  assert.throws(() => restore(content, owner, checkpointFor(content, owner, 2, edited), 'audit'), /Incompatible emblem/)
  const route = roadWindow(content, blessed)
  route.actions.execute(route.proceed(route.offers[0].key))
  const input = journeyBattleInput(content, route.actions.checkpoint.state)
  host.beginSession()
  const system = new LocalBattleSystem(createHostBattle(host.content, input), host.content)
  try {
    await system.ready()
    await system.waitForPendingDecision()
    const state = await system.getState(undefined, true)
    const member = state.players[0].team!.find(p => p.id === m.id)!
    assert(
      member.marks.some(mark => mark.baseId === 'northern-spirit-beasts-community:mark_fusulingyu'),
      'Missing revival field',
    )
  } finally {
    try {
      await system.cleanup()
    } finally {
      host.endSession()
    }
  }
  console.log(
    'Verified evolution chips, camp recruitment, discoveries, two capture windows, move recall, gift eligibility, checkpoint restore and native revival field.',
  )
}
