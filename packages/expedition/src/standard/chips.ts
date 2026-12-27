import type { ContentIndex } from '@arcadia-eternity/battle/engine'
import type { Journey, Member } from '../run/state'
import type { ExpeditionContent } from '../content'
import type { Reward } from '../rewards/catalog'
import { ordinaryMoves } from '../world/roster'
import { growthReport } from '../run/report'
import { selectLoadout } from '../world/slots'
import { unlockYiteBrawl } from './yiteBrawlTrial'

// ItemConfig 200301–305, 200308–312, 200331–333, 200352, 200360,
// 200368, 206541, 206547, 206556. Only explicit family branches are eligible.
export const yiteStones: ReadonlyMap<string, string> = new Map([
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

// EvolvFlag 13, 17, 18, 19, 26, 27 from PetConfig. The second step of
// 英菲 is a natural evolution, never a consumable reward.
const chipEvolutions: Omit<Chip, 'level'>[] = [
  { stone: '尼古', from: ['pet_nilu'], to: 'pet_nigulasi' },
  { stone: '英菲', from: ['pet_yingfei'], to: 'pet_yingfeidi' },
  { stone: '兰博', from: ['pet_lanbo'], to: 'pet_lanboni' },
  { stone: '基尼', from: ['pet_lanboni'], to: 'pet_lanbojini' },
  { stone: '展翼', from: ['pet_lafa'], to: 'pet_lali' },
  { stone: '闪翼', from: ['pet_lali'], to: 'pet_falali' },
]

export function naturalGrowth(edges: readonly { from: string; to: string; level: number }[]) {
  const blocked = new Map(chipEvolutions.map(item => [item.from[0], item.to]))
  return edges.filter(e => blocked.get(e.from) !== e.to)
}

function eligible(chip: Chip, m: Member) {
  return m.level >= chip.level && chip.from.includes(m.species)
}

function change(
  index: ContentIndex,
  nameOf: (id: string) => string,
  c: Journey,
  key: string,
  chip: Chip,
  content?: ExpeditionContent,
) {
  const m = c.run.team.find(p => p.id === key)
  if (!m || !eligible(chip, m)) throw Error('Unavailable evolution chip')
  const form = index.getSpecies(chip.to)
  let { skills, forgotten, unequipped } = m
  if (chip.to === 'pet_yite') {
    // Branch moves leave the loadout, but their unlocks and gem bindings survive.
    const common = ordinaryMoves(index, chip.to, m.level)
    const retained = new Set([...common, ...(m.taught ?? [])])
    skills = skills.filter(k => retained.has(k))
    forgotten = forgotten?.filter(k => retained.has(k))
    unequipped = unequipped?.filter(k => retained.has(k))
    if (!skills.some(k => index.getSkill(k).power > 0)) {
      const attack = common.find(k => index.getSkill(k).power > 0)
      if (!attack) throw Error('Missing initial form attack')
      const previous = skills
      skills = selectLoadout(index, skills, [attack])
      for (const move of previous) {
        if (m.taught?.includes(move) && !skills.includes(move)) forgotten = [...(forgotten ?? []), move]
      }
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
  const report = c.run.report
  const family = content?.forSpecies(chip.to)
  const inherited =
    content && family && content.branchForms(family.id)?.includes(chip.to)
      ? c.profile.collection[family.id].hidden.filter(id => content.canInherit(chip.to, id))
      : []
  const nextReport =
    c.run.slotRules && content
      ? {
          ...report,
          income: report?.income ?? 0,
          tickets: report?.tickets ?? {},
          hatched: report?.hatched ?? [],
          growth: [
            ...(report?.growth.filter(row => row.member !== key) ?? []),
            growthReport(
              content,
              m,
              evolved,
              report?.growth.find(row => row.member === key),
              inherited,
            ),
          ],
        }
      : report
  const next = {
    ...c,
    run: {
      ...c.run,
      team: c.run.team.map(p => (p.id === key ? evolved : p)),
      ...(nextReport && { report: nextReport }),
    },
  }
  return content && chip.to === 'pet_zhanyite' ? unlockYiteBrawl(content, next) : next
}

export type ChipLevels = ReadonlyMap<string, { from: string; level: number }>

function chipDefinitions(index: ContentIndex, levels: ChipLevels): Chip[] {
  const available = new Set(index.species.map(s => s.id))
  const result: Chip[] = []
  for (const chip of chipEvolutions) {
    const edge = levels.get(chip.to)
    if (edge?.from === chip.from[0] && available.has(chip.to) && available.has(edge.from))
      result.push({ ...chip, level: edge.level })
  }
  const destinations: string[] = []
  if (available.has('pet_yite')) {
    for (const [to, stone] of yiteStones) {
      const edge = levels.get(to)
      if (edge?.from !== 'pet_yite' || !available.has(to)) continue
      destinations.push(to)
      result.push({ stone, from: [edge.from], to, level: edge.level })
    }
    if (destinations.length)
      result.push({ stone: '本源', from: destinations, to: 'pet_yite', level: levels.get(destinations[0])!.level })
  }
  return result
}

export function chipRewards(index: ContentIndex, nameOf: (species: string) => string, levels: ChipLevels): Reward[] {
  return chipDefinitions(index, levels).map(chip => ({
    id: 'chip.' + chip.to,
    category: 'chip',
    favored: run => run.wins <= 56 && !!regions.get(chip.to)?.includes(run.path?.at(-1) ?? ''),
    rarity: chip.level === 41 ? 'epic' : 'rare',
    title: chip.stone + '之芯 · ' + nameOf(chip.to),
    detail: chip.to === 'pet_yite' ? '恢复原形 · 保留培养与招式改造' : '立即进化',
    targets: run => run.team.filter(m => eligible(chip, m)).map(m => m.id),
    apply: (c, target, _benefits, content) => change(index, nameOf, c, target, chip, content),
  }))
}
