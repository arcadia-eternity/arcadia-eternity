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
it('P11 adds half the original power below half health when injured', async () => {
  const injured = make({ berserk: 1 })
  injured.m.hp = 0.4
  const atFull = make({ berserk: 1 })
  const heavy = make()
  heavy.m.gems = { heavy: [slap] }
  const result = await play(injured)
  expect(result.loss).toBe((await play(heavy)).loss)
  expect(result.loss).toBeGreaterThan((await play(atFull)).loss)
})
