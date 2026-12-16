import {
  AttributeSystem,
  ConfigSystem,
  ConfigModifier,
  ConfigModifierType,
  EntityState,
  defineState,
  Modifier,
} from '../../systems'

interface SkillStats {
  power: number
  learned: boolean
}
interface Trait {
  id: string
  stacks: number
}
interface Member {
  memberId: string
}

export function checkSystems(
  stats: AttributeSystem<SkillStats, Trait>,
  config: ConfigSystem<Member, Trait>,
  trait: Trait,
  member: Member,
) {
  const state = new EntityState()
  const kills = defineState({ id: 'test:kills', type: 'number', default: 0 })
  state.set(kills, stats.getCurrentValue('power'))
  stats.addModifier('learned', new Modifier('unlock', true, 'override', 0, trait))
  stats.addModifier('power', new Modifier('grow', state.get(kills), 'delta', 0, trait))
  config.addScopedConfigModifier('gain', new ConfigModifier('growth', 1, ConfigModifierType.delta, 0, trait), member)
  // @ts-expect-error State values follow the declaration.
  state.set(kills, '4')
  // @ts-expect-error Only declared attributes may be read.
  stats.getCurrentValue('cost')
  // @ts-expect-error A boolean attribute cannot receive a numerical adjustment.
  stats.addModifier('learned', new Modifier('invalid', true, 'delta', 0, trait))
  // @ts-expect-error The source must be a trait.
  stats.addModifier('power', new Modifier('invalid', 1, 'delta', 0, { id: 'unknown' }))
  // @ts-expect-error A trait cannot replace a member scope.
  config.get('gain', trait)
}
