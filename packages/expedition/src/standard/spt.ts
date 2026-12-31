import type { BattlePolicy, ContentIndex, DecisionContext, DecisionSkill } from '@arcadia-eternity/battle/engine'
import {
  BattleMessageType,
  Category,
  Element,
  hasElement,
  ELEMENT_CHART,
  matchupMultiplier,
  RAGE_PER_TURN,
} from '@arcadia-eternity/const'
import { counterUrgency } from '@arcadia-eternity/expedition-assets/battle/standard/scoring'
import { planningContext } from '@arcadia-eternity/expedition-assets/battle/standard/planning'
import type { EncounterRules } from '../run/encounters'
import { climaxLevel, meetsMoveLevel, type Member } from '../run/member'
import { chapterFor } from '../world/registry'
import { moveValue } from './moveValue'
import { tactics } from './tactics'

export const sptId = 'expedition/challenge/spt'

// The route draws from four leaders at level 26, eight at 46 and all twelve from 66.
const tier = (level: number) => (level < 30 ? 'first' : level < climaxLevel ? 'second' : 'advanced')

export function sptEncounter(index: ContentIndex, enemy: Member, wins: number): EncounterRules {
  // Extend only the host's fighter. The encounter keeps the recruit's original loadout.
  const extraSkills = index
    .getSpecies(enemy.species)
    .learnable_skills.filter(
      m =>
        m.level <= enemy.level &&
        (!m.hidden || enemy.level >= climaxLevel) &&
        meetsMoveLevel(index, enemy.level, m.skill_id),
    )
    .map(m => m.skill_id)
  return {
    policy: sptId,
    history: { capacity: 256 },
    openingRage: 20 + Math.max(0, chapterFor(wins) - 1) * 10,
    lead: { extraSkills },
  }
}

type Fighter = DecisionContext['self']['active']
type Move = { skill: DecisionSkill } & ReturnType<typeof moveValue>
const mark = (p: Fighter, id: string) => p.marks.find(m => m.isActive && m.baseId === id)
const stages = (p: Fighter, direction: 'up' | 'down') =>
  p.marks
    .filter(m => m.isActive && m.baseId.startsWith('stat_stage_') && m.baseId.endsWith('_' + direction))
    .reduce((sum, m) => sum + m.stack, 0)

// The original SPT is level 20. Using the route's level 26 as the cutoff
// would put nearly every starter in range of repeated double damage.
function firstBulutuo(ctx: DecisionContext, recent: readonly string[]) {
  const user = ctx.self.active
  const weight = mark(user, 'mark_zengzhong')?.stack ?? 0
  const last = recent.at(-1)
  if (ctx.turn === 1) return ['skill_bianfei']
  if (last === 'skill_qilingruoxiao') return ['skill_bianfei']
  if (last === 'skill_tizhongyapo') return ['skill_yinghuazhifang']

  // Charge once before checking the new target, so the player can switch
  // after the first weight gain. Both branches share a single heavy attack.
  if (!recent.includes('skill_qilingruoxiao') && !recent.includes('skill_tizhongyapo')) {
    const underLevel = ctx.opponent.active.level < 20
    if (underLevel && weight === 1 && recent.at(-2) === 'skill_bianfei' && last === 'skill_chongfeng')
      return ['skill_qilingruoxiao', 'skill_zhongji']
    if (!underLevel && weight >= 2 && last === 'skill_bianfei') return ['skill_tizhongyapo']
    if (weight < 2 && ctx.turn >= 4 && user.currentHp > user.maxHp * 0.4 && last !== 'skill_bianfei')
      return ['skill_bianfei']
  }
  return [last === 'skill_chongfeng' ? 'skill_zhongji' : 'skill_chongfeng']
}

