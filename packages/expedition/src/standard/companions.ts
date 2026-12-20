import type { Companion } from '../run/companions'

export const standardCompanions: readonly Companion[] = [
  { ability: 'mark_ability_caibao', hint: '战斗收入 +20%', incomePercent: 20 },
  { ability: 'mark_ability_rumeng', hint: '营地可重遇错过的普通野生精灵', dream: true },
  {
    ability: 'mark_ability_sucheng',
    hint: '自身经验 +50%',
    gain: (base, wins) => base + Math.floor((base + (wins % 2)) / 2),
  },
  {
    ability: 'mark_ability_yingyan',
    hint: '稀有事件权重 +25%',
    species: ['pet_chilunying', 'pet_daimuchilunying'],
    grant: { lucky: true },
  },
  { ability: 'mark_ability_renxing', hint: '每胜一场额外孵化一步', species: ['pet_lilumu'], grant: { incubation: 1 } },
  {
    ability: 'mark_ability_huohuan',
    hint: '火环熔炉额外获得一枚火环之心',
    species: ['pet_dada', 'pet_dakeer', 'pet_dakelaer'],
    grant: { embers: 1 },
  },
  { ability: 'mark_ability_feide', hint: '提前识别伏兵阵容', species: ['pet_feidetike'], grant: { alert: true } },
  { ability: 'mark_ability_nuoji', hint: '选路时预览常见精灵', species: ['pet_nuojibo'], grant: { scout: true } },
  {
    ability: 'mark_ability_chue',
    hint: '交付悬赏额外获得一张扭蛋券',
    species: ['pet_zhanmusi'],
    grant: { bounty: true },
  },
  { ability: 'mark_ability_kelipu', hint: '途中可遇胶囊空投', species: ['pet_kelipute'], grant: { supply: true } },
  { ability: 'mark_ability_tuya', hint: '战后可重抽宝石词条', species: ['pet_shenbimaliang'], grant: { redraw: true } },
]
