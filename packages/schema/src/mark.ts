import { Type, type Static } from '@sinclair/typebox'
import { Value } from '@sinclair/typebox/value'
import { ContentPresentationSchema } from './presentation'
import { StackStrategy } from '@arcadia-eternity/const'
import { NativeEnum, parseWithErrors } from './utils'

export const StackStrategySchema = NativeEnum(StackStrategy)

export const MarkDurationClockSchema = Type.Union([
  Type.Object(
    { kind: Type.Literal('globalRound'), start: Type.Optional(Type.Literal('nextRound')) },
    { additionalProperties: false },
  ),
  Type.Object(
    {
      kind: Type.Union([Type.Literal('petAction'), Type.Literal('playerAction')]),
      bind: Type.Union([Type.Literal('owner'), Type.Literal('source')]),
    },
    {
      additionalProperties: false,
      description:
        'Counts eligible scheduled normal action windows, including waits, failures and cancellations. petAction with owner follows the initial target pet. Both source clocks and playerAction with owner follow a side across switches. A benched holder pauses petAction, while playerAction can still tick. Forced switches and nested casts add no windows.',
    },
  ),
])

export const MarkConfigSchema = Type.Object(
  {
    duration: Type.Number({ default: -1 }),
    durationClock: Type.Optional(MarkDurationClockSchema),
    persistent: Type.Boolean({ default: true }),
    maxStacks: Type.Integer({ default: 1 }),
    stackable: Type.Boolean({ default: false }),
    stackStrategy: Type.Union(
      Object.values(StackStrategy).map(v => Type.Literal(v)),
      {
        default: StackStrategy.extend,
      },
    ),
    destroyable: Type.Boolean({ default: true }),
    isShield: Type.Boolean({ default: false }),
    keepOnSwitchOut: Type.Boolean({ default: false }),
    transferOnSwitch: Type.Boolean({ default: false }),
    inheritOnFaint: Type.Boolean({ default: false }),
    mutexGroup: Type.Optional(Type.String()),
  },
  { additionalProperties: true },
)

export const MarkSchema = Type.Object({
  presentation: Type.Optional(ContentPresentationSchema),
  id: Type.String({ minLength: 1 }),
  config: Type.Optional(MarkConfigSchema),
  tags: Type.Optional(Type.Array(Type.String(), { default: [] })),
  effect: Type.Optional(Type.Array(Type.String(), { default: [] })),
})

export type MarkSchemaType = Static<typeof MarkSchema>

export function validateMark(data: unknown): MarkSchemaType {
  const clock = (data as { config?: { durationClock?: unknown } } | null | undefined)?.config?.durationClock
  if (clock !== undefined && !Value.Check(MarkDurationClockSchema, clock)) {
    const errors = [...Value.Errors(MarkDurationClockSchema, clock)]
    throw new Error(`Validation failed: /config/durationClock: ${errors.map(error => error.message).join('; ')}`)
  }
  return parseWithErrors(MarkSchema, data)
}

/** Editable rules exclude display metadata; runtime UI schemas above accept the resolved view. */
export const MarkDefinitionSchema = Type.Omit(MarkSchema, ['presentation'])
export const MarkDataSetSchema = Type.Array(MarkDefinitionSchema)

export type MarkDataSet = Static<typeof MarkDataSetSchema>