// Forecast repeats the next round's attack. Spending its 15 rage normally
// cancels the turn gain, so setting up one round too soon strands the climax.
function prepareForecast(ctx: DecisionContext, recent: readonly string[], moves: readonly Move[]) {
  const user = ctx.self.active
  const forecast = moves.find(m => m.skill.baseId === 'skill_yuzhiweilai')
  if (!forecast || recent.at(-1) === forecast.skill.baseId || user.currentHp <= user.maxHp * 0.4) return
  const climax = moves.find(m => m.skill.category === Category.Climax)
  const turnRage = ctx.self.rage + (user.stats?.ragePerTurn ?? RAGE_PER_TURN)
  if (climax) {
    // Take a likely knockout now. Give a healthy target a turn to react to the double cast.
    if (!climax.lethal && turnRage - forecast.skill.rage >= climax.skill.rage) return forecast.skill.baseId
    return
  }

  const goal = user.skills?.find(s => s.category === Category.Climax)?.rage
  if (goal && goal <= ctx.self.maxRage && turnRage - forecast.skill.rage < goal) {
    // A landed attack adds another 15. Don't count on the opponent attacking us.
    const builder = moves
      .filter(m => m.attack && m.skill.baseId !== recent.at(-1) && turnRage + 15 - m.skill.rage >= goal)
      .sort((a, b) => b.expected - a.expected)[0]
    if (builder) return builder.skill.baseId
  }
  if (!recent.slice(-3).includes(forecast.skill.baseId)) return forecast.skill.baseId
}

