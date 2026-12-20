import type { RelicIllustration } from './relicIllustrations'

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

export interface ItemIcon {
  asset?: string
  illustration?: RelicIllustration
  symbol?: string
  fallback?: string
  tint?: string
}

const original = (id: number): ItemIcon => ({ asset: 'items-' + id })
const drawn = (symbol: string, tint: string): ItemIcon => ({ symbol, tint })

const illustrated = (illustration: RelicIllustration): ItemIcon => ({ illustration })

const relics: Record<string, ItemIcon> = {
  'medical-amp': illustrated('medical-amp'),
  flywheel: illustrated('flywheel'),
  barrier: { ...original(100505), fallback: 'shield' },
  'bare-ring': illustrated('bare-ring'),
  'emblem-hammer': illustrated('emblem-hammer'),
  stardust: { ...original(401284), fallback: 'stars' },
  'memory-spores': original(400008),
  resonator: illustrated('resonator'),
  duplicator: illustrated('duplicator'),
  'effort-amplifier': illustrated('effort-amplifier'),
  'experience-amplifier': original(200207),
  'emblem-sensor': illustrated('emblem-sensor'),
  radar: illustrated('radar'),
  atlas: { ...original(400386), fallback: 'map' },
  scanner: illustrated('scanner'),
  potential: illustrated('potential'),
  homebell: original(401300),
  dew: illustrated('dew'),
  baton: illustrated('baton'),
  battery: original(401091),
  extension: illustrated('extension'),
  'coin-bell': illustrated('coin-bell'),
  'treasure-bowl': illustrated('treasure-bowl'),
  hourglass: original(400348),
  'gold-capsule': { asset: 'capsules-200004', symbol: 'stars', fallback: 'capsule', tint: '#ffdb78' },
  'guild-card': original(400236),
  'lucky-coin': { ...original(401051), fallback: 'coin' },
  incubator: illustrated('incubator'),
  'advanced-catcher': { ...original(400311), fallback: 'target' },
}

const gems: Record<string, readonly [number, string]> = {
  force: [200819, 'blade'],
  breakthrough: [200820, 'target'],
  pressure: [200819, 'hammer'],
  'all-in': [200820, 'fire'],
  spark: [200812, 'fire'],
  overload: [200820, 'bolt'],
  echo: [200818, 'copy'],
  calibrate: [200812, 'target'],
  heavy: [200820, 'hammer'],
  haste: [200808, 'bolt'],
  efficient: [200812, 'leaf'],
  reflux: [200810, 'return'],
  steady: [200806, 'anchor'],
  salvo: [200819, 'salvo'],
  scorch: [200819, 'fire'],
  warmth: [200819, 'medical'],
  cautery: [200819, 'shield'],
  ward: [200806, 'shield'],
  overflow: [200810, 'shield'],
  rebound: [200808, 'shield'],
  'blood-armor': [200820, 'shield'],
  siphon: [200818, 'drop'],
  'reserve-power': [200820, 'battery'],
  charge: [200812, 'bolt'],
  engage: [200819, 'blade'],
  cover: [200806, 'shield'],
  relay: [200808, 'baton'],
  retain: [200810, 'anchor'],
  pivot: [200808, 'return'],
  starlight: [200801, 'stars'],
  resonance: [200818, 'wave'],
  retry: [200808, 'copy'],
  resolve: [200820, 'blade'],
  survival: [200806, 'shield'],
  swift: [200808, 'bolt'],
  berserk: [200819, 'fire'],
  flow: [200810, 'wave'],
  renewal: [200810, 'medical'],
  drain: [200818, 'drop'],
  barrage: [200819, 'salvo'],
  focus: [200812, 'target'],
  variety: [200801, 'stars'],
  supply: [200810, 'plus'],
  expose: [200812, 'target'],
  'mark-retain': [200806, 'anchor'],
  recycle: [200808, 'return'],
  assist: [200819, 'blade'],
  storage: [200806, 'shield'],
  imprint: [200801, 'plus'],
  extend: [200818, 'clock'],
  substitute: [200820, 'copy'],
}

const capsuleAssets: Record<string, string> = {
  regular: 'capsules-200001',
  great: 'capsules-200002',
  ultra: 'capsules-200003',
  rogue: 'capsules-200004',
  master: 'capsules-200006',
}

// Original Seer 2 ItemConfig evolution chips, indexed by the resulting form.
const evolutionChipAssets: Partial<Record<string, number>> = {
  pet_yingfeidi: 200313,
  pet_lanboni: 200327,
  pet_lanbojini: 200328,
  pet_lali: 200338,
  pet_falali: 200339,
  pet_fengyite: 200301,
  pet_dianyite: 200302,
  pet_bingyite: 200303,
  pet_anyite: 200304,
  pet_guangyite: 200305,
  pet_feiyite: 200308,
  pet_chongyite: 200309,
  pet_shayite: 200310,
  pet_zhanyite: 200311,
  pet_longyite: 200332,
  pet_diyite: 200333,
  pet_chaoyite: 200352,
  pet_shenyite: 200360,
  pet_teyite: 200368,
  pet_caoyite: 206541,
  pet_shuiyite: 206547,
  pet_huoyite: 206556,
  pet_yite: 200312,
}

