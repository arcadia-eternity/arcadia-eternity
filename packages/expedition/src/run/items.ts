import { z } from 'zod'
import {
  MarkInstanceImpl,
  ContextPhase,
  RegisteredActionContext,
  defineBattleAction,
  changeRage,
  RageContext,
  heal,
  HealContext,
  EffectTrigger,
  defineNativeEffect,
  defineMarkInstanceParams,
  type Player,
  type InitialMark,
  type MarkInstance,
} from '@arcadia-eternity/battle/engine'
import { BattleMessageType, type effectId, type PlayerMessage } from '@arcadia-eternity/const'
import type { HostCatalogExtension } from '@arcadia-eternity/battle/sandbox/effects'
import { capsule, medicineKey, type Capsule, type Run, type MedicineKey } from './state'
import { capsuleSupply } from './capture'
import { defineSkillGems, standardGems } from '../gems'

export const itemActionId = 'expedition/use-item'
const bag = 'expedition/item-bag'
const setup = 'expedition/bind-bag' as effectId
const target = z.string().max(21).prefault('')
const chance = z.number().min(0).max(1).prefault(0)
const spec = z.strictObject({ target, chance })
const open = 1,
  caught = 2
export const capsuleNames: Record<Capsule, string> = {
  regular: '普通精灵胶囊',
  great: '中级精灵胶囊',
  ultra: '高级精灵胶囊',
  rogue: '特级精灵胶囊',
  master: '无敌精灵胶囊',
}

