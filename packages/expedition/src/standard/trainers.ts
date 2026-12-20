import {
  battlePolicies,
  type BattlePolicy,
  type ContentIndex,
  type DecisionContext,
  type GameRng,
} from '@arcadia-eternity/battle/engine'
import { tactics as expeditionTactics, tacticsId } from './tactics'
import { trainerRoles } from '../run/state'
import { selectLoadout } from '../world/slots'
import { Category } from '@arcadia-eternity/const'
import type { World } from '../world/registry'
import type { Stop } from '../world/schedule'

interface LocalTrainer {
  readonly name: string
  readonly partner: string
  readonly opening: readonly string[]
}

// References use the standard pack's existing species and move IDs. Ordinary
// encounters keep their original level, team size and turn economy.
export const localTrainers: Readonly<Record<string, LocalTrainer>> = {
  grass: {
    name: '荆棘园丁 · 青棠',
    partner: 'pet_laaoye',
    opening: ['skill_zhongzinengliang', 'skill_nengliangshifang'],
  },
  water: { name: '巡潮员 · 泠川', partner: 'pet_dilante', opening: ['skill_ruodiangongji', 'skill_haixiaolianji'] },
  fire: { name: '焰林守卫 · 焦岩', partner: 'pet_xiuluosi', opening: ['skill_qili', 'skill_fenlitupo'] },
  sand: { name: '沙骑士 · 砾沙', partner: 'pet_dankejji', opening: ['skill_shazhidanke', 'skill_dankechongji'] },
  ground: {
    name: '探矿员 · 铜铃',
    partner: 'pet_geerxike',
    opening: ['skill_pofangchongzhuang', 'skill_manlichongzhuang'],
  },
  ice: { name: '冰脊哨兵 · 霁雪', partner: 'pet_hanbinggui', opening: ['skill_dongqiqianghua', 'skill_dongqichongji'] },
  fly: { name: '领航员 · 尾羽', partner: 'pet_kelipute', opening: ['skill_chubeidan', 'skill_kongkongdan'] },
  wind: { name: '观风师 · 云栖', partner: 'pet_haikui', opening: ['skill_taifengyubao', 'skill_liujitaifeng'] },
  bug: { name: '蜂巢斥候 · 虫鸣', partner: 'pet_qingfeng', opening: ['skill_fengwenzhike', 'skill_judafengci'] },
  psychic: { name: '驯狼师 · 星瞳', partner: 'pet_laikasiang', opening: ['skill_kuanghou', 'skill_paoxiaozhongji'] },
  shadow: { name: '月影巡使 · 夜阑', partner: 'pet_xiaoemo', opening: ['skill_emoqiyue', 'skill_diyuchongji'] },
}
const visitors = {
  novice: '见习赛尔 · 阿澈',
  collector: '精灵收藏家 · 莉塔',
  finalist: '争霸赛选手 · 泽宇',
}
type Role = (typeof trainerRoles)[number]

export function trainerStop(
  world: World,
  path: string[],
  chapter: number,
  local: number,
  level: number,
  rng: GameRng,
  expanded = false,
  eligible: (species: string) => boolean = () => true,
): Stop {
  const region = path[chapter]
  const area = world.region(region)
  const captain = localTrainers[region]
  if (!captain) throw Error('Missing standard trainer: ' + region)
  const first = world.spec.chapters[chapter].trainers[0] === local
  const trainer: Role =
    chapter === 0
      ? 'novice'
      : expanded && chapter === 5
        ? 'finalist'
        : first
          ? 'local'
          : chapter < 3
            ? 'collector'
            : 'finalist'
  const home = rng.shuffle([...area.common, ...area.uncommon])
  const away = rng.shuffle(path.slice(0, chapter).flatMap(key => world.region(key).uncommon))
  const signature = world.form(captain.partner, level)
  const picks = home.map(s => world.form(s.species, level))
  const rare = away.map(s => world.form(s.species, level))
  const candidates =
    trainer === 'collector'
      ? [...rare.slice(0, 1), ...picks]
      : trainer === 'finalist'
        ? [picks[0], signature, ...rare, ...picks]
        : [signature, ...picks]
  const roster = [...new Set(candidates)].filter(eligible).slice(0, expanded ? 2 : 2 + Math.floor(chapter / 3))
  if (expanded) {
    const size = [2, 3, first ? 3 : 4, first ? 4 : 5, 5, 6][chapter]
    const reserves = rng.shuffle(path.slice(0, chapter).flatMap(key => world.region(key).common))
    const pool = [...new Set([...candidates, ...rare, ...reserves.map(s => world.form(s.species, level))])]
    while (roster.length < size) {
      const types = new Set(roster.map(world.element))
      const available = pool.filter(id => eligible(id) && !roster.includes(id))
      const next = available.find(id => !types.has(world.element(id))) ?? available[0]
      if (!next) break
      roster.push(next)
    }
  }
  return {
    id: trainer === 'local' ? captain.name : visitors[trainer],
    trainer,
    kind: 'trainer',
    level,
    roster,
    region,
    location: home.find(s => s.species === captain.partner)?.location ?? home[0].location,
  }
}

