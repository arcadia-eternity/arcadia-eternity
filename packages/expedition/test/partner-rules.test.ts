import { expect, it } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { createContentCatalog, createContentIndex } from '@arcadia-eternity/battle/engine'
import { LocalBattleSystem, createHostBattle } from '@arcadia-eternity/battle/host'
import { BattleMessageType, DamageType, individualValueSpread } from '@arcadia-eternity/const'
import { createCatalog, createEffects } from '@arcadia-eternity/data-pack-base/effects'
import { officialEffectIds, officialEffectMarkRelations } from '@arcadia-eternity/data-pack-base/metadata'
import { defineSkillGems } from '../src/gems'
import { registerExpedition } from '../src/content'
import { registerRewards } from '../src/rewards/catalog'
import { standardEconomy } from '../src/rewards/standard'
import { standardGems } from '../src/standard/gems'
import { standardPartnerGems } from '../src/standard/partnerGems'
import { createMember, depart } from '../src/run/party'
import { battleInput, enterBattle } from '../src/run/battle'
import { collect, newProfile } from '../src/profile/profile'
import { checkpointFor, restore } from '../src/save'
import { config, groups, data } from './base'

const gems = defineSkillGems(standardGems(data.marks), standardPartnerGems)
const expanded = gems.extend(data)
const index = createContentIndex(expanded, 'partners', { effectIds: [...officialEffectIds, ...gems.effectIds] })
const catalog = createContentCatalog(expanded, index.revision, gems.effects(createCatalog), ({ marks }) => ({
  nativeExports: createEffects({ sdk, marks, id: k => k }),
}))
const rewards = registerRewards({
  ...standardEconomy,
  revision: 'partner-test',
  items: gems.rewards(index, officialEffectMarkRelations),
})
const content = registerExpedition(index, groups, config, rewards)
const slap = 'skill_paida',
  water = 'skill_ruodiangongji',
  ultimate = 'skill_wujindaxuanwo'
