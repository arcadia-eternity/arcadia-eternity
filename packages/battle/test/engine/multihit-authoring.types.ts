import { contexts, ops, selectFrom, values, type RolledHitCount } from '@arcadia-eternity/battle/authoring'
import {
  BaseSkill,
  Category,
  Element,
  GameRng,
  SkillInstance,
  type BattleRng,
  type UseSkillContext,
  type baseSkillId,
} from '@arcadia-eternity/battle/engine'

export function checkMultihitAuthoring(
  id: baseSkillId,
  use: UseSkillContext,
  wide: number,
  wideRange: [number, number],
  mixed: 2 | 2.5,
) {
  const rng: BattleRng = new GameRng(0)
  const rolled = rng.nextInt(-2, 5)
  const args = [id, Category.Physical, Element.Normal, 40, 100, 0, 0, undefined] as const
  const base = new BaseSkill(...args, 0)
  new BaseSkill(...args, [1_501, -200])
  new BaseSkill(...args, rolled)
  new BaseSkill(...args, [rolled, 3])
  new SkillInstance(base, { multihit: [-2, 0] })
  new SkillInstance(base, { power: 45 })
  new BaseSkill.Builder().withMultihit(-1).withMultihit([0, 0]).withMultihit([rolled, 2_000]).build()
  use.setMultihit(0)
  use.setMultihit([0, rolled])
  use.addMultihitResult(-2)

  class DefaultHitSkill extends BaseSkill {}
  new DefaultHitSkill(...args)

  class AuthoredSkill extends BaseSkill<2> {
    constructor() {
      super(...args, 2)
    }
  }
  new AuthoredSkill()

  contexts.skillUse.apply(ops.setMultihit(-2))
  contexts.skillUse.apply(ops.setMultihit(rolled))
  contexts.skillUse.apply(ops.setMultihit(values.randomInt(-3, 5)))
  contexts.skillUse.apply(ops.addMultihitResult(selectFrom([-2, 0, 1] as const).all()))
  contexts.skillUse.apply(ops.setMultihit(selectFrom([2, 5] as const).first()))
  contexts.skillUse.apply(
    ops.setMultihit(
      selectFrom([true])
        .select(() => 3 as const)
        .first(),
    ),
  )
  contexts.skillUse.apply(
    ops.addMultihitResult(values.choose<3 | RolledHitCount>(() => true, 3, values.randomInt(3, 5))),
  )

  // @ts-expect-error Fractional scalar constructor argument.
  new BaseSkill(...args, 2.5)
  // @ts-expect-error A fractional upper endpoint cannot be hidden by an integer lower endpoint.
  new BaseSkill(...args, [2, 3.5])
  // @ts-expect-error Runtime wire values have no integer guarantee.
  new BaseSkill(...args, base.multihit)
  // @ts-expect-error Fractional instance override.
  new SkillInstance(base, { multihit: [1.5, 3] })
  // @ts-expect-error Widened instance override.
  new SkillInstance(base, { multihit: wide })
  // @ts-expect-error A mixed union may contain a fractional scalar.
  new BaseSkill.Builder().withMultihit(mixed)
  // @ts-expect-error Widened tuple endpoints.
  new BaseSkill.Builder().withMultihit(wideRange)
  // @ts-expect-error Fractional skill-use range.
  use.setMultihit([1, 2.5])
  // @ts-expect-error Widened skill-use delta.
  use.addMultihitResult(wide)
  // @ts-expect-error Fractional skill-use delta.
  use.addMultihitResult(0.25)
  // @ts-expect-error Fractional SDK scalar.
  ops.setMultihit(2.5)
  // @ts-expect-error Widened SDK scalar.
  ops.addMultihitResult(wide)
  // @ts-expect-error Arithmetic widens an integer producer's result to number.
  ops.setMultihit(rolled + 1)
  // @ts-expect-error The callback widens the queried RNG result to number.
  ops.setMultihit(values.randomInt(1, 3).map(hits => hits + 1))
  // @ts-expect-error A queried list can still contain fractional deltas.
  ops.addMultihitResult(selectFrom([2, 2.5] as const).all())
  // @ts-expect-error A selector that returns raw runtime results cannot promise integers.
  ops.setMultihit(contexts.skillUse.select(event => event.multihitResult).first())
  // @ts-expect-error A list of range tuples is not a scalar count series.
  ops.setMultihit(selectFrom([[2, 3]] as const).all())
}

export function checkMultihitRngContract(unverifiedInt: (min: number, max: number) => number) {
  const defaultRng = new GameRng(0)
  const fractional: BattleRng = {
    next: () => defaultRng.next(),
    // @ts-expect-error A custom integer draw cannot return a fractional sample.
    nextInt: () => 2.5,
  }
  const unverified: BattleRng = {
    next: () => defaultRng.next(),
    // @ts-expect-error A producer of widened numbers cannot supply integer draws.
    nextInt: unverifiedInt,
  }
  const unverifiedUnitDraw: BattleRng = {
    // @ts-expect-error Replacement replay also needs a normalized producer contract.
    next: () => 2,
    nextInt: (min, max) => defaultRng.nextInt(min, max),
  }
  return { fractional, unverified, unverifiedUnitDraw }
}
