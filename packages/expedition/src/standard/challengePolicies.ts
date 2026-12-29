import type { BattlePolicy, DecisionContext } from '@arcadia-eternity/battle/engine'
import { Element, matchupMultiplier, ELEMENT_CHART } from '@arcadia-eternity/const'
import type { EncounterRules } from '../run/encounters'
import { tactics, tacticsId } from './tactics'

type Challenge = EncounterRules & { policy: string }
type Fighter = DecisionContext['self']['active']
const marked = (pet: Fighter, id: string) => pet.marks.some(m => m.isActive && m.baseId === id)
const healthy = (pet: Fighter) => pet.currentHp > pet.maxHp / 2
const boosted = (pet: Fighter, direction: 'up' | 'down') =>
  pet.marks.some(m => m.isActive && m.baseId.startsWith('stat_stage_') && m.baseId.endsWith('_' + direction))

export const competitive = { policy: tacticsId('finalist') }
export const pressure = { policy: 'expedition/challenge/pressure' }
export const formation = { policy: 'expedition/challenge/formation' }
export const kaiserDuel: Challenge = {
  policy: 'expedition/challenge/kaiser',
  loadout: () => [
    'skill_yandidezizun',
    'skill_huanghuo',
    'skill_kaisazhiyan',
    'skill_feihongjiaoyanzhen',
    'skill_yandihuangyanshan',
  ],
}
export const lakeTrial: Challenge = {
  policy: 'expedition/challenge/lake',
  loadout: () => ['skill_guangzhili', 'skill_guangzhiquan', 'skill_guangliechong', 'skill_guangdan'],
}
const light = ['skill_jiguang', 'skill_jueying']
const fang = ['skill_baiyapo', 'skill_heiyapo']
export const twins: Challenge = {
  policy: 'expedition/challenge/twins',
  loadout: (_, slot) =>
    slot === 0
      ? [light[0], fang[0], 'skill_juguangzhan', 'skill_renzhezhixin']
      : [light[1], fang[1], 'skill_mieyingzhan', 'skill_wuzhezhixin'],
}
const gems = ['skill_hongbaoshizhiguang', 'skill_lanbaoshizhili']
export const gemDuo: Challenge = {
  policy: 'expedition/challenge/gems',
  loadout: (_, slot) => [gems[slot]],
}

// Both actors decide before any move resolves. Reconstruct the same plan from
// visible slots and rage, without retaining a choice across turns or saves.
function pairPolicy(
  plan: (ctx: DecisionContext, slot: number, partnerRage: number) => string | undefined,
  fallback = tactics('wild'),
): BattlePolicy {
  return {
    decide(ctx) {
      const other = ctx.self.activePets?.find(p => p.id !== ctx.self.active.id)
      const slot = ctx.self.team.findIndex(p => p.id === ctx.self.active.id)
      if (ctx.window === 'turn') {
        const move = plan(ctx, slot, other?.rage ?? 0)
        const action = ctx.actions.find(a => a.type === 'use-skill' && ctx.skill(a)?.baseId === move)
        if (action && ctx.skill(action)!.effectiveness > 0) return action
      }
      return fallback.decide(ctx)
    },
  }
}

const twinPolicy = pairPolicy((ctx, slot, rage) => {
  const foe = ctx.opponent.active
  const effective = (element: Element) => matchupMultiplier(ELEMENT_CHART, element, foe)
  const canBite = Math.min(ctx.self.rage, rage) >= 20 && effective(Element.Fighting) > 0
  const canFlash = Math.min(ctx.self.rage, rage) >= 15 && effective(Element.Light) > 0 && effective(Element.Shadow) > 0
  const biteBonus = marked(foe, slot === 0 ? 'mark_baiya' : 'mark_heiya')
  const flashBonus = marked(foe, slot === 0 ? 'mark_jueying' : 'mark_jiguang')
  if (!canBite && !canFlash) {
    if (biteBonus && ctx.self.rage >= 20) return fang[slot]
    if (flashBonus) return light[slot]
    return
  }
  if (!canFlash) return fang[slot]
  if (!canBite) return light[slot]
  if (marked(foe, 'mark_baiya') || marked(foe, 'mark_heiya')) return fang[slot]
  if (marked(foe, 'mark_jueying') || marked(foe, 'mark_jiguang')) return light[slot]
  const defended = marked(foe, 'stat_stage_def_up') || marked(foe, 'stat_stage_spd_up')
  return !defended && effective(Element.Fighting) >= 1 && (foe.currentHp > 300 || boosted(foe, 'down'))
    ? fang[slot]
    : light[slot]
})
const gemPolicy = pairPolicy(
  (ctx, slot, rage) => {
    if (rage >= 15 || marked(ctx.opponent.active, slot === 0 ? 'mark_lanbaoshi' : 'mark_hongbaoshi')) return gems[slot]
  },
  tactics('wild', (_, skill) => (gems.includes(skill.baseId) ? -100 : 0)),
)

