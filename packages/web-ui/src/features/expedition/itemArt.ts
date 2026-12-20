// Original inventory symbols keyed by the Expedition reward IDs.
const item200011 = 'items-200011'
const item200013 = 'items-200013'
const item200015 = 'items-200015'
const item200023 = 'items-200023'
const item200062 = 'items-200062'
const item200064 = 'items-200064'
const item200255 = 'items-200255'
const item200213 = 'items-200213'
const item200214 = 'items-200214'
const item200215 = 'items-200215'

export const itemArt: Readonly<Partial<Record<string, string>>> = {
  'training.iv.basic': 'items-200221',
  'training.iv.medium': 'items-200222',
  'training.iv.high': 'items-200223',
  'training.iv.supreme': 'items-200230',
  potion: item200011,
  'potion.large': item200013,
  'potion.full': item200015,
  'potion.rage': item200023,
  revive: item200062,
  'revive.full': item200064,
  'training.level': item200255,
  'training.10': item200213,
  'training.15': item200214,
  'training.40': item200215,
}

export interface ItemIcon {
  asset: string
  markId?: string
}

const original = (id: number): ItemIcon => ({ asset: 'items-' + id })

const relics: Record<string, ItemIcon> = {
  'medical-amp': original(400223),
  flywheel: original(400026),
  barrier: original(100505),
  'bare-ring': original(400426),
  'emblem-hammer': original(100406),
  stardust: original(401284),
  'memory-spores': original(400008),
  resonator: original(400173),
  duplicator: original(400174),
  'effort-amplifier': original(200605),
  'experience-amplifier': original(200207),
  'emblem-sensor': { asset: 'items-emblem-sensor' },
  radar: original(401023),
  atlas: original(400386),
  scanner: { asset: 'items-scanner' },
  potential: { asset: 'items-potential' },
  homebell: original(401300),
  dew: original(400096),
  baton: { asset: 'items-baton' },
  battery: original(401091),
  extension: original(401319),
  'coin-bell': { asset: 'items-coin-bell' },
  'treasure-bowl': { asset: 'items-treasure-bowl' },
  hourglass: original(400348),
  'gold-capsule': { asset: 'capsules-200004' },
  'guild-card': original(400236),
  'lucky-coin': original(401051),
  incubator: original(607010),
  'advanced-catcher': original(400605),
}

