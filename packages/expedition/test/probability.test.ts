import { expect, it, vi } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import {
  createContentIndex,
  createContentCatalog,
  TurnContext,
  UseSkillContext,
  EffectTrigger as At,
  type Battle,
  StatLevelMarkInstanceImpl,
} from '@arcadia-eternity/battle/engine'
import { LocalBattleSystem, createHostBattle } from '@arcadia-eternity/battle/host'
import { BattleMessageType as Event, individualValueSpread } from '@arcadia-eternity/const'
import { createCatalog, createEffects } from '@arcadia-eternity/data-pack-base/effects'
import { officialEffectIds, officialEffectMarkRelations } from '@arcadia-eternity/data-pack-base/metadata'
import { combatRelics, relicOpening } from '../src/standard/combatRelics'
import { probabilityGems, resonanceGem } from '../src/standard/probability'
import { operationsFor } from '../src/standard/semantics'
import { defineSkillGems, gemOpening } from '../src/gems'
import { createMember, identity } from '../src/run/party'
import { content, data } from './base'
import { collect, newProfile } from '../src/profile/profile'
import { depart } from '../src/run/party'

const gems = defineSkillGems(probabilityGems(data.marks), [resonanceGem])
const index = createContentIndex(gems.extend(data), 'chance-index', {
  effectIds: [...officialEffectIds, ...gems.effectIds],
})
const catalog = createContentCatalog(
  combatRelics.extend(gems.extend(data)),
  'probability',
  combatRelics.effects(gems.effects(createCatalog)),
  ({ marks }) => ({ nativeExports: createEffects({ sdk, marks, id: k => k }) }),
)
const water = 'skill_shuipao'
const flame = 'skill_huohai'
const power = 'skill_shalieshe'
const burn = 'skill_rongjiezhiyan'
const spirit = 'skill_shuimaibo'
const skillset = [water, flame, power, burn]
const ivs = individualValueSpread(23)
function prepare(foeSpecies = 'pet_laaoye', stardust = 1, last = burn) {
  const member = (seed: string, species: string) =>
    createMember(content, seed, {
      species,
      name: seed,
      level: 70,
      skills: [...skillset.slice(0, 3), last],
      nature: 'Hardy',
      ivs,
    })
  const m = member('user', 'pet_dilante')
  m.partnerGems = { resonance: 1 }
  m.gems = { starlight: [water, flame], retry: [water, flame], 'substitute-nishui': [power, last] }
  const foe = member('rival', foeSpecies)
  const benefits = content.rewards.benefits({ modifiers: { relics: stardust ? { stardust } : {} } })
  const player = identity('player')
  const enemy = identity('enemy')
  const input = {
    players: [
      { id: player, name: 'A', team: [m] },
      { id: enemy, name: 'B', team: [foe] },
    ],
    controllers: { [enemy]: 'offensive' },
    options: {
      rngSeed: 'probability',
      opening: {
        players: { [player]: { rage: 100 } },
        pets: {
          [m.id]: { marks: [...relicOpening(m, benefits), ...gemOpening(m)] },
          [foe.id]: { marks: [{ baseId: 'mark_nishui' }] },
        },
      },
    },
  }
  const battle = createHostBattle(catalog, input)
  return { battle, host: new LocalBattleSystem(battle, catalog) }
}
function cast(battle: Battle, skillIndex: number) {
  const actor = battle.playerA.activePet,
    skill = actor.skills[skillIndex]
  const use = new UseSkillContext(new TurnContext(battle), battle.playerA, actor, skill.target, skill)
  use.updateActualTarget()
  use.hitResult = true
  use.landedHitCount = 1
  return use
}
it('mirrors actual operation semantics and filters hard control, power gambles, unsafe gates and capped effects', () => {
  const start = { name: '迪兰', family: 'dilan', skills: [water], nature: 'Hardy', ivs }
  const profile = collect(content, newProfile('gates'), start, 'starter')
  const { run } = depart(content, { profile, attempts: 0, run: null }, 'gates', [start], {
    budget: 10,
    level: 15,
    stories: ['joseph', 'satan'],
  })
  const m = run.team[0]
  const find = (id: string) => index.skills.find(s => s.effect?.includes(id))!.id
  const hard = find('effect_skill_add_mark_opponent_mabi_10_percent')
  const gamble = find('effect_skill_power_4x_10_percent')
  const rewards = gems.rewards(index, officialEffectMarkRelations, content.rewards.benefits)
  const get = (id: string) => rewards.find(r => r.id === id)!
  m.skills = [water, flame, hard, gamble]
  for (const skill of [water, flame, power, 'skill_haixiaolianji'])
    expect(operationsFor(index.getSkill(skill))).toEqual(
      sdk.operationsOf(catalog.getSkill(skill as Parameters<typeof catalog.getSkill>[0])),
    )
  for (const gem of ['starlight', 'retry'])
    expect(get('aim.' + gem).targets(run)).toEqual([m.id + '/' + water, m.id + '/' + flame])
  expect(get('partner.resonance').targets(run)).toEqual([m.id])
  m.partnerGems = { resonance: 6 }
  const enhanced = { ...run, modifiers: { relics: { stardust: 1 } } }
  expect(get('aim.starlight').targets(run)).toContain(m.id + '/' + water)
  expect(get('aim.starlight').targets(enhanced)).not.toContain(m.id + '/' + water)
  expect(get('partner.resonance').targets(enhanced)).toEqual([])
  expect(get('aim.starlight').gem!.detailFor!(m, flame, enhanced)).toContain('55%')
  m.partnerGems = { resonance: 7 }
  expect(get('partner.resonance').targets(run)).toEqual([])
  expect(get('aim.starlight').targets(run)).toEqual([m.id + '/' + flame])
  m.skills = [power, burn, spirit]
  expect(get('aim.substitute-nishui').targets(run)).toEqual([m.id + '/' + power, m.id + '/' + burn])
  m.skills = [power, burn]
  expect(get('aim.substitute-nishui').targets(run)).toEqual([])
})
it('combines scoped chances with one independent retry and no repeat on a successful roll', async () => {
  const { battle, host } = prepare()
  try {
    await host.ready()
    await host.waitForPendingDecision()
    const chance = (i: number, p = battle.playerA) => {
      const skill = p.activePet.skills[i]
      const [param] = sdk.skillParameters(skill, { role: 'triggerChance' })
      return catalog.parametersFor(param.effectId)!.read(battle.configSystem, param.address, skill)
    }
    expect(chance(0)).toBe(45)
    expect(chance(1)).toBe(75)
    expect(chance(0, battle.playerB)).toBe(5)
    expect(chance(1, battle.playerB)).toBe(50)
    expect(battle.playerA.activePet.skills[1].accuracy).toBe(90)
    const level = () =>
      battle.playerB.activePet.marks.find(
        m => m instanceof StatLevelMarkInstanceImpl && m.statType === 'spd',
      ) as StatLevelMarkInstanceImpl
    const emitted: string[] = []
    const off = host.BattleEvent(e => {
      if (e.type === Event.EffectApply && e.data.source === battle.playerA.activePet.skills[0].id)
        emitted.push(e.data.effect)
    })
    const random = vi.spyOn(battle, 'random').mockReturnValueOnce(0.45).mockReturnValueOnce(0.44).mockReturnValue(0.1)
    battle.applyEffects(cast(battle, 0), At.BeforeHit)
    expect(random).toHaveBeenCalledTimes(2)
    expect(level()?.level).toBe(-1)
    expect(emitted).toEqual(['effect_skill_reduce_opponent_spd_1_stage_5_percent'])
    off()
    random.mockClear()
    battle.applyEffects(cast(battle, 0), At.BeforeHit)
    expect(random).toHaveBeenCalledTimes(1)
    expect(level()?.level).toBe(-2)
    random.mockClear()
    random.mockReturnValueOnce(0.75).mockReturnValueOnce(0.74)
    battle.applyEffects(cast(battle, 1), At.OnHit)
    expect(random).toHaveBeenCalledTimes(2)
    expect(battle.playerB.activePet.marks.some(m => m.baseId === 'mark_shaoshang')).toBe(true)
    random.mockRestore()
  } finally {
    await host.cleanup()
  }
})
it('does not sample on a failed native prerequisite, miss or elemental immunity', async () => {
  const { battle, host } = prepare('pet_xiuluosi')
  try {
    await host.ready()
    await host.waitForPendingDecision()
    const random = vi.spyOn(battle, 'random')
    battle.applyEffects(cast(battle, 1), At.OnHit)
    battle.applyEffects(cast(battle, 0), At.OnMiss)
    expect(random).not.toHaveBeenCalled()
    random.mockRestore()
  } finally {
    await host.cleanup()
  }
})
it('uses an existing alternate status for native power once, without adding or consuming statuses', async () => {
  const { battle, host } = prepare()
  try {
    await host.ready()
    await host.waitForPendingDecision()
    const target = battle.playerB.activePet
    const before = target.marks.map(m => [m.baseId, m.stack])
    expect(target.marks.some(m => m.baseId === 'mark_nishui')).toBe(true)
    for (const i of [2, 3]) {
      const use = cast(battle, i)
      battle.applyEffects(use, At.AfterUseSkillCheck)
      expect(use.power).toBe(2 * use.skill.power)
    }
    expect(target.marks.map(m => [m.baseId, m.stack])).toEqual(before)
    const random = vi.spyOn(battle, 'random').mockReturnValue(0.1)
    battle.applyEffects(cast(battle, 1), At.OnHit)
    random.mockRestore()
    const use = cast(battle, 3)
    battle.applyEffects(use, At.AfterUseSkillCheck)
    expect(use.power).toBe(2 * use.skill.power)
  } finally {
    await host.cleanup()
  }
})
it('restores parameter scopes and accepts an alternate status on a BeforeUseSkillCheck attack', async () => {
  const { battle, host } = prepare('pet_laaoye', 1, 'skill_chirelieyan')
  try {
    await host.ready()
    await host.waitForPendingDecision()
    const snapshot = catalog.snapshot(battle)
    await host.cleanup()
    const restored = catalog.restore(snapshot)
    try {
      const skill = restored.playerA.activePet.skills[0]
      const param = sdk.skillParameters(skill, { role: 'triggerChance' })[0]
      expect(catalog.parametersFor(param.effectId)!.read(restored.configSystem, param.address, skill)).toBe(45)
      const use = cast(restored, 3)
      restored.applyEffects(use, At.BeforeUseSkillCheck)
      expect(use.power).toBe(2 * use.skill.power)
      const random = vi.spyOn(restored, 'random').mockReturnValueOnce(0.99).mockReturnValueOnce(0.4)
      restored.applyEffects(cast(restored, 0), At.BeforeHit)
      expect(random).toHaveBeenCalledTimes(2)
      expect(
        restored.playerB.activePet.marks.some(
          m => m instanceof StatLevelMarkInstanceImpl && m.statType === 'spd' && m.level === -1,
        ),
      ).toBe(true)
      random.mockRestore()
    } finally {
      await restored.cleanup()
    }
  } finally {
    await host.cleanup()
  }
})
