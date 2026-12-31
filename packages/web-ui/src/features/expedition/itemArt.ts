// Original inventory symbols keyed by the Expedition reward IDs.
const item200011 = 'items-200011'
const item200013 = 'items-200013'
const item200015 = 'items-200015'
const item200023 = 'items-200023'
const item200062 = 'items-200062'
const item200064 = 'items-200064'
const item200213 = 'items-200213'
const item200214 = 'items-200214'
const item200215 = 'items-200215'

export const itemArt: Readonly<Partial<Record<string, string>>> = {
  'nectar.sweet': 'items-nectar-sweet',
  'nectar.honey': 'items-nectar-honey',
  'nectar.gardenia': 'items-nectar-gardenia',
  'training.iv.basic': 'items-200221',
  'training.iv.medium': 'items-200222',
  'training.iv.high': 'items-200223',
  'training.iv.supreme': 'items-200230',
  'skill-transfer': 'items-skill-transfer',
  potion: item200011,
  'potion.large': item200013,
  'potion.full': item200015,
  'potion.max': item200015,
  'potion.rage': item200023,
  tailwind: 'items-400207',
  revive: item200062,
  'revive.full': item200064,

  'training.level': 'items-200254',
  'training.10': item200213,
  'training.15': item200214,
  'training.40': item200215,
  'training.255': item200215,
}

export interface ItemIcon {
  asset: string
  markId?: string
  bundle?: boolean
}

const original = (id: number): ItemIcon => ({ asset: 'items-' + id })

const relics: Record<string, ItemIcon> = {
  'medical-amp': original(400223),
  flywheel: { asset: 'items-flywheel' },
  barrier: original(100505),
  'bare-ring': original(400426),
  'emblem-hammer': original(100406),
  stardust: original(401284),
  'memory-spores': original(400008),
  duplicator: original(400174),
  'resonance-crystal': original(400021),
  'star-circuit': original(401291),
  'greedy-chest': original(201080),
  'undying-flame': original(400381),
  'dawn-feather': original(401307),
  'war-furnace': { asset: 'items-war-furnace' },
  'eternal-heart': original(400173),
  'infinite-ring': original(401302),
  prism: original(500534),
  'genesis-seed': original(604206),
  'effort-amplifier': original(200605),
  'experience-share': original(200234),
  'experience-charm': original(200235),
  'experience-amplifier': original(200207),
  'emblem-sensor': { asset: 'items-emblem-sensor' },
  radar: original(401023),
  atlas: original(400386),
  scanner: { asset: 'items-scanner' },
  potential: { asset: 'items-potential' },
  homebell: original(401300),
  'yite-king-badge': original(401038),
  dew: original(400096),
  baton: { asset: 'items-baton' },
  battery: original(401091),
  extension: original(401319),
  'coin-bell': { asset: 'items-coin-bell' },
  'treasure-bowl': { asset: 'items-treasure-bowl' },
  'pollen-mark': original(601578),
  hourglass: original(400348),
  'gold-capsule': { asset: 'capsules-200004' },
  'guild-card': original(400236),
  'lucky-coin': original(401051),
  incubator: original(607010),
  'advanced-catcher': original(400605),
}

