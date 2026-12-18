// Original inventory symbols keyed by the Expedition reward IDs.
const item200011 = 'items-200011'
const item200013 = 'items-200013'
const item200015 = 'items-200015'
const item200023 = 'items-200023'
const item200062 = 'items-200062'
const item200064 = 'items-200064'
const item200254 = 'items-200254'
const item200234 = 'items-200234'
const item200235 = 'items-200235'
const item200239 = 'items-200239'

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
