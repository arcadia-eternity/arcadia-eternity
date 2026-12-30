function track(id: string, title: string, source = '赛尔计划') {
  return { id: 'audio-' + id, title, source }
}

export const expeditionMusic = {
  grass: track('seerplan-pano-battle-2', '帕诺 战斗2'),
  water: track('seerplan-butterfly-minuet-instrumental', '少女与蝴蝶的小步舞曲 剧情1'),
  fire: track('seerplan-pano-battle-1', '帕诺 战斗1'),
  arena: track('arena-bgm-022', '沙漠之鹰 · BGM_022', '赛尔号 2'),
  sand: track('seerplan-kalan-battle-2', '卡兰 战斗2（鸣沙破晓 战斗）'),
  ground: track('seerplan-extinction-overture-battle', '寂灭序曲 战斗'),
  ice: track('seerplan-star-journey-battle', '奇寻之旅 战斗'),
  fly: track('seerplan-free-as-wind', '向风一样自由前进'),
  wind: track('seerplan-roge-battle', '罗格 战斗'),
  bug: track('seerplan-fantasy-carnival-battle', '幻想曲上的狂欢 战斗'),
  psychic: track('seerplan-time-loop-999', '时空轮回999 活动主页面'),
  shadow: track('seerplan-abyss-instrumental', '凝视深渊 活动主页面坠入深渊'),
  home: track('seerplan-home', '主页'),
  party: track('seerplan-preparation-hall-v2', '备战长廊 v2.0.0'),
  trainer: track('seer2-bgm-1002', 'BGM_1002', '赛尔号 2'),
  challenge: track('seer2-bgm-1004', 'BGM_1004', '赛尔号 2'),
  spt: track('seer2-bgm-1005', 'BGM_1005', '赛尔号 2'),
  champion: track('seerplan-battle-boss', '战斗 boss'),
  joseph: track('seerplan-time-loop-999-battle', '时空轮回999 战斗'),
  purgatory: track('seerplan-rise-and-fall-battle', '兴衰主宰 战斗'),
  satan: track('seer2-bgm-1003', 'BGM_1003', '赛尔号 2'),
  cleared: track('seerplan-pano-impressions', '帕诺印象曲'),
  failed: track('seer2-bgm-038', 'BGM_038', '赛尔号 2'),
  memory: track('seer2-bgm-032', 'BGM_032', '赛尔号 2'),
} as const

export const expeditionSounds = {
  confirm: 'audio-seer2-btn-click',
  hover: 'audio-seer2-mouse-over',
  click: 'audio-seer2-mouse-click',
} as const
