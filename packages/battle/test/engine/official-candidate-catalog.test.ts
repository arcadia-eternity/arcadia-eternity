import {
  removeMark,
  BaseMark,
  ConfigDurationType,
  ConfigModifier,
  ConfigModifierType,
  ConfigSystem,
  createContentCatalog,
  effectAuthoring,
  EffectContext,
  EffectTrigger,
  parameterAddress,
  RemoveMarkContext,
  TurnContext,
  setGlobalLogger,
  type baseMarkId,
} from '@arcadia-eternity/battle/engine'
import { createCatalog, createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import { beforeAll, expect, it } from 'vitest'
import { makeScenario } from './scenario'
import { loadBaseMetadata, loadBasePrototypeData } from './base-metadata'

beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
function marks(): Map<string, BaseMark> {
  const metadata = loadBaseMetadata('marks').map(raw => ({ ...(raw as object), effect: [] }))
  const catalog = createContentCatalog({ marks: metadata, skills: [], species: [] }, 'candidate-dependencies')
  return new Map(catalog.marks.map(mark => [mark.id, mark]))
}
it('uses the caller-provided amplification prototype when the supplied shield is destroyed', async () => {
  const dependencies = marks()
  const candidates = createCatalog(dependencies)
  const { battle, a } = makeScenario()
  try {
    const source = dependencies.get('mark_shuiwenpingzhang')!.createInstance()
    source.setOwner(a.activePet, battle.emitter)
    a.activePet.marks.push(source)
    const id = 'effect_mark_onDestroy_add_mark_shanghaizengjia'
    candidates.parameters.get(id)!.install(battle.configSystem)
    source.effects.push(candidates.effects.get(id)!)
    const parent = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, a.activePet.skills[0])
    removeMark(new RemoveMarkContext(parent, source))
    const amplification = a.activePet.marks.find(mark => mark.baseId === 'mark_shanghaizengjia')
    expect(amplification?.base).toBe(dependencies.get('mark_shanghaizengjia'))
    expect(amplification?.stack).toBe(100)
  } finally {
    await battle.cleanup()
  }
})
it('rejects missing and mismatched dependencies before publishing a directory', () => {
  const dependencies = marks()
  dependencies.delete('mark_shuiwenpingzhang')
  expect(() => createCatalog(dependencies)).toThrow()
  dependencies.set('mark_shuiwenpingzhang', new BaseMark('fixture/wrong' as baseMarkId, []))
  expect(() => createCatalog(dependencies)).toThrow()
})
it('honors advertised percentage operations across the base pack and restores each default', () => {
  const content = createOfficialContent(loadBasePrototypeData(), 'parameter-operations')
  const config = ConfigSystem.createInstance()
  const installed = new Set<string>()
  const checked = new Set<string>()
  try {
    for (const source of [...content.skills, ...content.marks]) {
      for (const entry of effectAuthoring.parametersOf(source)) {
        const { effectId, address, defaultValue, operations } = entry
        if (checked.has(address)) continue
        checked.add(address)
        const catalog = content.parametersFor(effectId)!
        if (!installed.has(effectId)) {
          catalog.install(config)
          installed.add(effectId)
        }
        expect(catalog.read(config, address), address).toBe(defaultValue)
        if (!operations.includes(ConfigModifierType.percent)) continue
        for (const percent of [50, -100]) {
          const modifier = new ConfigModifier(
            ConfigDurationType.binding,
            address,
            percent,
            ConfigModifierType.percent,
            0,
          )
          const release = catalog.modify(config, address, modifier)
          expect(Number.isFinite(catalog.read(config, address)), address).toBe(true)
          release()
          expect(catalog.read(config, address), address).toBe(defaultValue)
        }
      }
    }
    expect(checked.size).toBeGreaterThan(0)
  } finally {
    config.destroy()
  }
})

it('installs all distinct parameter catalogs without address conflicts and keeps worlds isolated', () => {
  const result = createCatalog(marks())
  const first = ConfigSystem.createInstance()
  const second = ConfigSystem.createInstance()
  try {
    for (const catalog of new Set(result.parameters.values())) {
      catalog.install(first)
      catalog.install(second)
    }
    const shield = result.parameters.get('effect_skill_add_mark_shuiwenpingzhang')!
    const alias = 'effect_skill_add_mark_shuiwenpingzhang.multiply_value'
    shield.set(first, alias, 1.5)
    expect(shield.read(first, alias)).toBe(1.5)
    expect(shield.read(second, alias)).toBe(1)
    for (const [id, name, amount] of [
      ['effect_ability_heal_self_15_hp_after_non_status_hit', 'heal', 15],
      ['effect_emblem_guangming_heal_20_per_turn', 'heal', 20],
      ['effect_mark_add_rage_5_per_turn', 'rageGain', 5],
    ] as const) {
      const catalog = result.parameters.get(id)!
      const address = parameterAddress(id, 'parameters', name)
      expect(catalog.read(first, address)).toBe(amount)
      catalog.set(first, address, amount + 1)
      expect(catalog.read(first, address)).toBe(amount + 1)
      expect(catalog.read(second, address)).toBe(amount)
    }
  } finally {
    first.destroy()
    second.destroy()
  }
})