const gems: Record<string, number> = {
  force: 200819,
  calibrate: 200812,
  efficient: 200808,
  reflux: 200810,
  breakthrough: 200820,
  spark: 200812,
  overload: 200820,
  echo: 200818,
  heavy: 200820,
  haste: 200808,
  steady: 200806,
  salvo: 200819,
  starlight: 200801,
  resonance: 200818,
  retry: 200808,
  resolve: 200820,
  survival: 200806,
  berserk: 200819,
  barrage: 200819,
  'mark-retain': 200806,
  imprint: 200801,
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
  if (id === 'revive.party') return { asset: item200064, bundle: true }
  if (id === 'exp.200215') return original(200215)
  if (id === 'exp.200232' || id === 'exp.200591') return original(200255)
  if (id === 'exp.200206' || id === 'exp.200243') return original(400154)
  if (id.startsWith('exp.')) return original(200207)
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
  if (id.startsWith('aim.') || id.startsWith('partner.') || gemFamily) {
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
  tailwind: rewardIcon('tailwind'),
  partner: original(400069),
}

const knightCards: Record<string, number> = {
  'phantom-knights-community:pet_jufeng': 400189,
  'phantom-knights-community:pet_zhouyu': 400190,
  'phantom-knights-community:pet_leidian': 400193,
  pet_youming: 400187,
}

export function eventOptionIcon(
  event: string,
  option: { key: string; skill?: string; emblem?: string; rewardId?: string; contract?: unknown },
): ItemIcon {
  const key = option.key
  if (option.emblem) return { asset: 'items-emblem', markId: option.emblem }
  if (option.rewardId) return rewardIcon(option.rewardId)
  if (key === 'pass') return optionIcons.pass
  if (key === 'emblem') return rewardIcon('emblem')
  if (key.startsWith('heal-')) return rewardIcon('potion')
  if (key.startsWith('revive/')) return rewardIcon('revive.full')
  if (key.startsWith('recall/')) return optionIcons.recall
  if (event === 'camp' && key === 'warm-heart') return original(400223)
  if (event === 'yite-brawl' && (key === 'play' || key === 'adopt')) return original(400196)
  if (event === 'yite-brawl' && key === 'tickets') return original(400154)
  if (event === 'yite-brawl' && key === 'chips') return original(200312)
  if (event === 'lantern-watch' && key === 'fight') return relics.barrier
  if (event === 'lantern-watch' && key === 'join') return original(601523)
  if (event === 'guest-stories' && key === 'join') return original(400207)
  if (event === 'guest-stories' && key === 'guard') return relics.barrier
  if (event === 'time-traveler-yiluda' && (key === 'fight' || key === 'join')) return original(400185)
  if (event === 'phantom-knights') {
    if (key === 'guard') return optionIcons.challenge
    if (knightCards[key]) return original(knightCards[key])
  }
  if (event === 'ingvar' && (key === 'twins' || key === 'fight')) return original(400105)
  if (event === 'ingvar' && (key === 'enter' || key === 'flank')) return optionIcons.challenge
  if (event === 'ingvar' && key === 'back') return optionIcons.leave
  if (event === 'thunder-fire' && key === 'fight') return optionIcons.challenge
  if (event === 'trace-shadow' && key === 'track') return { asset: 'shadow' }
  if (event === 'trace-shadow' && key === 'sever') return optionIcons.challenge
  if (event === 'camp' && key === 'night') return optionIcons.dream
  if (event === 'airdrop') return { asset: 'capsules-200001' }
  if (event === 'fire-bait' && key === 'take') return original(400601)
  if (event === 'prophecy-fragments' && key === 'restore') return { asset: 'oracle' }
  if (event === 'ice-mail-arrival') return original(400601)
  if (event === 'traveller-arrival' && key === 'gift') return relics.homebell
  if (event === 'fire-kiln') return rewardIcon('training.10')
  if (event === 'friendship' || (event === 'friendship-reunion' && key === 'pollen')) return optionIcons.pollen
  if (event === 'postcard') return optionIcons.post
  if (event === 'friendship-response') return rewardIcon('training.10')
  if (event === 'starlight' || event === 'starlight-bloom') return rewardIcon('aim.starlight')
  if (event === 'yite-trail' && key.startsWith('chip.')) return rewardIcon(key)
  if (event === 'sand-bottle') return key === 'keep' ? relics.hourglass : original(400223)
  if (event === 'phoenix-fishing' && key === 'fruit') return original(400601)
  if (event === 'phoenix-kitchen' && key === 'fruit') return { asset: 'dish' }
  if (event === 'visiting-merchant' && key !== 'leave') return optionIcons.stock
  if (option.skill) return rewardIcon('aim.starlight')
  return optionIcons[key] ?? (option.contract ? optionIcons.accept : original(201080))
}
