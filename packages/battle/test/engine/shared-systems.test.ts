import { expect, it } from 'vitest'
import {
  AttributeSystem,
  ConfigSystem,
  ConfigModifier,
  ConfigModifierType,
  Modifier,
  EntityState,
  defineState,
  derived,
  Signal,
} from '../../systems'
import { AttributeSystem as BattleAttributes, Modifier as BattleModifier, DurationType } from '../../engine'
import { runScenario } from './scenario'

interface Scope {
  id: string
  parent?: Scope
}
const kills = defineState({ id: 'test:kills', type: 'number', default: 0 })

it('uses scoped parameters and entity-owned state to drive a skill without a battle', () => {
  const expedition: Scope = { id: 'run' }
  const pet: Scope = { id: 'pet', parent: expedition }
  const skill: Scope = { id: 'skill', parent: pet }
  const trait = { id: 'harvest', state: new EntityState() }
  const config = new ConfigSystem<Scope>(scope => scope.parent)
  config.registerTaggedConfig('gain', 1, ['growth'])
  config.set('gain', 2, pet)
  const removeRelic = config.addTaggedConfigModifierSingle(
    'growth',
    ConfigModifierType.delta,
    1,
    0,
    { id: 'relic' },
    expedition,
  )
  expect(config.get('gain', skill)).toBe(3)
  expect(config.getOwnConfig('gain', skill)).toBeUndefined()
  expect(config.get('gain', { id: 'skill' })).toBe(1)
  const stats = new AttributeSystem<{ power: number }>()
  stats.registerBaseAttribute('power', 80)
  const bonus = derived(() => trait.state.get(kills) * Number(config.get('gain', skill)))
  stats.addModifier('power', new Modifier('growth', bonus, 'delta', 0, trait))
  const powers: number[] = []
  const subscription = stats.getAttribute$('power').subscribe(value => powers.push(value))
  trait.state.set(kills, 1)
  trait.state.set(kills, 2)
  removeRelic()
  stats.removeModifiersFromSource(trait.id)
  trait.state.set(kills, 3)
  expect(powers).toEqual([80, 83, 86, 84, 80])
  expect(bonus.observerCount).toBe(0)
  config.releaseScope(pet)
  expect(config.get('gain', skill)).toBe(1)
  subscription.unsubscribe()
  stats.destroy()
  config.destroy()
})

it('follows the supplied scope hierarchy and detaches a source from every scope', () => {
  const parent: Scope = { id: 'first' }
  const alternate: Scope = { id: 'second' }
  const chosen = new Signal(parent)
  const child: Scope = {
    id: 'child',
    get parent() {
      return chosen.value
    },
  }
  const config = new ConfigSystem<Scope>(scope => scope.parent)
  config.registerConfig('price', 100)
  const source = { id: 'discount' }
  config.addConfigModifier('price', new ConfigModifier('tax', 10, ConfigModifierType.delta, 1, source))
  config.addScopedConfigModifier(
    'price',
    new ConfigModifier('sale', -50, ConfigModifierType.percent, 0, source),
    parent,
  )
  config.set('price', 80, alternate)
  const seen: unknown[] = []
  const stream = derived(() => config.get('price', child))
  const subscription = stream.subscribe(price => seen.push(price))
  chosen.next(alternate)
  config.removeModifiersFromSource(source.id)
  chosen.next(parent)
  expect(seen).toEqual([55, 90, 80, 100])
  subscription.unsubscribe()
  config.destroy()
  expect(chosen.observerCount).toBe(0)
})

it('keeps state local, validates declarations and restores scalars without sharing subscriptions', () => {
  const state = new EntityState()
  state.set(kills, 4)
  const restored = EntityState.restore(JSON.parse(JSON.stringify(state.snapshot())))
  restored.set(kills, 5)
  expect(state.get(kills)).toBe(4)
  expect(restored.get(kills)).toBe(5)
  expect(new EntityState().get(kills)).toBe(0)
  expect(() => restored.get({ ...kills })).toThrow(/definition/i)
  expect(() => restored.get(defineState({ ...kills, default: 1 }))).toThrow(/conflict/i)
  expect(() => restored.set(kills, NaN)).toThrow(/state/i)
  expect(() => EntityState.restore([{ ...kills, value: '4' }])).toThrow(/state/i)
  expect(() => EntityState.restore([...state.snapshot(), ...state.snapshot()])).toThrow(/state/i)
})

it('does not impose battle integer policies and tracks source activity', () => {
  const active = new Signal(true)
  const source = {
    id: 'charm',
    get isActive() {
      return active.value
    },
  }
  const stats = new AttributeSystem<{ power: number }>()
  stats.registerBaseAttribute('power', 81)
  stats.addModifier('power', new Modifier('bonus', 10, 'percent', 0, source))
  const seen: number[] = []
  stats.getAttribute$('power').subscribe(value => seen.push(value))
  active.next(false)
  expect(seen).toEqual([89.1, 81])
  stats.destroy()
  expect(active.observerCount).toBe(0)
})

it('does not reevaluate unrelated attributes on battle phase changes', async () => {
  const standalone = new AttributeSystem<{ power: number }>()
  const otherBattle = new BattleAttributes<{ power: number }>()
  let reads = 0
  const contribution = derived(() => {
    reads++
    return 3
  })
  standalone.registerBaseAttribute('power', 80)
  otherBattle.registerBaseAttribute('power', 80)
  standalone.addModifier('power', new Modifier('growth', contribution, 'delta'))
  otherBattle.addModifier('power', new BattleModifier(DurationType.binding, 'growth', contribution, 'delta', 0))
  standalone.getAttribute$('power').subscribe(() => {})
  otherBattle.getAttribute$('power').subscribe(() => {})
  try {
    reads = 0
    await runScenario(201)
    expect(reads).toBe(0)
  } finally {
    standalone.destroy()
    otherBattle.destroy()
  }
})
