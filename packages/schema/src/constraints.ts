import { z } from 'zod'

export function integer(schema: z.ZodNumber = z.number()) {
  // Content validation has always accepted any integral JavaScript number.
  return schema.refine(Number.isInteger, 'Expected integer').meta({ type: 'integer' })
}

export function uniqueStrings(schema: z.ZodArray<z.ZodString>) {
  return schema
    .refine(values => new Set(values).size === values.length, 'Expected array elements to be unique')
    .meta({ uniqueItems: true })
}