const sins: Record<string, string[]> = {
  moliya: ['yingziboduo', 'yingzhichu'],
  bulimiya: ['rougou', 'shihun'],
  yilita: ['moguiqiyue', 'anyingchongji'],
  tairuinasi: ['wulizhiyan', 'jueqingdaji'],
  aiersasi: ['fennuxuantie', 'fennuxingchui'],
  hanniba: ['heixi', 'shunxi'],
  yilidan: ['guilian', 'liemoxueyin', 'jianqie'],
}
const ns = 'seven-purgatories-community:'
const skillPrefix = ns + 'skill_'
export const purgatoryTrial: Challenge = {
  policy: 'expedition/challenge/purgatory',
  loadout: (enemy, _, index) => {
    const preferred = sins[enemy.species.slice((ns + 'pet_').length)] ?? []
    const moves = index.getSpecies(enemy.species).learnable_skills
    return preferred
      .map(k => skillPrefix + k)
      .filter(id => moves.some(m => m.skill_id === id && !m.hidden && m.level <= enemy.level))
  },
}
export const challengePolicies: Record<string, BattlePolicy> = {
  [twins.policy]: twinPolicy,
  [gemDuo.policy]: gemPolicy,
  [pressure.policy]: tactics('wild', (_, skill) => (skill.power > 0 ? 45 : -30)),
  [formation.policy]: tactics('wild', (ctx, skill, user) => {
    const ally = ctx.self.activePets?.find(p => p.id !== user.id)
    if (!ally) return 0
    const support = ctx.self.team.findIndex(p => p.id === user.id) % 2 === 0
    if (!support || !healthy(ctx.opponent.active)) return skill.power > 0 ? 35 : -25
    if (
      !boosted(ctx.opponent.active, 'down') &&
      skill.operations.some(o => o.operation === 'changeStatStage' && o.direction === 'down' && o.target !== 'self')
    )
      return 55
    return 0
  }),
  [kaiserDuel.policy]: tactics('wild', (ctx, skill, user) => {
    const foe = ctx.opponent.active
    if (skill.baseId === 'skill_huanghuo' && foe.marks.some(m => m.isActive && m.config.isShield)) return 105
    if (skill.baseId === 'skill_yandidezizun')
      return !marked(user, 'stat_stage_spa_up') && healthy(foe) && ctx.self.rage < 100 ? 65 : -100
    if (skill.baseId === 'skill_kaisazhiyan' && marked(foe, 'stat_stage_spd_up')) return 55
    if (skill.baseId === 'skill_feihongjiaoyanzhen' && marked(foe, 'mark_shaoshang') && ctx.self.rage < 100) return 50
    return 0
  }),
  [lakeTrial.policy]: tactics('leader', (ctx, skill, user) => {
    if (skill.baseId === 'skill_guangzhiquan') return !healthy(user) && ctx.turn % 2 === 0 ? 100 : -100
    if (skill.baseId === 'skill_guangzhili') return healthy(user) && !boosted(user, 'up') ? 90 : -100
    return 0
  }),
  [purgatoryTrial.policy]: tactics('leader', (ctx, skill, user) => {
    const foe = ctx.opponent.active
    switch (skill.baseId.slice(skillPrefix.length)) {
      case 'yingziboduo':
        return marked(foe, ns + 'mark_wuying') ? -80 : 90
      case 'yingzhichu':
        return marked(user, ns + 'mark_yingzi') ? 60 : 0
      case 'rougou':
        return healthy(user) ? 0 : 40
      case 'moguiqiyue':
        return marked(user, ns + 'mark_moguiqiyue') ? -100 : 85
      case 'anyingchongji':
        return marked(user, ns + 'mark_moguiqiyue') ? 55 : 0
      case 'wulizhiyan':
        return boosted(foe, 'down') ? 0 : 75
      case 'jueqingdaji':
        return boosted(foe, 'down') ? 65 : 0
      case 'fennuxingchui':
      case 'fennuxuantie':
        return ctx.self.rage / 2
      case 'heixi':
        return healthy(user) ? 45 : 0
      case 'shunxi':
        return healthy(user) ? 0 : 60
      case 'liemoxueyin':
        return marked(foe, ns + 'mark_liemoxueyin') ? -100 : 45
      case 'jianqie':
        return marked(foe, ns + 'mark_liemoxueyin') ? 70 : 0
      case 'guilian':
        return boosted(user, 'up') ? -90 : 75
    }
    return 0
  }),
}
