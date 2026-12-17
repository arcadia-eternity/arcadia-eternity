import i18next from 'i18next'
import { capsuleChoices, capsuleSupply, type Run } from '@arcadia-eternity/expedition'
export function skillName(id: string) {
  return i18next.t(id + '.name', { ns: 'skill', defaultValue: id })
}
export const stats: Record<string, string> = {
  hp: '体力',
  atk: '物攻',
  def: '物防',
  spa: '特攻',
  spd: '特防',
  spe: '速度',
}
const labels: Record<string, string> = {
  potion: '体力药剂 · 30%',
  'potion.large': '高级体力药剂 · 75%',
  revive: '复活药剂 · 50%',
  'revive.full': '完全复活药剂',
  'training.level': '升级糖果 · 等级 +1',
  'training.10': '学习力 +10',
  'training.15': '学习力 +15',
  'training.40': '学习力 +40',
  'purse.3': '小袋赛尔豆',
  'purse.8': '大袋赛尔豆',
  'treasure-bowl': '聚宝盆 · 收入 +20%',
  'gold-capsule': '黄金胶囊 · 奖励候选 +1',
  'guild-card': '会员卡 · 折扣 15%',
  'lucky-coin': '幸运币 · 重抽返还率 +20%',
  incubator: '孵化器 · 孵化进度 +1',
  'advanced-catcher': '捕捉器 · 捕捉率 +10%',
  'gem.force': '强力宝石 · 威力 +15%',
  'gem.heavy': '重击宝石 · 威力 +50% 先制 −1',
  ...Object.fromEntries(capsuleChoices.map(c => ['capsule.' + c.key, c.name + ' × ' + capsuleSupply[c.key].amount])),
}
export function rewardName(id: string) {
  return labels[id] ?? id
}
export function targetName(run: Run, target: string) {
  if (target === 'party') return '全队'
  const [key, ...rest] = target.split('/')
  const detail = rest.join('/')
  const member = run.team.find(m => m.id === key)
  return [member?.name, detail && (stats[detail] ?? skillName(detail))].filter(Boolean).join(' · ')
}
