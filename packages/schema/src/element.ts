import { Element, ELEMENT_MAP, ELEMENT_CHART } from '@arcadia-eternity/const'
import { z } from 'zod'

export { Element, ELEMENT_MAP, ELEMENT_CHART }

export const ElementSchema = z.string().min(1).max(256).default(Element.Normal)
