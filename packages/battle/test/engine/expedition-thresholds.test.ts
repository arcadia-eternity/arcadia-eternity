import { afterEach, beforeAll, expect, it } from 'vitest'
import {
  Modifier,
  DurationType,
  AddMarkContext,
  DamageContext,
  DamageType,
  EffectContext,
  EffectTrigger,
  EnvironmentRulesSchema,
  SkillPhase,
  StatTypeWithoutHp,
  TurnContext,
  UseSkillContext,
  addMark,
  dealDamage,
  individualValueSpread,
  resolveEnvironmentBattleOptions,
  setGlobalLogger,
  type Battle,
  type ContentCatalog,
  type baseMarkId,
} from '@arcadia-eternity/battle/engine'
import { createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import classic from '../../../../packs/environment-training-120/package.json'
import standard from '../../../../packs/environment-default/package.json'
import { addStatStage } from '../../src/engine/phase/AddMarkPhase'
import { loadBasePrototypeData } from './base-metadata'
import { expeditionCatalog } from './expedition-thresholds'

const data = loadBasePrototypeData()
const battles = new Set<Battle>()
async function dispose(battle: Battle) {
  await battle.cleanup()
  battles.delete(battle)
}
async function format(recipe: typeof standard.arcadiaEnvironment | typeof classic.arcadiaEnvironment) {
  const rules = EnvironmentRulesSchema.parse(recipe.rules)
  const max = rules.mechanics!.individualValues!.max
  const original = await createOfficialContent(data, 'expedition/control').withSkillParameters(rules.skillParameters)
  const projected = await expeditionCatalog(data, rules.skillParameters, 500)
  const relaxed = max === 31 ? await expeditionCatalog(data, rules.skillParameters, 420) : projected
  const middle = max === 31 ? await expeditionCatalog(data, rules.skillParameters, 440) : projected
  function fixture(
    catalog: ContentCatalog,
    species: string,
    level: number,
    evs: Record<string, number>,
    skills: string[],
    iv = max,
    seed = 0,
    nature = 'Hardy',
    mirrorLevel?: number,
  ) {
    const pet = {
      name: species,
      species,
      level,
      evs: { ...individualValueSpread(0), ...evs },
      ivs: individualValueSpread(iv),
      nature,
      gender: 'Male',
      skills,
    }
    const [a, b] = catalog.parsePlayers(
      [
        { name: 'A', team: [pet] },
        {
          name: 'B',
          team: mirrorLevel
            ? [{ ...pet, level: mirrorLevel }]
            : [
                {
                  ...pet,
                  species: 'pet_dilante',
                  nature: 'Hardy',
                  evs: individualValueSpread(0),
                  ivs: individualValueSpread(max),
                  skills: ['skill_paida', 'skill_shuipao'],
                },
              ],
        },
      ],
      { individualValueMax: max },
    )
    const battle = catalog.createBattle(a, b, {
      ...resolveEnvironmentBattleOptions(rules),
      individualValueMax: max,
      rngSeed: 'expedition/' + seed,
      timerConfig: { enabled: false },
    })
    battles.add(battle)
    return battle
  }
  return { original, projected, relaxed, middle, fixture }
}
let normal: Awaited<ReturnType<typeof format>>
let high: typeof normal
beforeAll(async () => {
  setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} })
  normal = await format(standard.arcadiaEnvironment)
  high = await format(classic.arcadiaEnvironment)
}, 30000)
afterEach(async () => {
  for (const battle of battles) await dispose(battle)
})

function cast(battle: Battle, index = 0, player = battle.playerA) {
  const actor = player.activePet
  const skill = actor.skills[index]
  const use = new UseSkillContext(new TurnContext(battle), player, actor, skill.target, skill)
  use.updateActualTarget()
  return use
}
function strike(battle: Battle, index = 0, forceHit = true) {
  const use = cast(battle, index)
  use.pet.currentRage = 100
  if (forceHit) use.setSureHit()
  const hp = battle.playerB.activePet.currentHp
  battle.applyEffects(use, EffectTrigger.BeforeSort)
  battle.phaseManager.run(new SkillPhase(use))
  return {
    power: use.power,
    hits: use.multihitResult,
    landed: use.landedHitCount,
    loss: hp - battle.playerB.activePet.currentHp,
  }
}
function incoming(battle: Battle, type = DamageType.Physical) {
  const use = cast(battle, type === DamageType.Physical ? 0 : 1, battle.playerB)
  const hit = new DamageContext(use, use.skill, battle.playerA.activePet, 100, type)
  dealDamage(hit)
  return hit.result?.hpLoss
}

