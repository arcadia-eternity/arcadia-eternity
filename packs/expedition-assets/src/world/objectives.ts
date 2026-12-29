import { z } from 'zod'
import {
  effectAuthoring as sdk,
  EffectTrigger as At,
  Player,
  MarkInstanceImpl,
  defineNativeEffect,
  defineMarkInstanceParams,
  type ContentPrototypeData,
  type TrustedEffectFactory,
} from '@arcadia-eternity/battle/engine'
import { stageDelta } from '@arcadia-eternity/battle/authoring'
import type { effectId } from '@arcadia-eternity/const'
import { thunderDuel, thunderEffectId, thunderEffect } from '../standard/thunderDuel'
import { objectiveSchema } from './objectiveSchema'

export const objectiveMark = 'expedition/commission'
export const objectiveEffectId = 'expedition/resolve-commission' as effectId
export const tailwindMark = 'expedition/tailwind'
export const tailwindEffectId = 'expedition/tailwind-speed' as effectId
const encoded = z.string().max(2048).prefault('')
const schema = z.strictObject({ objective: encoded })
// Escort is confined to a standalone event battle. Ordinary protection
// contracts are still evaluated for rewards after the battle.
const battleObjective = z.union([
  objectiveSchema,
  z.strictObject({ kind: z.literal('support'), member: z.nanoid() }),
  z.strictObject({ kind: z.literal('escort'), member: z.nanoid(), turns: z.int().min(1).max(100).optional() }),
])

export function escortOpening(member: string, turns?: number, role?: 'support') {
  if (role === 'support')
    return { baseId: objectiveMark, params: { objective: JSON.stringify({ kind: role, member }) } }
  return { baseId: objectiveMark, params: { objective: JSON.stringify({ kind: 'escort', member, turns }) } }
}

export function extendObjectives(data: ContentPrototypeData): ContentPrototypeData {
  const config = { persistent: true, destroyable: false, keepOnSwitchOut: true }
  return {
    ...data,
    marks: [
      ...data.marks,
      { id: objectiveMark, scope: 'player', config, effect: [objectiveEffectId] },
      {
        id: thunderDuel,
        scope: 'pet',
        config: { ...config, stackable: true, maxStacks: 3 },
        effect: [thunderEffectId],
      },
      { id: tailwindMark, scope: 'pet', config, effect: [tailwindEffectId] },
    ],
  }
}

// Resolve at the native turn or confirmed knockout boundary, before any replacement prompt.
export function objectiveEffects(parent: TrustedEffectFactory): TrustedEffectFactory {
  return marks => {
    const inherited = parent(marks)
    const effects = new Map(inherited.effects),
      parameters = new Map(inherited.parameters)
    const base = marks.get(objectiveMark)
    if (!base || effects.has(objectiveEffectId) || effects.has(tailwindEffectId) || effects.has(thunderEffectId))
      throw Error('Invalid mission catalog')
    const params = defineMarkInstanceParams(base, schema, { objective: { effectiveSchema: encoded, operations: [] } })
    parameters.set(objectiveEffectId, params.parameters)
    effects.set(
      objectiveEffectId,
      defineNativeEffect({
        id: objectiveEffectId,
        triggers: [At.TurnEnd, At.OnDefeat],
        priority: -1000,
        apply(ctx) {
          const { source, battle } = ctx
          if (!(source instanceof MarkInstanceImpl) || !(source.owner instanceof Player))
            throw Error('Invalid objective holder')
          const player = source.owner
          const other = battle.getOpponent(player)
          const condition = battleObjective.parse(JSON.parse(params.read(battle.configSystem, source, 'objective')))
          if (ctx.trigger === At.OnDefeat) {
            if (
              (condition.kind === 'escort' || condition.kind === 'support') &&
              ((condition.kind === 'escort' && ctx.parent.target.id === condition.member) ||
                !player.team.some(p => p.id !== condition.member && p.isAlive))
            )
              battle.declareVictory(other)
            return
          }
          if (condition.kind !== 'retreat' && condition.kind !== 'escort') return
          if (!condition.turns || battle.currentTurn < condition.turns) return
          if (condition.kind === 'escort' && !player.team.some(p => p.id === condition.member && p.isAlive)) return
          if (player.team.some(p => p.isAlive) && other.team.some(p => p.isAlive)) battle.declareVictory(player)
        },
      }),
    )
    effects.set(
      tailwindEffectId,
      sdk.compileEffect<At.OnMarkCreated>({
        id: tailwindEffectId,
        triggers: [At.OnMarkCreated],
        apply: sdk.targets.ownerPet.apply(sdk.ops.changeStatStage('spe', stageDelta(1))),
      }),
    )
    effects.set(thunderEffectId, thunderEffect)
    return { effects, parameters }
  }
}
