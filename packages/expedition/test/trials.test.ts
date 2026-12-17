import { it, expect } from 'vitest'
import { createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import { LocalBattleSystem, createHostBattle } from '@arcadia-eternity/battle/host'
import { BattleStatus, individualValueSpread } from '@arcadia-eternity/const'
import {
  registerExpedition,
  standardCampaign,
  createMember,
  depart,
  enterBattle,
  battleInput,
  observeBattle,
  collect,
  checkpointFor,
  restore,
} from '../src'
import { achieveTrial } from '../src/profile/trials'
import { trialRules } from '../src/standard/trials'
import { data, index, config, groups } from './base'

const families = [...config.families, { ...config.families[1], id: 'aka', starter: 'pet_aka', common: ['skill_yazhi'] }]
const content = registerExpedition(
  index,
  groups,
  { ...config, families },
  undefined,
  undefined,
  undefined,
  [],
  [],
  trialRules,
)
const rules = { budget: 10, level: 60, stories: ['joseph'] }
const ivs = individualValueSpread(31)
const pet = (species: string, move: string) =>
  createMember(content, species, { name: species, species, skills: [move], nature: 'Hardy', level: 60, ivs })
const owner = { platform: 'lamp', account: 'trial' } as const
it('requires three distinct participants and the final direct climax, granting only the eligible family', () => {
  const profile = standardCampaign(content, 'combo')
  const c = depart(
    content,
    profile,
    'combo',
    [{ family: 'dilan', nature: 'Hardy', name: '迪兰', skills: ['skill_paida'] }],
    rules,
  )
  const skill = 'skill_wujindaxuanwo'
  const team = [pet('pet_dilante', skill), pet('pet_xiuluosi', 'skill_lizhua'), pet('pet_laaoye', 'skill_paida')]
  const run = { ...c.run, team, lead: team[0].id, wins: 10 }
  const e = { id: 'boss', kind: 'leader' as const, enemies: [pet('pet_qilu', 'skill_paida')] }
  const facts = team.map((m, i) => ({
    member: m.id,
    defeats: i ? 0 : 1,
    moves: [...m.skills],
    direct: i ? [] : [skill],
    shieldDamage: 0,
    indirect: 0,
    finisher: i ? undefined : skill,
  }))
  const trial = (rows: typeof facts) => achieveTrial(content, c.profile, run, run.lead, e, rows)
  expect(trial(facts.slice(0, 2))).toBeUndefined()
  expect(trial(facts.map(f => ({ ...f, finisher: undefined })))).toBeUndefined()
  expect(trial(facts.map(f => ({ ...f, finisher: 'skill_paida' })))).toBeUndefined()
  const unlocked = trial(facts)!
  expect(unlocked.profile.collection.dilan.hidden).toEqual(['skill_dixiulazhinu'])
  expect(unlocked.profile.collection.xiuxiu.hidden).toEqual([])
  expect(() =>
    collect(content, c.profile, { family: 'dilan', nature: 'Hardy', ivs, hidden: 'skill_dixiulazhinu' }, 'hatch'),
  ).toThrow()
})
it('attributes a real reflected knockout to the shield user and keeps the unlock through reload', async () => {
  const c = standardCampaign(content, 'reflect')
  c.profile = collect(content, c.profile, { family: 'aka', nature: 'Hardy', ivs }, 'capture')
  const start = depart(
    content,
    c,
    'reflect',
    [{ family: 'aka', nature: 'Hardy', name: '阿卡', skills: ['skill_paida'] }],
    rules,
  )
  const actor = pet('pet_akanasi', 'skill_fansheshuidun')
  const foe = { ...pet('pet_dilante', 'skill_paida'), hp: 0.001 }
  const journey = enterBattle(
    { ...start, run: { ...start.run, team: [actor], lead: actor.id } },
    { kind: 'wild', id: 'reflect', enemies: [foe] },
  )
  const catalog = createOfficialContent(data, 'base-integration')
  const host = new LocalBattleSystem(createHostBattle(catalog, battleInput(journey.run)), catalog)
  const watch = observeBattle(content, journey.run, host)
  try {
    await host.ready()
    const pending = await host.waitForPendingDecision()
    await host.submitAction(pending.selections[0].find(m => m.type === 'use-skill')!)
    await host.waitForPendingDecision()
    expect((await host.getState()).status).toBe(BattleStatus.Ended)
    expect(watch.checkpoint()[0]).toMatchObject({
      indirect: 1,
      direct: [],
      effects: ['effect_mark_reflect_quarter_hp_loss_capped_at_145'],
    })
    const result = await watch.settle(journey)
    const saved = checkpointFor(content, owner, 0, result.campaign)
    expect(restore(content, owner, saved).campaign.run?.unlock?.skill).toBe('skill_yazhi')
  } finally {
    watch.dispose()
    await host.cleanup()
  }
})