const ice = ['skill_fansheguike', 'skill_hanbinghujia', 'skill_dongqipenshe', 'skill_hanbingbaofa']
function turtle(group: typeof normal, catalog: ContentCatalog, level: number, hp: number, index: number, iv?: number) {
  const battle = group.fixture(catalog, 'pet_hanbinggui', level, { hp }, ice, iv)
  const actor = battle.playerA.activePet
  const result = strike(battle, index)
  const shield = actor.marks.find(mark => mark.baseId === ice[index].replace('skill_', 'mark_'))?.stack ?? 0
  return { ...result, shield, hp: actor.stat.maxHp, taken: incoming(battle) }
}
it('keeps the real HP and separates 冰固, shield points, power and damage', () => {
  const { original, projected } = normal
  expect(turtle(normal, original, 48, 80, 0)).toMatchObject({ hp: 261, shield: 0, taken: 100 })
  expect(turtle(normal, projected, 48, 80, 0)).toMatchObject({ hp: 261, shield: 15, taken: 75 })
  expect(turtle(normal, projected, 60, 80, 1)).toMatchObject({ shield: 39, taken: 51 })
  expect(turtle(normal, projected, 53, 80, 2).power).toBe(103)
  expect(turtle(normal, original, 53, 80, 2).power).toBe(70)
  expect(turtle(normal, projected, 60, 80, 3).loss - turtle(normal, original, 60, 80, 3).loss).toBe(19)
  expect(turtle(high, high.projected, 48, 252, 0, 120).shield).toBe(79)
  expect(turtle(high, high.projected, 60, 252, 1, 120).shield).toBe(91)
  expect(turtle(high, high.projected, 53, 252, 2, 120).power).toBe(135)
  expect(turtle(normal, projected, 48, 12, 0, 15)).toMatchObject({ shield: 0, taken: 100 })
  expect(turtle(normal, projected, 48, 16, 0, 15)).toMatchObject({ shield: 1, taken: 89 })
})
it('isolates different levels of the same species in one battle and across catalogs', () => {
  for (const catalog of [normal.projected, normal.original]) {
    const battle = normal.fixture(catalog, 'pet_hanbinggui', 48, { hp: 80 }, ice, 31, 0, 'Hardy', 60)
    const shields = [battle.playerA, battle.playerB].map(player => {
      const use = cast(battle, 0, player)
      use.pet.currentRage = 100
      use.setSureHit()
      battle.phaseManager.run(new SkillPhase(use))
      return use.pet.marks.find(mark => mark.baseId === 'mark_fansheguike')?.stack ?? 0
    })
    expect(shields).toEqual(catalog === normal.projected ? [15, 19] : [0, 0])
  }
})
it('projects the 15% HP bonus once and removes it without changing training', () => {
  const battle = normal.fixture(normal.projected, 'pet_hanbinggui', 48, { hp: 80 }, ice)
  const pet = battle.playerA.activePet
  const remove = pet.attributeSystem.addModifier('maxHp', new Modifier(DurationType.binding, 'ring', 15, 'percent', 0))
  expect(pet.stat.maxHp).toBe(300)
  strike(battle)
  expect(pet.marks.find(mark => mark.baseId === 'mark_fansheguike')?.stack).toBe(53)
  remove()
  expect(pet.stat.maxHp).toBe(261)
  expect(strike(battle, 2).power).toBe(103)
})
it('preserves both environments at level 100 and uses independent skill parameters', () => {
  for (const [group, ev, shield, armor, power] of [
    [normal, 80, 33, 66, 103],
    [high, 252, 165, 152, 135],
  ] as const) {
    const results = ice.map((_, index) => turtle(group, group.projected, 100, ev, index))
    expect(results).toEqual(ice.map((_, index) => turtle(group, group.original, 100, ev, index)))
    expect([results[0].shield, results[1].shield, results[2].power]).toEqual([shield, armor, power])
  }
})

