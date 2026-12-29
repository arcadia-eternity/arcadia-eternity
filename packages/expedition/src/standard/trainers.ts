import type { GameRng } from '@arcadia-eternity/battle/engine'
import { tactics, tacticsId } from './tactics'
import { trainerRoles } from '../run/state'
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
  eligible: (species: string) => boolean = () => true,
): Stop {
  const region = path[chapter]
  const area = world.region(region)
  const captain = localTrainers[region]
  if (!captain) throw Error('Missing standard trainer: ' + region)
  const first = world.spec.chapters[chapter].trainers[0] === local
  const trainer: Role =
    chapter === 0 ? 'novice' : chapter === 5 ? 'finalist' : first ? 'local' : chapter < 3 ? 'collector' : 'finalist'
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
  const roster = [...new Set(candidates)].filter(eligible).slice(0, 2)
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

export const leaderMoves: Readonly<Record<string, readonly string[]>> = {
  pet_temiti: ['skill_yuhua', 'skill_eqiming'],
  pet_fanerni: ['skill_wujinzhiyuan', 'skill_shinengyazhi'],
  pet_salaier: ['skill_shijianwane', 'skill_xiaomodunxie'],
}
const styles = [...trainerRoles, 'wild', 'leader', 'champion'] as const
// Only the named leader policy follows a scripted opening. Other encounters
// with the same species use the ordinary effect-based evaluation.
const leader = tactics('leader', (ctx, skill, user) =>
  leaderMoves[user.speciesID]?.[ctx.turn - 1] === skill.baseId ? 100 : 0,
)
export const trainerPolicies = Object.fromEntries(
  styles.map(style => [tacticsId(style), style === 'leader' ? leader : tactics(style)]),
)
