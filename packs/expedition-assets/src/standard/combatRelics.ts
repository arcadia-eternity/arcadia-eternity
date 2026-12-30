import {
  addStatStage,
  reapplyStatStage,
  notifyHeal,
  changeRage,
  RageContext,
  DurationType,
  EffectTrigger as At,
  MarkInstanceImpl,
  Modifier,
  Pet,
  SkillInstance,
  SwitchPetContext,
  TurnContext,
  UseSkillContext,
  defineMarkInstanceParams,
  defineNativeEffect,
  type ContentPrototypeData,
  heal,
  HealContext,
  type InitialMark,
  type TrustedEffectFactory,
} from '@arcadia-eternity/battle/engine'
import { Category, StatTypeWithoutHp, type effectId } from '@arcadia-eternity/const'
import { z } from 'zod'
import type { Benefits } from '../../../../packages/expedition/src/rewards/catalog'
import type { Member } from '../../../../packages/expedition/src/run/state'
import { gemMark } from '../gems'
import { installStarModifiers } from './probability'

export const relicMark = 'expedition/combat-relics'
const effect = 'expedition/resolve-relics' as effectId
const points = z.int().min(0).max(100).prefault(0)
const ratio = z.number().positive().max(1).prefault(1)
const params = z.strictObject({
  relayStages: points,
  statusRefund: points,
  lastFlame: points,
  firstPriority: points,
  knockout: points,
  revive: points,
  rageDiscount: points,
  genesis: points,
  hpPercent: points,
  flatHp: points,
  ratio,
  healPercent: points,
  firstSwitchHeal: points,
  switchRefund: points,
  shieldPercent: points,
  starChance: points,
})

// Carry the original ratio, not the rounded opening HP. All values are captured
// before sending a fight to the worker. No profile or Run is needed on restore.
export function relicOpening(member: Member, benefits: Benefits): InitialMark[] {
  const { flatHp, healPercent, firstSwitchHeal, switchRefund, shieldPercent, starChance } = benefits
  const hpPercent = member.emblem ? benefits.emblemHp : 0
  const powers = {
    relayStages: Number(!!benefits.relayStages),
    statusRefund: Number(!!benefits.statusRefund),
    lastFlame: Number(!!benefits.lastFlame),
    firstPriority: Number(!!benefits.firstPriority),
    knockout: Number(!!benefits.knockout),
    revive: Number(!!benefits.revive),
    rageDiscount: Number(!!benefits.rageDiscount),
    genesis: Number(!!benefits.genesis),
  }
  if (!(
    Object.values(powers).some(Boolean) ||
    hpPercent ||
    flatHp ||
    healPercent ||
    firstSwitchHeal ||
    switchRefund ||
    shieldPercent ||
    starChance
  ))
    return []
  return [
    {
      baseId: relicMark,
      params: params.parse({
        ...powers,
        hpPercent,
        flatHp,
        ratio: member.hp,
        healPercent,
        firstSwitchHeal,
        switchRefund,
        shieldPercent,
        starChance,
      }),
    },
  ]
}

// Drain is authored by the persistent gem mark as part of a cast. Regeneration
// uses the same source on TurnEnd and must receive no medical bonus.
function skillHealing(heal: HealContext) {
  if (heal.source.owner !== heal.target) return false
  if (heal.source instanceof SkillInstance) return true
  return heal.source.baseId === gemMark && heal.parent.parent instanceof UseSkillContext
}

// Each bit of stack - 1 records a one-shot effect.
const used = { pollen: 1, relay: 2, status: 4, attack: 8, entry: 16, defeat: 32 }
function spent(mark: { stack: number }, flag: number) {
  return !!((mark.stack - 1) & flag)
}
function teamSpent(pet: Pet, flag: number) {
  return pet.owner?.team.some(m => m.marks.some(mark => mark.baseId === relicMark && spent(mark, flag)))
}

function extend(data: ContentPrototypeData): ContentPrototypeData {
  return {
    ...data,
    marks: [
      ...data.marks,
      {
        id: relicMark,
        scope: 'pet',
        config: { defaultStacks: 1, maxStacks: 64, persistent: true, destroyable: false, keepOnSwitchOut: true },
        effect: [effect],
      },
    ],
  }
}

