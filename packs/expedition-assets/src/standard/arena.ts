import {
  type ContentPrototypeData,
  type TrustedEffectFactory,
  effectAuthoring as sdk,
  EffectTrigger,
} from '@arcadia-eternity/battle/engine'
import type { effectId } from '@arcadia-eternity/const'

export const disguise = 'expedition/arena/disguise'
export const growth = 'expedition/arena/growth'
export const sprout = 'expedition/arena/sprout'
export const arenaForms = [
  [disguise, 'pet_huanli', 'pet_zhikejji'],
  [growth, 'pet_kukejji', 'pet_zhikejji'],
  [sprout, 'pet_shugenshizhe', 'pet_xiaoshugen'],
] as const
const currentTurn = sdk.contexts.battle.select(battle => battle.currentTurn).first()
const effectIdFor = (id: string) => (id + '/transform') as effectId

export const arenaExtension = {
  effectIds: arenaForms.map(([id]) => effectIdFor(id)),
  extend(data: ContentPrototypeData): ContentPrototypeData {
    return {
      ...data,
      marks: [
        ...data.marks,
        ...arenaForms.map(([id]) => ({
          id,
          scope: 'pet' as const,
          config: { persistent: true, destroyable: false },
          effect: [effectIdFor(id)],
        })),
      ],
    }
  },
  effects(parent: TrustedEffectFactory): TrustedEffectFactory {
    return marks => {
      const inherited = parent(marks)
      const effects = new Map(inherited.effects)
      for (const [key, species, starter] of arenaForms) {
        const id = effectIdFor(key)
        if (!marks.has(key) || effects.has(id)) throw Error('Invalid arena transformation')
        effects.set(
          id,
          sdk.compileEffect<EffectTrigger.TurnEnd>({
            id,
            triggers: [EffectTrigger.TurnEnd],
            when: ctx => {
              const pet = ctx.read(sdk.targets.ownerPet.first())
              if (!pet?.isAlive || pet.base.id !== starter) return false
              return key === disguise ? pet.currentHp * 2 <= pet.stat.maxHp : ctx.read(currentTurn) === 2
            },
            apply: sdk.targets.ownerPet.apply(sdk.ops.transformPet(species)),
          }),
        )
      }
      return { ...inherited, effects }
    }
  },
}