const make = (partnerGems: Record<string, number> = {}, skills = [slap, water, ultimate]) => {
  const base = { name: '迪兰', nature: 'Hardy', family: 'dilan', skills: [slap], ivs: individualValueSpread(15) }
  const profile = collect(content, newProfile('partners'), base, 'starter')
  const c = depart(content, { profile, attempts: 0, run: null }, 'team', [base], {
    level: 50,
    budget: 10,
    stories: ['test'],
  })
  const m = c.run.team[0]
  m.skills = skills
  m.partnerGems = partnerGems
  const foe = createMember(content, 'target', {
    species: 'pet_xiuxiu',
    name: '休咻',
    nature: 'Hardy',
    level: 95,
    skills: ['skill_qili'],
    ivs: base.ivs,
  })
  const enemies = [foe]
  const start = () => {
    const input = battleInput(enterBattle(c, { id: 'practice', kind: 'trainer', enemies }).run)
    Object.values(input.options!.opening!.players!)[0].rage = 100
    return new LocalBattleSystem(createHostBattle(catalog, input), catalog)
  }
  return { m, c, start, enemies }
}
async function state(host: LocalBattleSystem) {
  const pending = await host.waitForPendingDecision()
  const [a, b] = (await host.getState(undefined, true)).players
  const ally = a.team![0],
    foe = b.team![0]
  const action = (key: string) =>
    pending.selections[0].find(s => s.type === 'use-skill' && s.skill === ally.skills!.find(z => z.baseId === key)?.id)
  return { ally, foe, action }
}
async function play(setup: ReturnType<typeof make>, key = slap) {
  const host = setup.start()
  try {
    await host.ready()
    const { ally, foe, action } = await state(host)
    const costs: number[] = [],
      types: DamageType[] = []
    const stop = host.BattleEvent(e => {
      if (e.type === BattleMessageType.SkillUse && e.data.user === ally.id) costs.push(e.data.rage)
      if (e.type === BattleMessageType.Damage && e.data.target === foe.id) types.push(e.data.damageType)
    })
    try {
      await host.submitAction(action(key)!)
      const after = await state(host)
      return { ally, costs, types, after: after.ally, loss: foe.currentHp - after.foe.currentHp }
    } finally {
      stop()
    }
  } finally {
    await host.cleanup()
  }
}
it('P10 ignores the climax slot and combines focus, variety and empty slots additively in preview and battle', async () => {
  const setup = make({ focus: 1, variety: 1, lightweight: 1 })
  const normal = await play(make())
  const bonus = await play(setup)
  expect(gems.preview(index, setup.m, slap).power).toBe(76)
  expect(bonus.ally.skills!.find(m => m.baseId === slap)!.power).toBe(76)
  expect(bonus.ally.skills!.find(m => m.baseId === ultimate)!.power).toBe(170)
  expect(bonus.ally.stats!.spe).toBe(Math.floor(normal.ally.stats!.spe * 1.4))
  setup.m.skills.push('skill_shuipao')
  expect(gems.preview(index, setup.m, slap).power).toBe(56)
  setup.m.skills.push('skill_qili')
  expect(rewards.item('partner.lightweight').targets(setup.c.run)).toEqual([])
})
it('P13 compares live attack values for each physical and special hit without leaking to the panel', async () => {
  for (const [key, damage, stat] of [
    [slap, DamageType.Physical, 'spa'],
    ['skill_shuipao', DamageType.Special, 'atk'],
  ] as const) {
    const setup = make({ dual: 1 }, [key])
    setup.m.evs[stat] = 252
    const dual = await play(setup, key)
    expect(dual.types).toEqual([damage])
    expect(dual.after.stats!.atk).toBe(dual.ally.stats!.atk)
    expect(dual.after.stats!.spa).toBe(dual.ally.stats!.spa)
    setup.m.partnerGems = {}
    expect(rewards.item('partner.dual').targets(setup.c.run)).toEqual([setup.m.id])
    const regular = await play(setup, key)
    expect(dual.loss).toBeGreaterThan(regular.loss)
    expect(dual.ally.stats).toEqual(regular.ally.stats)
    setup.m.evs[stat] = 0
    setup.m.evs[stat === 'spa' ? 'atk' : 'spa'] = 252
    expect(rewards.item('partner.dual').targets(setup.c.run)).toEqual([])
  }
})
it('P14 swaps each trained pair, exposes all four values on the card and survives restore with P13', async () => {
  const setup = make({ dual: 1, reverse: 1 })
  const base = (await play(make())).ally.stats!
  const reverse = await play(setup)
  expect(reverse.ally.stats).toMatchObject({ atk: base.def, def: base.atk, spa: base.spd, spd: base.spa })
  const label = rewards.item('partner.reverse').partnerGem!.describe(setup.m, 1)
  for (const [a, b] of [
    ['atk', 'def'],
    ['def', 'atk'],
    ['spa', 'spd'],
    ['spd', 'spa'],
  ] as const)
    expect(label).toContain(base[a] + '→' + base[b])
  const a = setup.start(),
    b = setup.start()
  try {
    await a.ready()
    const before = await state(a)
    const saved = await a.createRuntimeSnapshot()
    await a.cleanup()
    await b.restoreRuntimeSnapshot(saved)
    await b.ready()
    expect((await state(b)).ally.stats).toEqual(before.ally.stats)
  } finally {
    await a.cleanup()
    await b.cleanup()
  }
})
it('P15 removes the climax action at full rage and blocks both directions of incompatible bindings', async () => {
  const { m, c, start } = make({ selfless: 1 })
  const host = start()
  try {
    await host.ready()
    const { ally, action } = await state(host)
    expect(action(ultimate)).toBeUndefined()
    expect(action(slap)).toBeDefined()
    expect(ally.skills!.find(s => s.baseId === slap)!.power).toBe(54)
    expect(gems.preview(index, m, slap).power).toBe(54)
  } finally {
    await host.cleanup()
  }
  expect(rewards.item('partner.mastery').targets(c.run)).toEqual([])
  expect(rewards.item('gem.all-in').targets(c.run)).toEqual([])
  m.partnerGems = {}
  expect(rewards.item('partner.selfless').targets(c.run)).toEqual([m.id])
  m.gems = { 'all-in': [ultimate] }
  expect(rewards.item('partner.selfless').targets(c.run)).toEqual([])
  m.gems = { charge: [water] }
  expect(rewards.item('partner.selfless').targets(c.run)).toEqual([])
})
it('P16 previews and actually charges 70, reduces non-climax power and suspends without a climax', async () => {
  const setup = make({ mastery: 1 })
  const actual = await play(setup, ultimate)
  expect(actual.costs).toEqual([70])
  expect(actual.ally.skills!.find(s => s.baseId === ultimate)!.rage).toBe(70)
  expect(actual.ally.skills!.find(s => s.baseId === slap)!.power).toBe(34)
  expect(gems.preview(index, setup.m, ultimate).rage).toBe(70)
  expect(gems.preview(index, setup.m, slap).power).toBe(34)
  expect(rewards.item('partner.selfless').targets(setup.c.run)).toEqual([])
  setup.m.skills = [slap]
  expect(gems.preview(index, setup.m, slap).power).toBe(40)
})
it('rejects re-awarding one-time partner rules and invalid persisted stacks', () => {
  const { c, m } = make()
  const owner = { platform: 'lamp', account: 'partner' } as const
  for (const id of ['reverse', 'dual', 'mastery', 'selfless']) {
    m.partnerGems = { [id]: 1 }
    const item = rewards.item('partner.' + id)
    expect(item.targets(c.run)).toEqual([])
    expect(() => item.apply(c, m.id, rewards.benefits(c.run))).toThrow(/Ineligible/)
    const save = checkpointFor(content, owner, 1, c)
    save.campaign.run!.team[0].partnerGems = { [id]: 2 }
    expect(() => restore(content, owner, save)).toThrow(/Invalid partner gem stack/)
  }
  m.partnerGems = { selfless: 1, mastery: 1 }
  expect(() => checkpointFor(content, owner, 1, c)).toThrow(/Conflicting partner/)
})
it('P05 adds one stage of each attack per stack on a direct KO with another enemy alive', async () => {
  const setup = make({ resolve: 2 })
  const reserve = setup.enemies[0]
  reserve.level = 2
  reserve.skills = [slap]
  setup.enemies.unshift(
    createMember(content, 'front', {
      species: 'pet_xiuxiu',
      name: '休咻',
      nature: 'Hardy',
      level: 1,
      skills: [slap],
      ivs: individualValueSpread(15),
    }),
  )
  setup.enemies[0].hp = 0.01
  const { ally, after } = await play(setup)
  expect(reserve.hp).toBe(1)
  expect(after.stats!.atk).toBeGreaterThan(ally.stats!.atk)
  expect(after.stats!.spa).toBeGreaterThan(ally.stats!.spa)
  for (const key of ['atk', 'spa'])
    expect(after.marks.find(m => m.baseId === 'stat_stage_' + key + '_up')?.stack).toBe(2)
})
it('P07 lets a slower user act first once, without renewing at a decision boundary', async () => {
  const setup = make({ swift: 1 })
  const host = setup.start()
  const order: string[] = []
  const stop = host.BattleEvent(e => {
    if (e.type === BattleMessageType.SkillUse) order.push(e.data.user)
  })
  try {
    await host.ready()
    const { ally, foe, action } = await state(host)
    expect(ally.stats!.spe).toBeLessThan(foe.stats!.spe)
    await host.submitAction(action(slap)!)
    const second = await state(host)
    await host.submitAction(second.action(slap)!)
    await host.waitForPendingDecision()
    expect(order).toEqual([ally.id, foe.id, foe.id, ally.id])
  } finally {
    stop()
    await host.cleanup()
  }
})
it('P11 adds half the original power below half health rather than multiplying other gem bonuses', async () => {
  const injured = make({ berserk: 1, focus: 1 })
  injured.m.hp = 0.4
  const atFull = make({ berserk: 1, focus: 1 })
  const heavy = make({ focus: 1 })
  heavy.m.gems = { heavy: [slap] }
  const result = await play(injured)
  expect(result.loss).toBe((await play(heavy)).loss)
  expect(result.loss).toBeGreaterThan((await play(atFull)).loss)
})