function effects(parent: TrustedEffectFactory): TrustedEffectFactory {
  return marks => {
    const original = parent(marks)
    const effects = new Map(original.effects)
    const parameters = new Map(original.parameters)
    const base = marks.get(relicMark)
    if (!base || effects.has(effect) || parameters.has(effect)) throw Error('Invalid combat relic binding')
    const slot = { effectiveSchema: points, operations: [] } as const
    const contract = defineMarkInstanceParams(base, params, {
      relayStages: slot,
      statusRefund: slot,
      lastFlame: slot,
      firstPriority: slot,
      knockout: slot,
      revive: slot,
      rageDiscount: slot,
      genesis: slot,
      hpPercent: slot,
      flatHp: slot,
      ratio: { effectiveSchema: ratio, operations: [] },
      healPercent: slot,
      firstSwitchHeal: slot,
      switchRefund: slot,
      shieldPercent: slot,
      starChance: slot,
    })
    parameters.set(effect, contract.parameters)
    effects.set(
      effect,
      defineNativeEffect({
        id: effect,
        triggers: [
          At.OnBattleStart,
          At.OnOwnerSwitchOut,
          At.OnDefeat,
          At.BeforeSort,
          At.AfterUseSkillCheck,
          At.OnRageLoss,
          At.OnOwnerSwitchIn,
          At.OnMarkCreated,
          At.OnBeforeHeal,
          At.OnBeforeAddMark,
          At.BeforeRageLoss,
        ],
        when(ctx) {
          const { source } = ctx
          if (!(source instanceof MarkInstanceImpl) || !(source.owner instanceof Pet)) return false
          const pet = source.owner
          const values = source.instanceParams
          switch (ctx.trigger) {
            case At.OnBattleStart:
              return !!values?.genesis && pet.isActive() && !spent(source, used.entry)
            case At.OnOwnerSwitchOut:
              return !!values?.relayStages && ctx.parent.parent instanceof TurnContext && !teamSpent(pet, used.relay)
            case At.OnOwnerSwitchIn:
              return (
                ctx.parent.switchInPet === pet &&
                ((!!values?.genesis && !spent(source, used.entry)) ||
                  (!!values?.firstSwitchHeal &&
                    ctx.parent.parent instanceof TurnContext &&
                    !teamSpent(pet, used.pollen)))
              )
            case At.OnDefeat:
              return (
                (ctx.parent.target === pet &&
                  !!(values?.revive || values?.lastFlame) &&
                  !teamSpent(pet, used.defeat)) ||
                (!!values?.knockout &&
                  ctx.parent.killer === pet &&
                  ctx.parent.target.owner !== pet.owner &&
                  pet.isAlive)
              )
            case At.BeforeSort:
            case At.AfterUseSkillCheck:
              return (
                !!values?.firstPriority &&
                ctx.parent.pet === pet &&
                ctx.parent.category !== Category.Status &&
                !ctx.parent.triggered &&
                !spent(source, used.attack)
              )
            case At.OnRageLoss:
              return (
                !!values?.statusRefund &&
                ctx.parent.reason === 'skill' &&
                ctx.parent.parent instanceof UseSkillContext &&
                ctx.parent.parent.pet === pet &&
                ctx.parent.parent.category === Category.Status &&
                !spent(source, used.status)
              )
            case At.OnMarkCreated:
              return !!(values?.hpPercent || values?.flatHp || values?.starChance || values?.rageDiscount)
            case At.OnBeforeHeal:
              return !!values?.healPercent && ctx.parent.target === pet && skillHealing(ctx.parent)
            case At.OnBeforeAddMark:
              return (
                !!values?.shieldPercent &&
                ctx.parent.target === pet &&
                (ctx.parent.config?.isShield ?? ctx.parent.baseMark.config.isShield) === true
              )
            case At.BeforeRageLoss:
              return (
                !!values?.switchRefund &&
                ctx.parent.target.activePet === pet &&
                ctx.parent.reason === 'switch' &&
                ctx.parent.parent instanceof SwitchPetContext &&
                ctx.parent.parent.parent instanceof TurnContext
              )
          }
        },
        apply(ctx) {
          const { source, battle } = ctx
          if (!(source instanceof MarkInstanceImpl) || !(source.owner instanceof Pet))
            throw Error('Missing relic owner')
          const pet = source.owner
          const read = (key: keyof z.infer<typeof params>) => contract.read(battle.configSystem, source, key)
          switch (ctx.trigger) {
            case At.OnOwnerSwitchOut:
              source.stack += used.relay
              for (const stage of pet.getClearableStatStageMarks()) reapplyStatStage(ctx, ctx.parent.switchInPet, stage)
              return
            case At.OnBattleStart:
            case At.OnOwnerSwitchIn:
              if (
                ctx.trigger === At.OnOwnerSwitchIn &&
                read('firstSwitchHeal') &&
                ctx.parent.parent instanceof TurnContext &&
                !teamSpent(pet, used.pollen)
              ) {
                source.stack += used.pollen
                heal(new HealContext(ctx, source, pet, Math.floor((pet.stat.maxHp * read('firstSwitchHeal')) / 100)))
              }
              if (read('genesis') && !spent(source, used.entry)) {
                source.stack += used.entry
                const stats = Object.values(StatTypeWithoutHp)
                for (let i = 0; i < 2; i++) {
                  const [stat] = stats.splice(Math.floor(battle.random() * stats.length), 1)
                  addStatStage(ctx, pet, stat, 1)
                }
              }
              return
            case At.BeforeSort:
              ctx.parent.priority++
              return
            case At.AfterUseSkillCheck:
              source.stack += used.attack
              return
            case At.OnRageLoss:
              source.stack += used.status
              if (ctx.parent.rageSpent)
                changeRage(new RageContext(ctx, ctx.parent.target, 'effect', 'add', ctx.parent.rageSpent))
              return
            case At.OnDefeat: {
              const side = pet.owner
              if (!side) return
              if (ctx.parent.target !== pet) {
                changeRage(new RageContext(ctx, side, 'effect', 'add', 25))
                heal(new HealContext(ctx, source, pet, Math.floor(pet.stat.maxHp * 0.15)))
                return
              }
              source.stack += used.defeat
              // Normal heal rejects reserves and fainted pets. Commit these explicit recoveries, then publish them.
              for (const member of side.team) {
                const revive = member === pet
                if (revive ? !read('revive') || member.isAlive : !read('lastFlame') || !member.isAlive) continue
                const before = member.currentHp
                const amount = Math.max(1, Math.floor(member.stat.maxHp * (revive ? 0.5 : 0.3)))
                if (revive) member.isAlive = true
                member.currentHp = Math.min(member.stat.maxHp, before + amount)
                notifyHeal(new HealContext(ctx, source, member, amount), battle, before, member.currentHp)
              }
              return
            }
            case At.OnMarkCreated: {
              if (read('rageDiscount')) {
                for (const skill of pet.skills) {
                  const discount = Math.floor(skill.rage / 4)
                  if (discount)
                    skill.attributeSystem.addModifier(
                      'rage',
                      new Modifier(DurationType.binding, source.id + '-' + skill.id, -discount, 'delta', 0, source),
                    )
                }
              }
              const hpPercent = read('hpPercent')
              const flatHp = read('flatHp')
              if (hpPercent)
                pet.attributeSystem.addModifier(
                  'maxHp',
                  new Modifier(DurationType.binding, source.id, hpPercent, 'percent', 0, source),
                )
              // Apply the fixed bonus after the emblem multiplier.
              if (flatHp)
                pet.attributeSystem.addModifier(
                  'maxHp',
                  new Modifier(DurationType.binding, source.id + '-flat-hp', flatHp, 'delta', -1, source),
                )
              if (hpPercent || flatHp) pet.currentHp = Math.max(1, Math.round(pet.stat.maxHp * read('ratio')))
              const chance = read('starChance')
              if (chance) installStarModifiers(ctx, pet, source, chance)
              return
            }
            case At.OnBeforeHeal:
              ctx.parent.addModified(read('healPercent'), 0)
              return
            case At.OnBeforeAddMark: {
              const shield = ctx.parent
              const percent = 100 + read('shieldPercent')
              const boost = (value: number) => Math.floor((value * percent) / 100)
              const stack = boost(shield.stack)
              if (stack === shield.stack) return
              // Recasts use the first instance's cap, even when a later cast grants a stronger shield.
              if (shield.config?.stackable ?? shield.baseMark.config.stackable) {
                const limit = shield.config?.maxStacks ?? shield.baseMark.config.maxStacks
                shield.setMaxStack(Math.min(Number.MAX_SAFE_INTEGER, boost(limit)))
              }
              shield.setStack(stack)
              return
            }
            case At.BeforeRageLoss:
              ctx.parent.addModified(-read('switchRefund'), 0)
          }
        },
      }),
    )
    return { ...original, effects, parameters }
  }
}

export const combatRelics = { extend, effects, effectIds: [effect] }
