import { z } from 'zod'

export const MarkImageSchema = z.record(z.string(), z.url().meta({ format: 'uri' }))

export type MarkImageSchemaType = z.output<typeof MarkImageSchema>