function priorities(ctx: DecisionContext, recent: readonly string[], moves: readonly Move[]) {
  const user = ctx.self.active
  const foe = ctx.opponent.active
  const self = (id: string) => mark(user, id)
  const target = (id: string) => mark(foe, id)
  const last = recent.at(-1)
  const healthy = user.currentHp > user.maxHp * 0.4
  const stage = tier(user.level)
  const first = stage === 'first'
  const advanced = stage === 'advanced'
  const resisted = (element: Element) => matchupMultiplier(ELEMENT_CHART, element, foe) < 1
  const shield = foe.marks.some(m => m.isActive && m.config.isShield)
  const highRage = ctx.opponent.rage >= 80
  const stageOf = (stat: string) =>
    (target('stat_stage_' + stat + '_up')?.stack ?? 0) - (target('stat_stage_' + stat + '_down')?.stack ?? 0)
  // Let a small boost stand. An imminent climax makes larger boosts more
  // urgent, while abandoning an earned follow-up costs an opportunity.
  const respond = (id: string, levels: number, followingUp = false) => {
    if (recent.slice(-2).includes(id) || !moves.some(m => m.skill.baseId === id)) return false
    const urgency = counterUrgency(levels, foe.currentHp / foe.maxHp, ctx.opponent.rage, followingUp)
    return urgency >= 3 || (urgency > 0 && ctx.randomInt(1, 3) <= urgency)
  }

  switch (user.speciesID) {
    case 'pet_bulutuo': {
      if (self('mark_shanghaizengjia')) return ['skill_quanliyiji', 'skill_zhongji']
      if (!self('mark_zengzhong') && healthy) return [advanced ? 'skill_tizhongbaozhang' : 'skill_bianfei']
      if (advanced && self('mark_zengzhong') && foe.currentHp <= foe.maxHp / 4) return ['skill_tuidao']
      const strike = stage === 'second' ? 'skill_tizhongyapo' : 'skill_tuidao'
      if (healthy && last === strike && !self('mark_zhifanghudun') && !recent.includes('skill_zhifanghudun'))
        return ['skill_zhifanghudun']
      if (
        advanced &&
        ctx.self.rage >= 85 &&
        self('mark_zhifanghudun') &&
        (self('mark_zengzhong')?.stack ?? 0) >= 2 &&
        foe.currentHp > 300 &&
        !recent.includes('skill_zhifangranshao')
      )
        return ['skill_zhifangranshao', strike]
      if (last === strike && foe.currentHp > foe.maxHp / 2)
        return [stage === 'second' ? 'skill_zhongji' : 'skill_tizhongzhishang', strike]
      return [strike]
    }
    case 'pet_maimaidi': {
      const needle = target('mark_maimaijinzhen')
      if (first) {
        // A single 50 HP bleed tick can take half of a first-chapter pet's life.
        if (ctx.turn === 1) return ['skill_zhuangji']
        if (!needle && last !== 'skill_maimaijinzhen') return ['skill_maimaijinzhen']
        if (last === 'skill_zhuangji') return ['skill_zhenci']
        return ['skill_zhuangji']
      }
      if (
        needle &&
        !healthy &&
        foe.currentHp > foe.maxHp / 2 &&
        !self('mark_huifu_50_per_turn') &&
        !recent.includes('skill_shouhuijinzhen')
      )
        return ['skill_shouhuijinzhen', 'skill_qianyinjinzhen']
      if (target('mark_maidijinzhen') || target('mark_liuxie') || (!needle && foe.currentHp < foe.maxHp / 3))
        return ['skill_jinzhenlianfa']
      if (!needle) return ['skill_maimaijinzhen', 'skill_jinzhenlianfa']
      if (self('mark_mingzhongxiajiang')) return ['skill_juxingjinzhen', 'skill_qianyinjinzhen']
      if (foe.currentHp <= 3 * 50 || resisted(Element.Grass)) return ['skill_bachujinzhen', 'skill_jinzhenlianfa']
      if (stage === 'second' && last !== 'skill_qianyinjinzhen') return ['skill_qianyinjinzhen']
      return ['skill_maidijinzhen', 'skill_bachujinzhen', 'skill_qianyinjinzhen']
    }
    case 'pet_akanasi': {
      if (first && (ctx.turn === 1 || last === 'skill_hailangzhenji')) return ['skill_paida', 'skill_hailang']
      if (advanced && highRage && !self('mark_fantan') && !recent.includes('skill_fansheshuidun'))
        return ['skill_fansheshuidun']
      if (advanced && respond('skill_jishuichuanliu', stageOf('def') - stageOf('spd'), !!self('mark_shuiwenzhenji')))
        return ['skill_jishuichuanliu', 'skill_xushuipao']
      if (!self('mark_shuiwenzhenji')) return ['skill_shuiwenzhenji']
      if (
        !first &&
        user.currentHp > user.maxHp * 0.65 &&
        !self('mark_shuiwenpingzhang') &&
        !self('mark_shanghaizengjia') &&
        !recent.includes('skill_shuiwenpingzhang')
      )
        return ['skill_shuiwenpingzhang', 'skill_pubuzhenji', 'skill_shentouzhenji']
      return ['skill_pubuzhenji', 'skill_shentouzhenji', 'skill_hailangzhenji']
    }
    case 'pet_huokenuer': {
      if (first && ctx.turn === 1) return ['skill_lizhua']
      if (!first && resisted(Element.Fire)) {
        if (self('mark_teshushanghaizengjia')) return ['skill_zhenfa']
        if (self('mark_wulishanghaizengjia')) return ['skill_julizhizhua']
      }
      if (self('mark_teshushanghaizengjia')) return ['skill_huoshanpenfa', 'skill_zhenfa', 'skill_huoqiu']
      if (self('mark_wulishanghaizengjia')) return ['skill_rongyanchuanci', 'skill_lizhua']
      if (last === 'skill_huoshanpenfa' || last === 'skill_huoqiu' || stage === 'second')
        return ['skill_yanbao', 'skill_gaowenhuohuan']
      return ['skill_yanzhizhua', 'skill_guntangchongji']
    }
    case 'pet_shahuangniao': {
      const turns = self('mark_shahezhili')?.duration ?? 0
      if (advanced && (resisted(Element.Desert) || self('mark_mingzhongxiajiang')))
        return ['skill_shahuangshuangshan', 'skill_shahuangzhiqu']
      // With three turns left the 35% base accuracy gains another 75%.
      if (advanced && turns === 3) return ['skill_shazhihaixiao', 'skill_shachenfengbao']
      if (turns >= 3) return ['skill_shachenfengbao']
      return turns === 2 ? ['skill_zhimingshamo'] : ['skill_shahezhiguang']
    }
    case 'pet_juchuimogu': {
      const turns = target('mark_pofang')?.duration ?? 0
      if (foe.currentHp <= 100 && !shield) return ['skill_liuxingchui', 'skill_miaozhuntuji']
      if (advanced && !self('mark_liuxingdun') && respond('skill_liuxingdun', stageOf('spa'), turns >= 3))
        return ['skill_liuxingdun']
      if (!turns) return ['skill_pofangyiji']
      if (turns >= 3)
        return resisted(Element.Ground)
          ? ['skill_julietuji', 'skill_lieshichuanci']
          : ['skill_suishituji', 'skill_julietuji']
      return !target('mark_liuxie') ? ['skill_lieshichuanci'] : ['skill_suishituji']
    }
    case 'pet_kaniya': {
      const attack = stage === 'second' ? 'skill_xuehuafeiwu' : 'skill_xiubaixue'
      if (
        !healthy &&
        !self('mark_xuezhiwaiyi') &&
        !recent.includes('skill_xuezhiwaiyi') &&
        foe.currentHp > foe.maxHp / 2
      )
        return ['skill_xuezhiwaiyi', attack]
      if (advanced && resisted(Element.Ice) && !target('mark_anfu'))
        return ['skill_ningjuguangbo', 'skill_jiqichongji', 'skill_lieshantuji']
      if (!target('mark_anfu')) {
        if (!healthy || foe.currentHp < foe.maxHp / 2) return [attack]
        if (last === 'skill_anfuzhichu' || target('mark_dongshang')) return ['skill_bingdongzhichu', attack]
        return ['skill_anfuzhichu']
      }
      if (
        !target('mark_dongshang') &&
        !target('mark_mianyibuliang') &&
        !hasElement(foe, Element.Ice) &&
        last !== 'skill_feixue' &&
        foe.currentHp > foe.maxHp / 2
      )
        return ['skill_feixue']
      return [attack]
    }
    case 'pet_feiyasi': {
      if (
        advanced &&
        !self('mark_fenshen') &&
        !recent.includes('skill_fenshenshu') &&
        ['mark_zhongdu', 'mark_liuxie', 'mark_dongshang', 'mark_tangshang'].some(self)
      )
        return ['skill_fenshenshu']
      // Stay on the same attack through its second attempt to trigger the boost.
      const physical = ['skill_tiankongliechong', 'skill_xiangtianchong']
      const special = ['skill_tiankongzhiwu', 'skill_xiangtianzhu']
      if (last && last !== recent.at(-2) && (physical.includes(last) || special.includes(last))) return [last]
      if (stage === 'second' && !self('stat_stage_spe_up')) return ['skill_kongzhiguiji']
      return (user.stats?.atk ?? 0) >= (user.stats?.spa ?? 0) ? physical : special
    }
    case 'pet_kaduosi': {
      if (self('mark_yuzhiweilai_lianji')) {
        if (stageOf('def') > stageOf('spd') || self('stat_stage_atk_down'))
          return ['skill_qiangjingfengren', 'skill_erduanfengren']
        if (respond('skill_pogongfengqie', stageOf('atk'))) return ['skill_pogongfengqie']
        if (respond('skill_wajiefengren', stageOf('spa'))) return ['skill_wajiefengren']
      } else {
        const setup = prepareForecast(ctx, recent, moves)
        if (setup) return [setup]
        if (last === 'skill_qianggongfengqie') return ['skill_erduanfengren', 'skill_gaosufengren']
      }
      return ['skill_qianggongfengqie', 'skill_erduanfengren']
    }
    case 'pet_temiti':
      if (stages(user, 'down') >= 2 && last !== 'skill_efeiwu') return ['skill_efeiwu']
      if (ctx.self.rage < 20 && !self('mark_chongnu')) return ['skill_chongnu']
      if (healthy && !self('mark_yuhua') && !recent.includes('skill_yuhua')) return ['skill_yuhua']
      if (respond('skill_jingqiangxi', stages(foe, 'up'), !!self('mark_eqiming'))) return ['skill_jingqiangxi']
      if ([Element.Fire, Element.Flying, Element.Ice, Element.Shadow, Element.Fighting].some(e => hasElement(foe, e)))
        return ['skill_yueyixi']
      return self('mark_eqiming') ? ['skill_yueyixi'] : ['skill_eqiming']
    case 'pet_fanerni': {
      if ((target('mark_lingnengxukong')?.stack ?? 0) >= 2) return ['skill_xukongbaolie']
      if (respond('skill_junengliandan', stages(foe, 'up'), !!self('mark_jinnian'))) return ['skill_junengliandan']
      if (stages(user, 'down') && healthy && !self('mark_nianlidun')) return ['skill_nianlidun']
      if (target('mark_mianyibuliang')) return ['skill_lingnengyinbao', 'skill_jushi']
      if (self('mark_jinnian') && healthy) return ['skill_wujinzhiyuan']
      // Two non-damaging turns are too costly into a type disadvantage.
      const threatened = (foe.elements ?? [foe.element]).some(e => matchupMultiplier(ELEMENT_CHART, e, user) > 1)
      if (healthy && !threatened && !target('mark_lingnengxukong') && !recent.includes('skill_jinnian'))
        return ['skill_jinnian']
      if (!target('mark_lingnengxukong')) return ['skill_lingnengyinbao', 'skill_jushi']
      return ['skill_shinengyazhi', 'skill_jushi']
    }
    case 'pet_salaier': {
      const malice = self('mark_xienian')?.stack ?? 0
      if (target('mark_miwang') && malice >= foe.currentHp) return ['skill_mingbianshifei']
      // Reversing a debuff helps the target. Count only the net physical advantage.
      if (
        (shield && last !== 'skill_gexiefanzheng') ||
        respond('skill_gexiefanzheng', stageOf('atk') + stageOf('def'), !!malice && !self('stat_stage_atk_up'))
      )
        return ['skill_gexiefanzheng']
      if (!malice) return ['skill_shijianwane']
      if (!healthy && malice >= 150 && !recent.includes('skill_xuanpinkongying')) return ['skill_xuanpinkongying']
      if (!self('stat_stage_atk_up')) return ['skill_xiaomodunxie']
      if (malice >= 200 && ctx.self.rage < 40) return ['skill_nifoudixian']
      if (malice >= foe.currentHp / 2 && !target('mark_miwang')) return ['skill_renxinpoce']
      return ['skill_xiaomodunxie']
    }
    default:
      return []
  }
}