const wings = ['skill_yutuyishi', 'skill_yutulingshi', 'skill_yutubaibashi']
function boost(battle: Battle, catalog: ContentCatalog, stacks: number, stage: 0 | 6 | -6) {
  const actor = battle.playerA.activePet
  const ctx = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, actor.skills[0])
  if (stage) addStatStage(ctx, actor, StatTypeWithoutHp.atk, stage)
  if (stacks) addMark(new AddMarkContext(ctx, actor, catalog.getMark('mark_qianggong' as baseMarkId), stacks))
}
function wingResult(battle: Battle) {
  const first = cast(battle)
  battle.applyEffects(first, EffectTrigger.BeforeSort)
  const sure = cast(battle, 1)
  sure.accuracy = 0
  battle.applyEffects(sure, EffectTrigger.AfterUseSkillCheck)
  sure.updateHitResult()
  const use = cast(battle, 2)
  const damage = new DamageContext(use, use.skill, battle.playerB.activePet, 100, DamageType.Physical)
  dealDamage(damage)
  return [first.priority, sure.hitResult, damage.result?.hpLoss]
}
it('counts flat 强攻 once, excludes stages, and restores the same results', async () => {
  const { original, projected, fixture } = normal
  for (const [catalog, atk, stacks, stage, expected] of [
    [original, 80, 3, 0, [0, false, 140]],
    [projected, 80, 2, 6, [0, false, 140]],
    [projected, 4, 3, 6, [0, false, 140]],
    [projected, 8, 3, -6, [1, true, 141]],
    [projected, 80, 3, 0, [1, true, 151]],
  ] as const) {
    const battle = fixture(catalog, 'pet_salanguer', 60, { atk }, wings)
    const running = battle.startBattle().catch(error => {
      if (error.message !== 'Battle cancelled') throw error
    })
    await battle.waitForInputReady()
    boost(battle, catalog, stacks, stage)
    const saved = catalog.snapshot(battle)
    expect(wingResult(battle)).toEqual(expected)
    await dispose(battle)
    await running
    const restored = catalog.restore(saved)
    battles.add(restored)
    expect(wingResult(restored)).toEqual(expected)
  }
})
it('keeps 羽突 and defense hits identical at level 100 in both formats', () => {
  for (const { original, projected, fixture } of [normal, high]) {
    const results = [original, projected].map(catalog => {
      const wing = fixture(catalog, 'pet_salanguer', 100, { atk: 80 }, wings)
      boost(wing, catalog, 3, 0)
      return [
        wingResult(wing),
        ...defenders.flatMap(({ species, stat, skills, type }) =>
          skills.map((_, index) => {
            const battle = fixture(catalog, species, 100, { [stat]: 80 }, skills)
            return [strike(battle, index), incoming(battle, type)]
          }),
        ),
      ]
    })
    expect(results[1]).toEqual(results[0])
    expect(results[0][0]).toEqual([1, true, 159])
  }
})
const defenders = [
  {
    species: 'pet_qiuji',
    stat: 'def',
    single: 'skill_jiancichongzhuang',
    type: DamageType.Physical,
    skills: ['skill_jiancifangun', 'skill_licifangun'],
  },
  {
    species: 'pet_baduo',
    stat: 'spd',
    single: 'skill_linghunzhifa',
    type: DamageType.Special,
    skills: ['skill_linghunlianda', 'skill_lihunlianda'],
  },
]
it.each(defenders)(
  '$species only reduces the matching damage above the selected threshold',
  ({ species, stat, type, skills }) => {
    for (const [group, catalog, ev, expected] of [
      [normal, normal.original, 100, 100],
      [normal, normal.projected, 100, 100],
      [normal, normal.relaxed, 96, 100],
      [normal, normal.relaxed, 100, 90],
      [high, high.projected, 60, 100],
      [high, high.projected, 64, 90],
    ] as const) {
      const battle = group.fixture(catalog, species, 79, { [stat]: ev }, skills)
      expect(incoming(battle, type)).toBe(expected)
      expect(incoming(battle, type === DamageType.Physical ? DamageType.Special : DamageType.Physical)).toBe(100)
    }
  },
)
it.each(defenders)('$species compares 420 and 440 across natures', ({ stat, type, species, skills }) => {
  const favorable = stat === 'def' ? 'Bold' : 'Calm'
  const unfavorable = stat === 'def' ? 'Lonely' : 'Naughty'
  for (const [catalog, nature, ev, loss] of [
    [normal.relaxed, favorable, 0, 90],
    [normal.relaxed, unfavorable, 252, 100],
    [normal.middle, favorable, 16, 100],
    [normal.middle, favorable, 20, 90],
    [normal.middle, 'Hardy', 176, 100],
    [normal.middle, 'Hardy', 180, 90],
    [normal.projected, favorable, 236, 100],
    [normal.projected, favorable, 240, 90],
  ] as const) {
    const battle = normal.fixture(catalog, species, 79, { [stat]: ev }, skills, 31, 0, nature)
    expect(incoming(battle, type)).toBe(loss)
  }
})
it.each(defenders)('$species compares multi-hit damage on matched seeds', async ({ species, stat, skills, single }) => {
  const { original, projected, fixture } = normal
  for (const index of [0, 1]) {
    const level = index === 0 ? 30 : 60
    const totals = []
    for (const [catalog, control] of [
      [original, false],
      [projected, false],
      [original, true],
      [projected, true],
    ] as const) {
      let damage = 0,
        landed = 0
      for (let seed = 0; seed < 16; seed++) {
        const battle = fixture(catalog, species, level, { [stat]: 80 }, [...skills, single], 31, seed)
        const result = strike(battle, control ? 2 : index, false)
        expect(result.hits).toBe(control ? 1 : catalog === original ? index + 1 : 4)
        damage += result.loss
        landed += result.landed
        await dispose(battle)
      }
      totals.push({ landed, damage })
    }
    if (process.env.EXPEDITION_REPORT) {
      const [base, trial, comparison] = totals
      process.stdout.write(JSON.stringify({ level, skill: skills[index], base, trial, single, comparison }) + '\n')
    }
    expect(totals[2]).toEqual(totals[3])
    expect(totals[1].damage).toBeGreaterThan(totals[0].damage)
    expect(totals[1].damage).toBeLessThan(totals[2].damage)
  }
})
