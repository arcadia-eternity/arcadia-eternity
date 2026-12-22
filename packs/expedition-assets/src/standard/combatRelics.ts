import {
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
import type { effectId } from '@arcadia-eternity/const'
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
  hpPercent: points,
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
  const { healPercent, firstSwitchHeal, switchRefund, shieldPercent, starChance } = benefits
  const hpPercent = member.emblem ? benefits.emblemHp : benefits.bareHp
  if (!(hpPercent || healPercent || firstSwitchHeal || switchRefund || shieldPercent || starChance)) return []
  return [
    {
      baseId: relicMark,
      params: params.parse({
        hpPercent,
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

function extend(data: ContentPrototypeData): ContentPrototypeData {
  return {
    ...data,
    marks: [
      ...data.marks,
      {
        id: relicMark,
        scope: 'pet',
        config: { defaultStacks: 1, maxStacks: 2, persistent: true, destroyable: false, keepOnSwitchOut: true },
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
      hpPercent: slot,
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
        triggers: [At.OnOwnerSwitchIn, At.OnMarkCreated, At.OnBeforeHeal, At.OnBeforeAddMark, At.BeforeRageLoss],
        when(ctx) {
          const { source } = ctx
          if (!(source instanceof MarkInstanceImpl) || !(source.owner instanceof Pet)) return false
          const pet = source.owner
          const values = source.instanceParams
          switch (ctx.trigger) {
            case At.OnOwnerSwitchIn:
              return (
                !!values?.firstSwitchHeal &&
                ctx.parent.parent instanceof TurnContext &&
                ctx.parent.switchInPet === pet &&
                !ctx.parent.origin.team.some(m => m.marks.some(mark => mark.baseId === relicMark && mark.stack === 2))
              )
            case At.OnMarkCreated:
              return !!(values?.hpPercent || values?.starChance)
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
            case At.OnOwnerSwitchIn:
              // Remember the team's first voluntary switch in the battle snapshot, even at full HP.
              source.stack = 2
              heal(new HealContext(ctx, source, pet, Math.floor((pet.stat.maxHp * read('firstSwitchHeal')) / 100)))
              return
            case At.OnMarkCreated: {
              const hp = read('hpPercent')
              if (hp) {
                pet.attributeSystem.addModifier(
                  'maxHp',
                  new Modifier(DurationType.binding, source.id, hp, 'percent', 0, source),
                )
                pet.currentHp = Math.max(1, Math.round(pet.stat.maxHp * read('ratio')))
              }
              const chance = read('starChance')
              if (chance) installStarModifiers(ctx, pet, source, chance)
              return
            }
            case At.OnBeforeHeal:
              ctx.parent.addModified(read('healPercent'), 0)
              return
            case At.OnBeforeAddMark:
              ctx.parent.setStack(Math.floor((ctx.parent.stack * (100 + read('shieldPercent'))) / 100))
              return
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