// Every move comes from the current form. Reserve an affordable damaging
// action even when a collector has brought a rare support move.
export function trainerLoadout(index: ContentIndex, stop: Stop, species: string, slot: number, ordinary: string[]) {
  if (!stop.trainer) return ordinary
  const known = index.getSpecies(species).learnable_skills
  const opener = ordinary.find(key => {
    const move = index.getSkill(key)
    return move.power > 0 && move.rage <= 20
  })
  const signatures =
    slot === 0 && stop.trainer === 'collector'
      ? known
          .filter(s => s.hidden && index.getSkill(s.skill_id).category !== Category.Climax)
          .slice(0, 1)
          .map(s => s.skill_id)
      : localTrainers[stop.region].opening.filter(id =>
          known.some(s => s.skill_id === id && !s.hidden && s.level <= stop.level),
        )
  const pool = [...new Set([...signatures, ...(opener ? [opener] : []), ...ordinary.slice().reverse()])]
  return selectLoadout(index, pool)
}

function retreat(ctx: DecisionContext) {
  const options = ctx.actions.filter(a => a.type === 'switch-pet')
  return options.find(a => ctx.self.team.some(m => m.id === a.pet && m.currentHp * 2 > m.maxHp))
}
function combo(ctx: DecisionContext) {
  const marks = new Set(ctx.opponent.active.marks.filter(m => m.isActive).map(m => m.baseId as string))
  const held = new Set(ctx.self.active.marks.filter(m => m.isActive).map(m => m.baseId as string))
  return ctx.actions.find(a =>
    ctx
      .skill(a)
      ?.markRelations.some(m => m.operation === 'consume' && (m.target === 'self' ? held : marks).has(m.markId)),
  )
}
function tactics(role: Role): BattlePolicy {
  return {
    decide(ctx) {
      if (ctx.window === 'turn') {
        if (role === 'novice' && ctx.turn === 2) {
          const swap = retreat(ctx)
          if (swap) return swap
        }
        if (role === 'local' && ctx.turn <= 2 && ctx.self.activePet === ctx.self.team[0].id) {
          const move = ctx.self.active.skills?.[ctx.turn - 1]
          const choice = move && ctx.actions.find(a => ctx.skill(a)?.baseId === move.baseId)
          if (choice) return choice
        }
        if (role === 'collector' && ctx.turn === 1) {
          const signature = ctx.self.active.skills?.[0]
          const choice = signature && ctx.actions.find(a => ctx.skill(a)?.baseId === signature.baseId)
          if (choice) return choice
        }
        if (role === 'finalist') {
          const threat = ctx.opponent.active.marks.some(
            m => m.isActive && m.baseId.startsWith('stat_stage_') && m.baseId.endsWith('_up'),
          )
          const answer = ctx.actions.find(a =>
            ctx
              .skill(a)
              ?.operations.some(
                o =>
                  o.target !== 'self' &&
                  ((threat && (o.operation === 'clearStatStages' || o.operation === 'reverseStatStages')) ||
                    (ctx.opponent.rage >= 80 && o.operation === 'reduceRage')),
              ),
          )
          if (answer) return answer
          if (ctx.self.active.currentHp * 3 < ctx.self.active.maxHp) {
            const swap = retreat(ctx)
            if (swap) return swap
          }
        }
        const follow = combo(ctx)
        if (follow) return follow
      }
      return battlePolicies.offensive.decide(ctx)
    },
  }
}
export const trainerPolicy = (role: Role) => 'expedition/trainer/' + role
const styles = [...trainerRoles, 'wild', 'leader', 'champion'] as const
export const trainerPolicies = {
  ...Object.fromEntries(trainerRoles.map(role => [trainerPolicy(role), tactics(role)])),
  ...Object.fromEntries(styles.map(style => [tacticsId(style), expeditionTactics(style)])),
}