const gems: Record<string, number> = {
  force: 200819,
  breakthrough: 200820,
  pressure: 200819,
  'all-in': 200820,
  spark: 200812,
  overload: 200820,
  echo: 200818,
  calibrate: 200812,
  heavy: 200820,
  haste: 200808,
  efficient: 200812,
  reflux: 200810,
  steady: 200806,
  salvo: 200819,
  scorch: 200819,
  warmth: 200819,
  cautery: 200819,
  ward: 200806,
  overflow: 200810,
  rebound: 200808,
  'blood-armor': 200820,
  siphon: 200818,
  'reserve-power': 200820,
  charge: 200812,
  engage: 200819,
  cover: 200806,
  relay: 200808,
  retain: 200810,
  pivot: 200808,
  starlight: 200801,
  resonance: 200818,
  retry: 200808,
  resolve: 200820,
  survival: 200806,
  swift: 200808,
  berserk: 200819,
  flow: 200810,
  renewal: 200810,
  drain: 200818,
  barrage: 200819,
  focus: 200812,
  variety: 200801,
  supply: 200810,
  expose: 200812,
  'mark-retain': 200806,
  recycle: 200808,
  assist: 200819,
  storage: 200806,
  imprint: 200801,
  extend: 200818,
  substitute: 200820,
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

export function rewardIcon(id: string, gemFamily?: string, target?: string): ItemIcon {
  if (itemArt[id]) return { asset: itemArt[id] }
  if (relics[id]) return relics[id]
  if (id === 'purse.3') return original(201088)
  if (id === 'purse.8') return original(201089)
  if (id === 'emblem' || id.startsWith('emblem.')) {
    const markId = target?.split('/').slice(1).join('/')
    return { asset: 'items-emblem', markId }
  }
  if (id === 'memory-mushroom') return original(400008)
  if (id.startsWith('nature.')) return original(201119)
  if (id.startsWith('chip.')) {
    const asset = evolutionChipAssets[id.slice('chip.'.length)]
    return original(asset ?? 200312)
  }
  if (id.startsWith('capsule.')) return { asset: capsuleAssets[id.slice(8)] }
  if (id.startsWith('voucher.')) return original(400154)
  if (id === 'coins') return original(401051)
  if (id.startsWith('gem.') || id.startsWith('partner.') || gemFamily) {
    const asset = gems[id.slice(id.indexOf('.') + 1)] ?? gems[gemFamily ?? ''] ?? 200801
    return original(asset)
  }
  return original(201080)
}

const optionIcons: Record<string, ItemIcon> = {
  pass: original(400386),
  decline: original(400386),
  leave: original(400386),
  accept: original(400154),
  challenge: original(100406),
  pursue: original(400311),
  track: original(100210),
  record: original(400154),
  read: original(400154),
  post: original(400420),
  stock: original(606739),
  trade: original(401051),
  escort: { asset: 'seahorse' },
  guide: original(400386),
  map: original(400386),
  travel: original(400386),
  follow: original(100210),
  gift: original(201080),
  box: original(201080),
  take: original(200011),
  rescue: original(200014),
  upgrade: rewardIcon('training.level'),
  clock: relics.hourglass,
  radar: relics.radar,
  dream: original(400264),
  recall: relics['memory-spores'],
  buoy: original(400241),
  salad: { asset: 'dish' },
  cake: original(400210),
  fruit: rewardIcon('training.level'),
  pollen: original(601578),
  tailwind: original(400207),
  partner: original(400069),
}

export function eventOptionIcon(
  event: string,
  option: { key: string; skill?: string; emblem?: string; rewardId?: string; contract?: unknown },
): ItemIcon {
  const key = option.key
  if (option.emblem) return { asset: 'items-emblem', markId: option.emblem }
  if (option.rewardId) return rewardIcon(option.rewardId)
  if (key === 'emblem') return rewardIcon('emblem')
  if (key.startsWith('heal-')) return rewardIcon('potion')
  if (key.startsWith('revive/')) return rewardIcon('revive.full')
  if (key.startsWith('recall/')) return optionIcons.recall
  if (event === 'airdrop') return { asset: 'capsules-200001' }
  if (event === 'fire-bait' && key === 'take') return original(400601)
  if (event === 'prophecy-fragments' && key === 'restore') return { asset: 'oracle' }
  if (event === 'ice-mail-arrival') return original(400601)
  if (event === 'traveller-arrival' && key === 'gift') return relics.homebell
  if (event === 'fire-kiln') return rewardIcon('training.10')
  if (event === 'friendship' || event === 'postcard') return optionIcons.post
  if (event === 'friendship-response') return rewardIcon('training.10')
  if (event === 'starlight' || event === 'starlight-bloom') return rewardIcon('gem.starlight')
  if (event === 'yite-trail' && key.startsWith('chip.')) return rewardIcon(key)
  if (event === 'sand-bottle') return key === 'keep' ? relics.hourglass : { asset: 'sand' }
  if (event === 'phoenix-fishing' && key === 'fruit') return original(400601)
  if (event === 'phoenix-kitchen' && key === 'fruit') return { asset: 'dish' }
  if (event === 'visiting-merchant' && key !== 'leave') return optionIcons.stock
  if (option.skill) return rewardIcon('gem.' + (key === 'swap' ? 'substitute' : 'force'))
  return optionIcons[key] ?? (option.contract ? optionIcons.accept : original(201080))
}
