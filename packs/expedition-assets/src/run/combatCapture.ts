import { z } from 'zod'
import {
  MarkInstanceImpl,
  ContextPhase,
  RegisteredActionContext,
  defineBattleAction,
  EffectTrigger,
  defineNativeEffect,
  defineMarkInstanceParams,
  type Player,
  type InitialMark,
} from '@arcadia-eternity/battle/engine'
import { BattleMessageType, type effectId, type PlayerMessage } from '@arcadia-eternity/const'
import type { HostCatalogExtension } from '@arcadia-eternity/battle/sandbox/effects'
import type { Run } from '../../../../packages/expedition/src/run/state'
import { capsule, capsuleSupply, type Capsule } from './capsules'

export const captureActionId = 'expedition/throw-capsule'
const bag = 'expedition/capture-permit'
const setup = 'expedition/bind-capture' as effectId
// Keep the existing scalar mark slot for snapshots. Nano IDs never contain commas.
const target = z.string().max(43).prefault('')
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

export const capsuleChoices = capsule.options.map(key => ({
  key,
  name: capsuleNames[key],
  mark: 'expedition/stock/' + key,
  detail: capsuleSupply[key].multiplier === null ? '必定捕捉成功' : '捕捉倍率 × ' + capsuleSupply[key].multiplier,
}))

const find = (p: Player, id: string) => p.marks.find(m => m.baseId === id && m.isActive && !m.isSuppressed)
function eligible(player: Player, key: string) {
  const item = capsuleChoices.find(i => i.key === key)
  const permit = find(player, bag)
  const source = item && find(player, item.mark)
  if (!item || permit?.stack !== open || !source || source.stack <= 0 || !player.activePet.isAlive) return
  const enemy = player.battle!.getOpponent(player)
  const target = enemy.activePet
  if (!target.isAlive || enemy.team.some(pet => pet !== target && pet.isAlive)) return
  if (!String(permit.instanceParams?.target).split(',').includes(target.id)) return
  return { item, source, permit, target }
}

class ThrowCapsulePhase extends ContextPhase<RegisteredActionContext> {
  protected executeOperation() {
    const { player, pet, choice, battle } = this.event
    if (player.activePet !== pet) return
    const use = eligible(player, choice.option)
    if (!use) return
    const { item, source, permit, target } = use
    source.stack--
    const rate = Number(permit.instanceParams?.chance)
    const multiplier = capsuleSupply[item.key].multiplier
    // Provisional curve. Guaranteed throws consume no battle RNG.
    const probability =
      multiplier === null ? 1 : Math.min(1, rate * multiplier * (3 - (2 * target.currentHp) / target.stat.maxHp))
    if (probability < 1 && battle.random() >= probability) {
      battle.emitMessage(BattleMessageType.Info, { message: '捕捉失败' })
      return
    }
    permit.stack = caught
    battle.emitMessage(BattleMessageType.Info, { message: '捕捉成功' })
    battle.declareVictory(player)
  }
}
const captureAction = defineBattleAction({
  id: captureActionId,
  doubles: 'team',
  options: p => capsuleChoices.filter(i => eligible(p, i.key)).map(i => i.key),
  prepare: (turn, player, choice) => new ThrowCapsulePhase(new RegisteredActionContext(turn, player, choice, 10)),
})
export const captureExtension: Omit<HostCatalogExtension, 'revision'> & { effectIds: readonly string[] } = {
  effectIds: [setup],
  actions: [captureAction],
  extend(data) {
    const config = { persistent: true, destroyable: false, keepOnSwitchOut: true }
    return {
      ...data,
      marks: [
        ...data.marks,
        { id: bag, scope: 'player', config: { ...config, maxStacks: caught }, effect: [setup] },
        ...capsuleChoices.map(i => ({ id: i.mark, scope: 'player', config: { ...config, maxStacks: 99 } })),
      ],
    }
  },
  effects(parent) {
    return marks => {
      const original = parent(marks)
      const effects = new Map(original.effects),
        parameters = new Map(original.parameters)
      const base = marks.get(bag)
      if (!base || effects.has(setup) || parameters.has(setup)) throw Error('Invalid inventory binding')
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
export function captureOpening(run: Run, targets: readonly string[], chance: number): InitialMark[] {
  return [
    { baseId: bag, stack: open, params: { target: targets.join(','), chance } },
    ...capsuleChoices.flatMap(i => {
      const count = run.capsules[i.key]
      return count ? [{ baseId: i.mark, stack: count }] : []
    }),
  ]
}
export function inventory(player: PlayerMessage) {
  const stack = (id: string) => player.marks?.find(m => m.baseId === id)?.stack ?? 0
  return {
    present: stack(bag) > 0,
    captured: stack(bag) === caught,
    count: (key: Capsule) => stack('expedition/stock/' + key),
  }
}
export function reconcileCapsules(run: Run, player: PlayerMessage) {
  const current = inventory(player)
  if (!current.present) return { run, captured: false }
  const capsules = { ...run.capsules }
  for (const item of capsuleChoices) {
    const count = current.count(item.key)
    const initial = capsules[item.key]
    if (!Number.isSafeInteger(count) || count < 0 || count > initial) throw Error('Invalid remaining inventory')
    capsules[item.key] = count
  }
  return { run: { ...run, capsules }, captured: current.captured }
}
