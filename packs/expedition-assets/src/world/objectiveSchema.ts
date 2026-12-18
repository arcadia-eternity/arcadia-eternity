import { z } from 'zod'

const turns = z.int().min(1).max(100)
const id = z.string().trim().min(1).max(256)
export const objectiveSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('limit'), turns }),
  z.strictObject({ kind: z.literal('retreat'), turns }),
  z.strictObject({ kind: z.literal('protect'), member: z.nanoid() }),
  z.strictObject({ kind: z.literal('elements'), elements: z.array(id).min(1).max(6) }),
])
