import { contentText } from '@/i18n/serverContent'
import i18next from 'i18next'
import { gameplayName } from '@/i18n/environment'
import type { useGameDataStore } from '@/stores/gameData'
import {
  acquisitionCandy,
  friendshipPerCandy,
  clearCandyPerMember,
  capsuleChoices,
  capsuleSupply,
  type Benefits,
  type Run,
  type ExpeditionContent,
  type GemPreview,
  type Rarity,
  type Reward,
  expeditionRelics,
  type Member,
  type ModifierView,
  type starterRibbons,
} from '@arcadia-eternity/expedition'

export function ribbonLabel(ribbons: ReturnType<typeof starterRibbons>, family: string) {
  const record = ribbons.get(family)
  return record ? `出发通关 ${record.incomplete ? '至少 ' : ''}${record.count} 次` : '未获章'
}

export const candySources = `家族共享，每参战获胜 ${friendshipPerCandy} 次 +1。捕捉或招募 +${acquisitionCandy.capture}，孵化 +${acquisitionCandy.hatch}，通关时队内每只 +${clearCandyPerMember}。`

export function skillName(id: string) {
  return i18next.t(id + '.name', { ns: 'skill', defaultValue: id })
}
export function hatchDetail(content: ExpeditionContent, hatch: NonNullable<Run['report']>['hatched'][number]) {
  return [
    hatch.nature && gameplayName('nature', hatch.nature, content.index.getNature(hatch.nature).name),
    hatch.hidden && hiddenSkillName(content, hatch.family, hatch.hidden),
  ]
    .filter(Boolean)
    .join(' · ')
}

export function hiddenSkillName(content: ExpeditionContent, family: string, id: string) {
  const forms = content.hiddenForms(family, id)
  return forms && content.world
    ? skillName(id) + '（' + forms.map(content.world.name).join('、') + '专属）'
    : skillName(id)
}
export function emblemName(key: string) {
  return contentText('mark', key, 'name')
}
export const stats: Record<string, string> = {
  hp: '体力',
  atk: '物攻',
  def: '物防',
  spa: '特攻',
  spd: '特防',
  spe: '速度',
}

type GameData = ReturnType<typeof useGameDataStore>

export function elementName(id: string, data: GameData) {
  return gameplayName('element', id, data.getElement(id)?.name)
}

export function natureName(id: string, data: GameData) {
  return gameplayName('nature', id, data.getNature(id)?.name)
}

export const rarities: Record<Rarity, string> = {
  common: '普通',
  rare: '稀有',
  epic: '史诗',
  legendary: '传说',
  mythic: '神话',
}

export function itemName(item: Reward, data: GameData) {
  return item.nature ? '性格药剂 · ' + natureName(item.nature, data) : (item.title ?? rewardName(item.id))
}

const labels: Record<string, string> = {
  ...Object.fromEntries(expeditionRelics.map(r => [r.id, r.label])),
  'purse.3': '小袋赛尔豆',
  'purse.8': '大袋赛尔豆',
  ...Object.fromEntries(capsuleChoices.map(c => ['capsule.' + c.key, c.name + ' × ' + capsuleSupply[c.key].amount])),
}
export function rewardName(id: string) {
  return labels[id] ?? id
}
export function modifierTitle({ name, stacks, remaining, status }: ModifierView) {
  const title = stacks ? `${name} × ${stacks}` : name
  return [title, remaining && `剩余 ${remaining} 场`, status].filter(Boolean).join(' · ')
}
export const bagRun = Symbol('expedition-bag-run')
export function withRelicCost<T extends { rage: number }>(move: T, benefits?: Benefits) {
  return benefits?.rageDiscount ? { ...move, rage: Math.ceil(move.rage * 0.75) } : move
}
const attributes: Record<keyof GemPreview, string> = { power: '威力', rage: '怒耗', priority: '先制', accuracy: '命中' }
export function skillChanges(run: Run, reward: Reward, target: string, benefits: Benefits) {
  const gem = reward.gem
  if (!gem || !reward.targets(run).includes(target)) return ''
  const [owner, ...parts] = target.split('/')
  const member = run.team.find(m => m.id === owner)
  if (!member) return ''
  const skill = parts.join('/')
  const before = withRelicCost(gem.preview(member, skill), benefits)
  const after = withRelicCost(gem.preview(member, skill, true), benefits)
  return (Object.keys(attributes) as (keyof GemPreview)[])
    .filter(k => before[k] !== after[k])
    .map(k => attributes[k] + ' ' + before[k] + ' → ' + after[k])
    .join(' · ')
}
export function skillUpgrades(member: Member, skill: string) {
  return Object.keys(member.gems)
    .filter(key => member.gems[key].includes(skill))
    .map(key => 'aim.' + key)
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
