import type { Site } from './habitats'

export const guardians: readonly Site[] = [
  [215, '微光湖畔'],
  [219, '脉流之瀑'],
  [221, '纠结之藤'],
  [225, '冰晶魔域'],
]
export const sins: readonly Site[] = [
  [322, '欲望回廊'],
  [325, '暴食回廊'],
  [328, '贪婪回廊'],
  [331, '虚弱大厅'],
  [334, '狂暴回廊'],
  [337, '妒忌回廊'],
  [340, '傲慢大厅'],
]

interface Scenario {
  id: string
  title: string
  background: string
  hint: string
  warning: string
  rare: readonly Site[]
  guards: readonly Site[]
  guardCount: number
  guardSite: string
  final: Site
  moves: string[]
}

export const stories: readonly Scenario[] = [
  {
    id: 'joseph',
    background: 'bg:universe',
    title: '精灵王的试炼',
    hint: '氏族王魄与能源之树产生了共鸣。',
    warning: '约瑟的震世逆空波能穿透护盾。',
    rare: [
      [90, '微光湖畔'],
      [234, '微光湖畔'],
      [189, '视界原野'],
      [217, '视界原野'],
      [455, '视界原野'],
    ],
    guards: guardians,
    guardSite: '能源之树',
    guardCount: 4,
    final: [1000, '能源之潮'],
    moves: ['skill_shengmingtongdao', 'skill_wangzhexueni', 'skill_huankongshengzhan', 'skill_zhenshinikongbo'].map(
      s => 'joseph-community:' + s,
    ),
  },
  {
    id: 'satan',
    background: 'bg:ingvar',
    title: '七宗炼狱',
    hint: '裂隙中传来冥王的宣判。',
    warning: '撒旦施放冥王灭世后会变身。',
    rare: [[378, '暗月岭'], [395, '欲望回廊'], [412, '欲望回廊'], ...sins],
    guards: sins,
    guardSite: '七宗回廊',
    guardCount: 3,
    final: [496, '忏悔殿宗'],
    moves: ['skill_shenpan_jiangtefang', 'skill_kuangbaozhiyi', 'skill_aomanzhiyi', 'skill_mingwangmieshi'],
  },
]
