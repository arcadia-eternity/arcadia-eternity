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
  type InitialMark,
} from '@arcadia-eternity/battle/engine'
import { stageDelta } from '@arcadia-eternity/battle/authoring'
import type { effectId } from '@arcadia-eternity/const'
import { stage } from './contractSchema'
import { due } from './contracts'
import type { Run } from '../run/state'

export const objectiveMark = 'expedition/commission'
export const objectiveEffectId = 'expedition/resolve-commission' as effectId
export const tailwindMark = 'expedition/tailwind'
export const tailwindEffectId = 'expedition/tailwind-speed' as effectId
const encoded = z.string().max(2048).prefault('')
const schema = z.strictObject({ objective: encoded })

export function objectiveOpening(run: Run): InitialMark[] {
  const objective = due(run)?.objective
  return objective && objective.kind !== 'elements'
    ? [{ baseId: objectiveMark, params: { objective: JSON.stringify(objective) } }]
    : []
}

export function extendObjectives(data: ContentPrototypeData): ContentPrototypeData {
  const config = { persistent: true, destroyable: false, keepOnSwitchOut: true }
  return {
    ...data,
    marks: [
      ...data.marks,
      { id: objectiveMark, scope: 'player', config, effect: [objectiveEffectId] },
      { id: tailwindMark, scope: 'pet', config, effect: [tailwindEffectId] },
    ],
  }
}

// The turn counter and the protected identity are part of the native battle
// snapshot. There is no second turn clock or asynchronous victory callback.
export function objectiveEffects(parent: TrustedEffectFactory): TrustedEffectFactory {
  return marks => {
    const inherited = parent(marks)
    const effects = new Map(inherited.effects),
      parameters = new Map(inherited.parameters)
    const base = marks.get(objectiveMark)
    if (!base || effects.has(objectiveEffectId) || effects.has(tailwindEffectId)) throw Error('Invalid mission catalog')
    const params = defineMarkInstanceParams(base, schema, { objective: { effectiveSchema: encoded, operations: [] } })
    parameters.set(objectiveEffectId, params.parameters)
    effects.set(
      objectiveEffectId,
      defineNativeEffect({
        id: objectiveEffectId,
        triggers: [At.OnDefeat, At.TurnEnd],
        priority: -1000,
        apply(ctx) {
          const { source, battle } = ctx
          if (!(source instanceof MarkInstanceImpl) || !(source.owner instanceof Player))
            throw Error('Invalid objective holder')
          const player = source.owner
          const other = battle.getOpponent(player)
          const condition = stage.shape.objective
            .unwrap()
            .parse(JSON.parse(params.read(battle.configSystem, source, 'objective')))
          if (ctx.trigger === At.OnDefeat) {
            if (condition.kind === 'protect' && ctx.parent.target.id === condition.member) battle.declareVictory(other)
            return
          }
          if (!player.team.some(p => p.isAlive) || !other.team.some(p => p.isAlive)) return
          if ('turns' in condition && battle.currentTurn >= condition.turns)
            battle.declareVictory(condition.kind === 'limit' ? other : player)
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
    return { effects, parameters }
  }
}