interface Use {
  name: string
  detail: string
  allowed: (player: Player, permit: MarkInstance) => boolean
  use: (event: RegisteredActionContext, source: MarkInstance, permit: MarkInstance) => string
}
const medicineUses: Record<MedicineKey, Use> = {
  health: {
    name: '初级体力药剂',
    detail: '恢复出战精灵 20 点体力',
    allowed: p => p.activePet.currentHp < p.activePet.stat.maxHp,
    use(event, source) {
      heal(new HealContext(event, source, event.pet, 20))
      return '使用了初级体力药剂'
    },
  },
  rage: {
    name: '初级怒气药剂',
    detail: '恢复 10 点怒气',
    allowed: p => p.currentRage < p.maxRage,
    use(event) {
      changeRage(new RageContext(event, event.player, 'effect', 'add', 10))
      return '使用了初级怒气药剂'
    },
  },
}
function throwCapsule(key: Capsule): Use {
  return {
    name: capsuleNames[key],
    detail: capsuleSupply[key].multiplier === null ? '必定捕捉成功' : '捕捉倍率 × ' + capsuleSupply[key].multiplier,
    allowed(player, permit) {
      const enemy = player.battle!.getOpponent(player)
      return enemy.team.length === 1 && enemy.activePet.isAlive && enemy.activePet.id === permit.instanceParams?.target
    },
    use(event, _, permit) {
      const { battle, player } = event
      const rate = Number(permit.instanceParams?.chance)
      const multiplier = capsuleSupply[key].multiplier
      const enemy = battle.getOpponent(player).activePet
      // The configured base chance is the full-health chance. No extra roll for guaranteed captures.
      const probability =
        multiplier === null ? 1 : Math.min(1, rate * multiplier * (3 - (2 * enemy.currentHp) / enemy.stat.maxHp))
      if (probability < 1 && battle.random() >= probability) return '捕捉失败'
      permit.stack = caught
      battle.declareVictory(player)
      return '捕捉成功'
    },
  }
}
export type ItemKey = MedicineKey | Capsule
export const combatItems = [
  ...capsule.options.map(key => ({ key, group: 'capture' as const, ...throwCapsule(key) })),
  ...medicineKey.options.map(key => ({ key, group: 'medicine' as const, ...medicineUses[key] })),
].map(item => ({ ...item, mark: 'expedition/stock/' + item.key }))
const find = (p: Player, id: string) => p.marks.find(m => m.baseId === id && m.isActive && !m.isSuppressed)
function eligible(player: Player, key: string) {
  const item = combatItems.find(i => i.key === key)
  const permit = find(player, bag)
  const source = item && find(player, item.mark)
  if (
    item &&
    permit?.stack === open &&
    source &&
    source.stack > 0 &&
    player.activePet.isAlive &&
    item.allowed(player, permit)
  )
    return { item, source, permit }
}
class ItemPhase extends ContextPhase<RegisteredActionContext> {
  protected executeOperation() {
    const { event } = this
    if (event.player.activePet !== event.pet) return
    const use = eligible(event.player, event.choice.option)
    if (!use) return
    use.source.stack--
    const message = use.item.use(event, use.source, use.permit)
    event.battle.emitMessage(BattleMessageType.Info, { message })
  }
}
const itemAction = defineBattleAction({
  id: itemActionId,
  options: p => combatItems.filter(i => eligible(p, i.key)).map(i => i.key),
  prepare: (turn, player, choice) => new ItemPhase(new RegisteredActionContext(turn, player, choice, 10)),
})
export const battleGems = defineSkillGems(standardGems)
export const expeditionExtension: HostCatalogExtension = {
  revision: 'expedition.items.1',
  actions: [itemAction],
  extend(base) {
    const data = battleGems.extend(base)
    const config = { persistent: true, destroyable: false, keepOnSwitchOut: true }
    return {
      ...data,
      marks: [
        ...data.marks,
        { id: bag, scope: 'player', config: { ...config, maxStacks: caught }, effect: [setup] },
        ...combatItems.map(i => ({ id: i.mark, scope: 'player', config: { ...config, maxStacks: 99 } })),
      ],
    }
  },
  effects(parent) {
    return marks => {
      const original = battleGems.effects(parent)(marks)
      const effects = new Map(original.effects),
        parameters = new Map(original.parameters)
      const base = marks.get(bag)
      if (!base || effects.has(setup)) throw Error('Invalid inventory binding')
      const contract = defineMarkInstanceParams(base, spec, {
        target: { effectiveSchema: target, operations: [] },
        chance: { effectiveSchema: chance, operations: [] },
      })
      effects.set(
        setup,
        defineNativeEffect({
          id: setup,
          triggers: [EffectTrigger.OnMarkCreated],
          apply(ctx) {
            const { source, battle } = ctx
            if (!(source instanceof MarkInstanceImpl) || source.base !== base) throw Error('Invalid inventory source')
            const target = contract.read(battle.configSystem, source, 'target')
            const chance = contract.read(battle.configSystem, source, 'chance')
            if (!!chance !== !!target) throw Error('Invalid capture permit')
          },
        }),
      )
      parameters.set(setup, contract.parameters)
      return { effects, parameters }
    }
  },
}
export function itemOpening(run: Run, target: string, chance: number): InitialMark[] {
  return [
    { baseId: bag, stack: open, params: { target, chance } },
    ...combatItems.flatMap(i => {
      const count = i.group === 'capture' ? run.capsules[i.key] : run.medicines[i.key]
      return count ? [{ baseId: i.mark, stack: count }] : []
    }),
  ]
}
export function inventory(player: PlayerMessage) {
  const stack = (id: string) => player.marks?.find(m => m.baseId === id)?.stack ?? 0
  return {
    present: stack(bag) > 0,
    captured: stack(bag) === caught,
    count: (key: ItemKey) => stack('expedition/stock/' + key),
  }
}
export function reconcileItems(run: Run, player: PlayerMessage) {
  const current = inventory(player)
  if (!current.present) return { run, captured: false }
  const capsules = { ...run.capsules },
    medicines = { ...run.medicines }
  for (const item of combatItems) {
    const count = current.count(item.key)
    const initial = item.group === 'capture' ? capsules[item.key] : (medicines[item.key] ?? 0)
    if (!Number.isSafeInteger(count) || count < 0 || count > initial) throw Error('Invalid remaining inventory')
    if (item.group === 'capture') capsules[item.key] = count
    else if (initial) medicines[item.key] = count
  }
  return { run: { ...run, capsules, medicines }, captured: current.captured }
}