const fallback = tactics('leader')
export const sptPolicy: BattlePolicy = {
  decide(input) {
    if (input.window !== 'turn' && input.window !== 'switch-skill') return fallback.decide(input)
    const ctx = planningContext(input)
    const user = ctx.self.active
    const foe = ctx.opponent.active
    const recent =
      ctx
        .readHistory?.({ type: BattleMessageType.SkillUse, actorId: user.id })
        .messages.flatMap(m => (m.type === BattleMessageType.SkillUse ? [m.data.baseSkill] : [])) ?? []
    const first = tier(user.level) === 'first'
    const opener = first && user.speciesID === 'pet_bulutuo' ? firstBulutuo(ctx, recent) : undefined
    const usable = (skill: DecisionSkill) => {
      if (skill.power > 0 && skill.effectiveness === 0) return false
      if (opener)
        return opener.includes(skill.baseId) || skill.baseId === 'skill_chongfeng' || skill.baseId === 'skill_zhongji'
      if (first && skill.baseId === 'skill_yuhe') return false
      if (skill.baseId === 'skill_shouhuijinzhen')
        return (
          !!mark(foe, 'mark_maimaijinzhen') && !mark(user, 'mark_huifu_50_per_turn') && !recent.includes(skill.baseId)
        )
      if (skill.baseId === 'skill_bachujinzhen')
        // Don't restart the three bleed ticks on each replacement.
        return (
          !first &&
          !!mark(foe, 'mark_maimaijinzhen') &&
          !mark(foe, 'mark_liuxie') &&
          !mark(foe, 'mark_mianyibuliang') &&
          !recent.slice(-3).includes(skill.baseId)
        )
      if (skill.baseId === 'skill_maidijinzhen')
        return !!mark(foe, 'mark_maimaijinzhen') && !mark(foe, 'mark_maidijinzhen')
      return true
    }
    const moves = ctx.actions.flatMap(action => {
      const skill = ctx.skill(action)
      if (!skill || !usable(skill)) return []
      const value = moveValue(user, foe, skill, ctx.self.rage)
      return [{ action, skill, ...value }]
    })
    // Memory copies the previous skill's base id and category into a 10-rage
    // slot. Prefer the copy even when the original is also affordable.
    if (user.speciesID === 'pet_feiyasi') moves.sort((a, b) => a.skill.rage - b.skill.rage)
    const plan = opener ?? priorities(ctx, recent, moves)
    const next = plan.map(id => moves.find(m => m.skill.baseId === id)).find(Boolean)
    const climax = moves.find(m => m.skill.category === Category.Climax)
    // Don't waste a copied climax on a weaker hit at the same priority.
    // Save the full-price original for a fresh target when possible.
    const memory =
      user.speciesID === 'pet_feiyasi' &&
      climax &&
      user.skills?.some(s => s.baseId === climax.skill.baseId && s.rage > climax.skill.rage)
    const useClimax = memory || user.speciesID === 'pet_kaduosi'
    // The generic estimate assumes neutral defense. With a full learnset it
    // often calls a cheap starter move lethal against a bulky evolved target.
    const attacks = moves
      .filter(m => m.attack && m.skill.baseId !== 'skill_jingqiangxi' && m.skill.baseId !== 'skill_gexiefanzheng')
      .sort((a, b) => b.score - a.score)
    const finish =
      !first &&
      foe.currentHp <= foe.maxHp / 4 &&
      attacks
        .filter(m => m.lethal && (m.skill.category !== Category.Climax || (useClimax && m === climax)))
        .sort(
          (a, b) =>
            b.skill.priority - a.skill.priority ||
            Number(b.skill.sureHit) - Number(a.skill.sureHit) ||
            b.expected - a.expected,
        )[0]
    if (finish && next && (next.skill.baseId === 'skill_tuidao' || next.skill.baseId === 'skill_mingbianshifei'))
      return next.action
    if (finish) return finish.action
    // A full bar can arrive on the same hit that set up a stronger follow-up.
    const id = next?.skill.baseId
    const keepCombo =
      id === 'skill_yuzhiweilai' ||
      id === 'skill_mingbianshifei' ||
      (id === 'skill_xiaomodunxie' && !mark(user, 'stat_stage_atk_up')) ||
      (id === 'skill_huoshanpenfa' && mark(user, 'mark_teshushanghaizengjia')) ||
      (id === 'skill_rongyanchuanci' && mark(user, 'mark_wulishanghaizengjia'))
    if (climax && !keepCombo) return climax.action
    return (
      next?.action ??
      attacks[0]?.action ??
      moves[0]?.action ??
      ctx.actions.find(a => a.type === 'do-nothing') ??
      fallback.decide(ctx)
    )
  },
}
