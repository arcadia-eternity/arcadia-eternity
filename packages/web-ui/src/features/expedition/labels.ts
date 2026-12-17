import i18next from 'i18next'
import {
  capsuleChoices,
  capsuleSupply,
  type Run,
  type GemPreview,
  type Reward,
  type Member,
} from '@arcadia-eternity/expedition'
export function skillName(id: string) {
  return i18next.t(id + '.name', { ns: 'skill', defaultValue: id })
}
export function emblemName(key: string) {
  return i18next.t(key + '.name', { ns: ['mark', 'mark_ability', 'mark_emblem', 'mark_global'], defaultValue: key })
}
export const stats: Record<string, string> = {
  hp: '体力',
  atk: '物攻',
  def: '物防',
  spa: '特攻',
  spd: '特防',
  spe: '速度',
}
import { expeditionRelics } from '@arcadia-eternity/expedition'
const labels: Record<string, string> = {
  ...Object.fromEntries(expeditionRelics.map(r => [r.id, r.label!])),
  potion: '体力药剂 · 30%',
  'potion.full': '超级体力药剂 · 回满',
  'potion.rage': '高级怒气药剂 · 下一战开场怒气 +30',
  hourglass: '时沙之瓶 · 可锁品质重抽',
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
  ...Object.fromEntries(capsuleChoices.map(c => ['capsule.' + c.key, c.name + ' × ' + capsuleSupply[c.key].amount])),
}
export function rewardName(id: string) {
  return labels[id] ?? id
}
const attributes: Record<keyof GemPreview, string> = { power: '威力', rage: '怒耗', priority: '先制', accuracy: '命中' }
export function skillChanges(run: Run, reward: Reward, target: string) {
  const gem = reward.gem
  if (!gem || !reward.targets(run).includes(target)) return ''
  const [owner, ...parts] = target.split('/')
  const member = run.team.find(m => m.id === owner)
  if (!member) return ''
  const skill = parts.join('/')
  const before = gem.preview(member, skill)
  const after = gem.preview(member, skill, true)
  return (Object.keys(attributes) as (keyof GemPreview)[])
    .filter(k => before[k] !== after[k])
    .map(k => attributes[k] + ' ' + before[k] + ' → ' + after[k])
    .join(' · ')
}
export function skillUpgrades(member: Member, skill: string) {
  return Object.keys(member.gems)
    .filter(key => member.gems[key].includes(skill))
    .map(key => 'gem.' + key)
}
export function targetName(run: Run, target: string) {
  if (target === 'party') return '全队'
  const [key, ...rest] = target.split('/')
  const detail = rest.join('/')
  const member = run.team.find(m => m.id === key)
  return [
    member?.name,
    detail && (stats[detail] ?? (detail.includes('mark_emblem_') ? emblemName(detail) : skillName(detail))),
  ]
    .filter(Boolean)
    .join(' · ')
}
