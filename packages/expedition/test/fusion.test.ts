import { expect, it } from 'vitest'
import { createContentCatalog, defineNativeEffect, EffectTrigger } from '@arcadia-eternity/battle/engine'
import { createHostBattle } from '@arcadia-eternity/battle/host'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { individualValueSpread, type effectId } from '@arcadia-eternity/const'
import { createCatalog, createEffects } from '@arcadia-eternity/data-pack-base/effects'
import { fusionExtension, type FusionBattleRule } from '@arcadia-eternity/expedition-assets/battle/run/fusions'
import {
  battleInput,
  collect,
  createMember,
  depart,
  enterBattle,
  expeditionTeam,
  fusionOptions,
  newProfile,
  prepareExpedition,
} from '../src'
import { configureFusion } from '../src/run/fusion'
import { config, data, groups, index } from './base'

it('uses a different pair, form, elements and skill supplied by the content pack', () => {
  const effectId = 'test/pair' as effectId
  const rule = {
    species: 'test:pet_pair',
    num: 3000,
    baseStats: { hp: 101, atk: 102, def: 103, spa: 104, spd: 105, spe: 106 },
    heightRange: [50, 60],
    weightRange: [10, 15],
    partners: ['pet_dilan', 'pet_xiuxiu'],
    name: '测试合体',
    elements: ['Water', 'Grass'],
    climax: 'test:skill_pair',
    climaxName: '测试必杀',
    attack: { element: 'Water', power: 150, rage: 100, accuracy: 100, sureHit: true },
    climaxDescription: '测试必杀',
    openingMark: 'test/combined',
    trait: { name: '测试', description: '测试' },
    unlockNotice: '测试解锁',
    effectId,
    effect: () => defineNativeEffect({ id: effectId, triggers: [EffectTrigger.SkillUseEnd], apply() {} }),
  } as const satisfies FusionBattleRule
  const extension = fusionExtension([rule])
  const prototypes = extension.extend(data)
  const game = prepareExpedition(
    { config, groups, fusions: [rule] },
    prototypes,
    'other-pair',
    [...index.effectIds, ...extension.effectIds],
    undefined,
    true,
  )
  const choices = [
    { family: 'xiuxiu', name: '休休', nature: 'Hardy', skills: ['skill_lizhua'] },
    { family: 'dilan', name: '迪兰', nature: 'Hardy', skills: ['skill_paida'] },
  ]
  let profile = newProfile('other-pair')
  for (const choice of choices)
    profile = collect(game, profile, { ...choice, ivs: individualValueSpread(24) }, 'starter')
  const c = depart(game, { attempts: 0, profile, run: null }, 'other-pair', choices, {
    budget: 10,
    level: 20,
    stories: ['test'],
  })
  c.profile.unlockedFusions = [rule.species]
  const [option] = fusionOptions(game, c)
  const [a, b] = option.pair
  const setup = { species: rule.species, members: [a.id, b.id] as [string, string], moves: option.moves, active: true }
  expect(configureFusion(game, c, { ...setup, species: 'unknown' })).toBeUndefined()
  const joined = configureFusion(game, c, setup)!
  expect(expeditionTeam(game, joined.run)[0].skills).toEqual(['skill_lizhua', 'skill_paida'])
  // Evolution Limit contributes to each stat's maximum regardless of party order.
  const boosted = { ...a, evolutionLimit: true as const, ivs: { ...a.ivs, atk: 31, spe: 20 } }
  const partner = { ...b, ivs: { ...b.ivs, atk: 31 } }
  for (const team of [
    [boosted, partner],
    [partner, boosted],
  ]) {
    const [fused] = expeditionTeam(game, { ...joined.run, team })
    expect(fused.ivs).toEqual({ ...individualValueSpread(25), atk: 32, spe: 24 })
  }
  expect(boosted.ivs.atk).toBe(31)
  const mature = { ...joined.run, team: joined.run.team.map(m => ({ ...m, level: 60 })) }
  expect(expeditionTeam(game, mature)).toMatchObject([
    { id: a.id, species: rule.species, skills: ['skill_lizhua', 'skill_paida', rule.climax] },
  ])
  const enemy = createMember(game, 'enemy', {
    name: '对手',
    nature: 'Hardy',
    skills: ['skill_paida'],
    species: 'pet_dilan',
    level: 20,
    ivs: individualValueSpread(24),
  })
  const run = enterBattle(joined, { id: 'test', kind: 'wild', enemies: [enemy] }).run
  const input = battleInput(run, game)
  expect(input.options?.opening?.pets?.[a.id].marks).toContainEqual({ baseId: rule.openingMark })
  const catalog = createContentCatalog(prototypes, 'other-pair', extension.effects(createCatalog), ({ marks }) => ({
    nativeExports: createEffects({ sdk, marks, id: k => k }),
  }))
  const battle = createHostBattle(catalog, input)
  try {
    expect(battle.playerA.activePet.elements).toEqual(rule.elements)
  } finally {
    battle.cleanup()
  }
})
