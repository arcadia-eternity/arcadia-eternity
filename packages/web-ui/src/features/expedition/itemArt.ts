// Original inventory symbols keyed by the Expedition reward IDs.
import item200011 from '@/assets/expedition/items/200011.webp'
import item200013 from '@/assets/expedition/items/200013.webp'
import item200015 from '@/assets/expedition/items/200015.webp'
import item200023 from '@/assets/expedition/items/200023.webp'
import item200062 from '@/assets/expedition/items/200062.webp'
import item200064 from '@/assets/expedition/items/200064.webp'
import item200254 from '@/assets/expedition/items/200254.webp'
import item200234 from '@/assets/expedition/items/200234.webp'
import item200235 from '@/assets/expedition/items/200235.webp'
import item200239 from '@/assets/expedition/items/200239.webp'

export const itemArt: Readonly<Partial<Record<string, string>>> = {
  potion: item200011,
  'potion.large': item200013,
  'potion.full': item200015,
  'potion.rage': item200023,
  revive: item200062,
  'revive.full': item200064,
  'training.level': item200254,
  'training.10': item200234,
  'training.15': item200235,
  'training.40': item200239,
}
