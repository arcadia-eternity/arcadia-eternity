// Authored encounter pools from expedition-habitats. Numbers refer to pack dex entries.
// The installed content supplies every form, ability, move, name and media reference.
export type Site = readonly [number, string]
export interface Habitat {
  id: string
  name: string
  background?: string
  exits?: readonly string[]
  crossings?: readonly string[]
  common: readonly Site[]
  uncommon: readonly Site[]
  leaders: readonly Site[]
  spt?: Site
  trial?: Site
}

export const habitats: readonly Habitat[] = [
  {
    id: 'grass',
    name: '草目氏族',
    exits: ['water', 'fire', 'ground'],
    common: [
      [12, '异蘑世界'],
      [15, '荆棘林'],
      [19, '幻影崖'],
      [21, '水仙草界'],
      [45, '朽木桥'],
      [66, '异蘑小径'],
    ],
    uncommon: [
      [201, '深幽沼泽'],
      [205, '异蘑谷'],
      [419, '碧玉森林'],
      [50, '异蘑谷'],
      [295, '朽木桥'],
    ],
    leaders: [
      [17, '巨石洞穴'],
      [57, '水仙溪口'],
    ],
    trial: [301, '目灵祭台'],
  },
  {
    id: 'water',
    name: '水脉氏族',
    exits: ['grass', 'ice', 'fly', 'fire'],
    common: [
      [27, '漩涡谷地'],
      [29, '残骸通道'],
      [42, '银脉山脊'],
      [73, '幻彩珊瑚'],
      [141, '幽静珊瑚穴'],
    ],
    uncommon: [
      [52, '幽静浅滩'],
      [366, '狂暴漩涡'],
      [365, '彩虹珊瑚湾'],
      [396, '深水之城'],
      [444, '残骸入口'],
      [21, '珊瑚路'],
    ],
    leaders: [[31, '悲伤残骸']],
    trial: [302, '水源之心'],
  },
  {
    id: 'fire',
    name: '火幻氏族',
    exits: ['grass', 'water', 'sand', 'ground'],
    common: [
      [33, '幻空通道'],
      [36, '灰烬之地'],
      [40, '赤链山脉'],
      [50, '焰之森'],
      [207, '灰烬岔口'],
    ],
    uncommon: [
      [76, '烈焰峡谷'],
      [233, '焰之森'],
      [411, '火焰山'],
      [287, '焰之森'],
    ],
    leaders: [[38, '魅罗门']],
    trial: [303, '灰烬岔口'],
  },
  {
    id: 'sand',
    background: 'bg:desert',
    name: '沙爪氏族',
    exits: ['fire', 'ground', 'fly'],
    common: [
      [69, '黄金之路'],
      [85, '娜钱莱宫殿'],
      [114, '三八跑道线（沙）'],
      [211, '黄金之路'],
      [50, '黄金之路'],
    ],
    uncommon: [
      [287, '黄金之路'],
      [110, '淘米市场'],
      [112, '沙之迷穴'],
    ],
    leaders: [[82, '海市蜃楼']],
    trial: [305, '爪灵兽祭坛'],
  },
  {
    id: 'ground',
    name: '地月氏族',
    exits: ['sand', 'grass', 'ice', 'fire'],
    common: [
      [64, '地道之路'],
      [89, '乌黑矿坑'],
      [112, '地下黑市'],
      [129, '地铁站'],
      [203, '地下黑市'],
    ],
    uncommon: [
      [54, '黑岩旋梯'],
      [87, '乌黑矿坑'],
      [69, '三八跑道线（地）'],
    ],
    leaders: [[80, '黑岩旋梯']],
    trial: [306, '沙之迷穴'],
  },
  {
    id: 'ice',
    name: '冰沁氏族',
    exits: ['water', 'ground', 'fly'],
    common: [
      [123, '冰之谷'],
      [125, '冰沁宫殿'],
      [139, '冰之谷'],
      [230, '冰脊山脉'],
      [129, '冰沁宫殿'],
    ],
    uncommon: [
      [279, '冰封之轴'],
      [297, '冰脊山脉'],
      [343, '冰脊山脉'],
      [357, '冰之谷'],
      [121, '冰之谷'],
    ],
    leaders: [[127, '冰晶矿场']],
    trial: [304, '冰沁神殿'],
  },
  {
    id: 'fly',
    name: '飞翼氏族',
    exits: ['water', 'ice', 'sand'],
    common: [
      [173, '飞翼之核'],
      [195, '时镜之岛'],
      [199, '羽冠之岛'],
      [209, '汲雨之岛'],
      [213, '飞翼之核'],
    ],
    uncommon: [
      [197, '街心花园'],
      [191, '街心花园'],
    ],
    leaders: [[157, '遗忘之岛']],
    trial: [307, '翼灵空岛'],
  },
  {
    id: 'wind',
    crossings: ['fly', 'sand'],
    name: '风刃氏族',
    common: [
      [240, '风暴悬崖'],
      [246, '风刃主城'],
      [254, '流离街'],
      [258, '风涡工房'],
      [268, '御风中枢'],
    ],
    uncommon: [
      [195, '御风中枢'],
      [209, '风暴悬崖'],
    ],
    leaders: [[248, '神风祭台']],
    trial: [739, '瞳魂风库'],
  },
  {
    id: 'bug',
    crossings: ['grass', 'water'],
    background: 'bg:grass',
    name: '虫群氏族',
    common: [
      [414, '后花园'],
      [153, '后花园'],
      [201, '虫林小径'],
      [203, '虫穴地牢'],
    ],
    uncommon: [],
    spt: [401, '后花园'],
    leaders: [[414, '后花园']],
    trial: [740, '虫林仙境'],
  },
  {
    id: 'psychic',
    crossings: ['water', 'ice'],
    background: 'bg:laboratory',
    name: '超能氏族',
    common: [
      [265, '超能广场'],
      [271, '灵能通径'],
    ],
    uncommon: [
      [295, '灵能通径'],
      [62, '灵能通径'],
    ],
    spt: [895, '超能广场'],
    leaders: [[430, '超能广场']],
    trial: [741, '能量之源'],
  },
  {
    id: 'shadow',
    crossings: ['fire', 'ground'],
    background: 'bg:universe',
    name: '暗影氏族',
    common: [
      [170, '影月林'],
      [366, '影月林'],
    ],
    uncommon: [
      [281, '影月林'],
      [283, '暗影主城'],
    ],
    spt: [997, '影子密室'],
    leaders: [[433, '影子密室']],
    trial: [2561, '能源之潮'],
  },
]

export function resolveHabitats(baseSpecies: ReadonlyMap<number, string>): Habitat[] {
  return habitats.map(h => (h.spt && baseSpecies.has(h.spt[0]) ? { ...h, leaders: [h.spt] } : h))
}