export function rewardIcon(id: string, gemFamily?: string): ItemIcon {
  if (itemArt[id]) return { asset: itemArt[id] }
  if (relics[id]) return relics[id]
  if (id === 'purse.3') return original(201088)
  if (id === 'purse.8') return original(201089)
  if (id === 'emblem' || id.startsWith('emblem.')) return { ...original(401038), fallback: 'shield' }
  if (id === 'memory-mushroom') return original(400008)
  if (id.startsWith('nature.')) return { ...original(201118), fallback: 'drop' }
  if (id.startsWith('chip.')) {
    const asset = evolutionChipAssets[id.slice('chip.'.length)]
    return asset ? { ...original(asset), fallback: 'chip' } : drawn('chip', '#a7ddfd')
  }
  if (id.startsWith('capsule.')) return { asset: capsuleAssets[id.slice(8)], fallback: 'capsule' }
  if (id.startsWith('voucher.')) return { ...original(400154), fallback: 'scroll' }
  if (id === 'coins') return drawn('coin', '#ffde7c')
  if (id.startsWith('gem.') || id.startsWith('partner.') || gemFamily) {
    const [asset, symbol] = gems[id.slice(id.indexOf('.') + 1)] ?? gems[gemFamily ?? ''] ?? [200801, 'stars']
    return { ...original(asset), symbol, fallback: 'gem', tint: id.startsWith('partner.') ? '#ffe1a2' : '#b5e9ff' }
  }
  return drawn('gift', '#f6cba0')
}

const optionIcons: Record<string, ItemIcon> = {
  pass: drawn('leave', '#adbfcb'),
  decline: drawn('leave', '#adbfcb'),
  leave: drawn('leave', '#adbfcb'),
  accept: drawn('scroll', '#ffce91'),
  challenge: drawn('blade', '#ff9d85'),
  pursue: drawn('target', '#ff9d85'),
  track: drawn('scan', '#9cdef2'),
  record: drawn('scroll', '#f0cf99'),
  read: drawn('scroll', '#f0cf99'),
  post: drawn('mail', '#f0cf99'),
  stock: drawn('shelf', '#ffcf91'),
  trade: drawn('return', '#bde9ff'),
  escort: { asset: 'seahorse' },
  guide: drawn('map', '#9cdef2'),
  map: drawn('map', '#9cdef2'),
  travel: drawn('map', '#9cdef2'),
  follow: drawn('scan', '#9cdef2'),
  gift: drawn('gift', '#f6cba0'),
  box: drawn('gift', '#f6cba0'),
  take: drawn('plus', '#a9e3af'),
  rescue: drawn('medical', '#8be3a6'),
  upgrade: rewardIcon('training.level'),
  clock: relics.hourglass,
  radar: relics.radar,
  dream: drawn('moon', '#c5b2ff'),
  recall: relics['memory-spores'],
  buoy: original(400241),
  salad: { asset: 'dish' },
  cake: drawn('bowl', '#f6cba0'),
  fruit: rewardIcon('training.level'),
  pollen: drawn('leaf', '#a8e6a8'),
  tailwind: drawn('wave', '#bdefff'),
  partner: drawn('egg', '#a9e3af'),
}

export function eventOptionIcon(
  event: string,
  option: { key: string; skill?: string; emblem?: string; rewardId?: string; contract?: unknown },
): ItemIcon {
  const key = option.key
  if (option.rewardId) return rewardIcon(option.rewardId)
  if (option.emblem || key === 'emblem') return rewardIcon('emblem')
  if (key.startsWith('heal-')) return rewardIcon('potion')
  if (key.startsWith('revive/')) return rewardIcon('revive.full')
  if (key.startsWith('recall/')) return optionIcons.recall
  if (event === 'airdrop') return { asset: 'capsules-200001' }
  if (event === 'fire-bait' && key === 'take') return original(400601)
  if (event === 'prophecy-fragments' && key === 'restore') return { asset: 'oracle' }
  if (event === 'ice-mail-arrival') return drawn('fire', '#ffb579')
  if (event === 'traveller-arrival' && key === 'gift') return relics.homebell
  if (event === 'fire-kiln') return rewardIcon('training.10')
  if (event === 'friendship' || event === 'postcard') return optionIcons.post
  if (event === 'friendship-response') return rewardIcon('training.10')
  if (event === 'starlight' || event === 'starlight-bloom') return rewardIcon('gem.starlight')
  if (event === 'yite-trail' && key.startsWith('chip.')) return original(200207)
  if (event === 'sand-bottle') return key === 'keep' ? relics.hourglass : { asset: 'sand' }
  if (event === 'phoenix-fishing' && key === 'fruit') return original(400601)
  if (event === 'phoenix-kitchen' && key === 'fruit') return { asset: 'dish' }
  if (event === 'visiting-merchant' && key !== 'leave') return optionIcons.stock
  if (option.skill) return rewardIcon('gem.' + (key === 'swap' ? 'substitute' : 'force'))
  return optionIcons[key] ?? (option.contract ? optionIcons.accept : drawn('choice', '#9fe0ed'))
}
