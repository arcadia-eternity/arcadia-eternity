import type { ContentIndex } from '@arcadia-eternity/battle/engine'
import type { Journey, Member } from '../run/state'
import type { Reward } from '../rewards/catalog'
import { ordinaryMoves } from '../world/roster'
import { selectLoadout } from '../world/slots'

// ItemConfig 200301–305, 200308–312, 200332–333, 200352, 200360,
// 200368, 206541, 206547, 206556. Only explicit family branches are eligible.
const yiteStones = new Map([
  ['pet_fengyite', '飓风'],
  ['pet_dianyite', '闪电'],
  ['pet_bingyite', '冰霜'],
  ['pet_anyite', '暗影'],
  ['pet_guangyite', '光辉'],
  ['pet_feiyite', '飞翔'],
  ['pet_chongyite', '虫群'],
  ['pet_shayite', '沙暴'],
  ['pet_zhanyite', '战斗'],
  ['pet_longyite', '龙息'],
  ['pet_diyite', '地核'],
  ['pet_chaoyite', '超能'],
  ['pet_shenyite', '神秘'],
  ['pet_teyite', '特质'],
  ['pet_caoyite', '草本'],
  ['pet_shuiyite', '海洋'],
  ['pet_huoyite', '烈焰'],
])
const regions = new Map<string, readonly string[]>([
  ['pet_caoyite', ['grass']],
  ['pet_chongyite', ['grass', 'bug']],
  ['pet_shuiyite', ['water']],
  ['pet_huoyite', ['fire']],
  ['pet_zhanyite', ['fire']],
  ['pet_shayite', ['sand']],
  ['pet_feiyite', ['sand', 'fly']],
  ['pet_diyite', ['ground']],
  ['pet_shenyite', ['ground']],
  ['pet_anyite', ['ground', 'shadow']],
  ['pet_bingyite', ['ice']],
  ['pet_guangyite', ['ice']],
  ['pet_dianyite', ['fly']],
  ['pet_fengyite', ['wind']],
  ['pet_chaoyite', ['psychic']],
  ['pet_lanboni', ['fly']],
  ['pet_lanbojini', ['fly']],
  ['pet_lali', ['wind']],
  ['pet_falali', ['wind']],
])

interface Chip {
  stone: string
  from: string[]
  to: string
  level: number
}

// EvolvFlag 13, 17, 18, 26, 27 from PetConfig. The second step of
// 英菲 is a natural evolution, never a consumable reward.
const dragons: Chip[] = [
  { stone: '英菲', from: ['pet_yingfei'], to: 'pet_yingfeidi', level: 21 },
  { stone: '兰博', from: ['pet_lanbo'], to: 'pet_lanboni', level: 21 },
  { stone: '基尼', from: ['pet_lanboni'], to: 'pet_lanbojini', level: 41 },
  { stone: '展翼', from: ['pet_lafa'], to: 'pet_lali', level: 21 },
  { stone: '闪翼', from: ['pet_lali'], to: 'pet_falali', level: 41 },
]

export function naturalGrowth(edges: readonly { from: string; to: string; level: number }[]) {
  const blocked = new Map(dragons.map(item => [item.from[0], item.to]))
  return edges
    .filter(e => blocked.get(e.from) !== e.to)
    .map(e => (e.from === 'pet_yingfeidi' && e.to === 'pet_yingfeinidi' ? { ...e, level: 41 } : e))
}

function eligible(chip: Chip, m: Member) {
  return m.level >= chip.level && chip.from.includes(m.species)
}

function change(index: ContentIndex, nameOf: (id: string) => string, c: Journey, key: string, chip: Chip) {
  const m = c.run.team.find(p => p.id === key)
  if (!m || !eligible(chip, m)) throw Error('Unavailable evolution chip')
  const form = index.getSpecies(chip.to)
  let { skills, forgotten, unequipped } = m
  if (chip.to === 'pet_yite') {
    // Ordinary branch moves and the guest-only water move cannot cross. Unlocked
    // family moves stay available. Bindings on removed moves remain dormant.
    const common = ordinaryMoves(index, chip.to, m.level)
    const retained = new Set([...common, ...(c.profile.collection.yite?.hidden ?? [])])
    skills = skills.filter(k => retained.has(k))
    forgotten = forgotten?.filter(k => retained.has(k))
    unequipped = unequipped?.filter(k => retained.has(k))
    if (!skills.some(k => index.getSkill(k).power > 0)) {
      const attack = common.find(k => index.getSkill(k).power > 0)
      if (!attack) throw Error('Missing initial form attack')
      skills = selectLoadout(index, skills, [attack])
      forgotten = forgotten?.filter(k => k !== attack)
      unequipped = unequipped?.filter(k => k !== attack)
    }
  }
  const evolved: Member = {
    ...m,
    species: chip.to,
    name: nameOf(chip.to),
    skills,
    forgotten,
    unequipped,
    ability: form.ability[0],
    blessing: undefined,
    emblem: m.emblem && form.emblem.includes(m.emblem) ? m.emblem : undefined,
  }
  return { ...c, run: { ...c.run, team: c.run.team.map(p => (p.id === key ? evolved : p)) } }
}

function chipDefinitions(index: ContentIndex, branches?: ReadonlyMap<string, string>): Chip[] {
  const available = new Set(index.species.map(s => s.id))
  const destinations = [...yiteStones.keys()].filter(
    to => available.has(to) && (!branches || branches.get(to) === 'pet_yite'),
  )
  const result = dragons.filter(chip => available.has(chip.to) && available.has(chip.from[0]))
  if (available.has('pet_yite') && destinations.length) {
    for (const to of destinations) result.push({ stone: yiteStones.get(to)!, from: ['pet_yite'], to, level: 24 })
    result.push({ stone: '本源', from: destinations, to: 'pet_yite', level: 24 })
  }
  return result
}

export function chipRewards(
  index: ContentIndex,
  nameOf: (species: string) => string,
  branches?: ReadonlyMap<string, string>,
): Reward[] {
  return chipDefinitions(index, branches).map(chip => ({
    id: 'chip.' + chip.to,
    category: 'chip',
    favored: run => run.wins <= 56 && !!regions.get(chip.to)?.includes(run.path?.at(-1) ?? ''),
    rarity: chip.level === 41 ? 'epic' : 'rare',
    title: chip.stone + '之芯 · ' + nameOf(chip.to),
    detail: chip.to === 'pet_yite' ? '恢复原形 · 保留培养与招式改造' : '立即进化',
    targets: run => run.team.filter(m => eligible(chip, m)).map(m => m.id),
    apply: (c, target) => change(index, nameOf, c, target, chip),
  }))
}
