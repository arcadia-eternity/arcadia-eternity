import type { Roster } from './roster'
import type { Run } from './run'
import { regions, type Region } from './world'

const signatures: Record<number, string[]> = {
  17: ['bianfei', 'tizhongyapo'],
  57: ['maimaijinzhen', 'qianyinjinzhen'],
  31: ['shuiwenzhenji', 'fansheshuidun'],
  36: ['reliqian', 'huoyantuxi'],
  38: ['jiare', 'huoshanpenfa'],
  80: ['liuxingchui', 'liuxingdun'],
  82: ['shachen', 'shazhiwang'],
  127: ['hanlengzhichu', 'bingdongzhichu'],
  157: ['xiangyuqie', 'yuhuachong'],
  301: ['shengmingtongdao', 'jinghuahuti', 'shengminghongliu'],
  302: ['xuemaijiliu', 'xueyi', 'xuemainiliu'],
  303: ['jihuozhisu', 'bumielieyan', 'fenhuotianqu'],
  304: ['qinlingdongjie', 'bingdongkongjian', 'tianhandidong'],
  305: ['shashipifu', 'shalinglizhao', 'shapubaimuzang'],
  306: ['diyuehujia', 'dixian', 'shanbengdilie'],
  307: ['linghua', 'lingyikongbu', 'lingyibenxi'],
  739: ['tafeng', 'jufengjie', 'jufenglongjuan'],
  740: ['jichongsha', 'chongqunqinshi', 'shihunchongqun'],
  741: ['fuhelichang', 'wujinlichang', 'qusuhundun'],
  496: ['kuangbaozhiyi', 'aomanzhiyi', 'mingwangmieshi'],
}
const resonance: Record<Region, string> = {
  grass: 'shengmingtongdao',
  water: 'wangzhexueyi',
  fire: 'fenlingtianqu',
  sand: 'baolihuangquan',
  ground: 'wangzhedizhen',
  ice: 'wangzhelunxian',
  fly: 'lingyikongbu',
}
export function resonancePath(run: Run) {
  return run.path.filter(
    id => !run.sealed.includes(regions[id].beast) && !run.team.some(pet => pet.family === regions[id].beast),
  )
}
export function bossPattern(run: Run, catalog: Roster, num: number, moves: string[], segments: number) {
  const find = (suffix: string) => catalog.pool(num).find(move => move.id.endsWith('skill_' + suffix))?.id
  if (num === 1000) {
    const echoes = resonancePath(run).map(id => resonance[id])
    return [
      ['nishixingzhen', 'qingtianxiuluo', 'huankongshengzhan'],
      ['qingtianxiuluo', 'wangzhexueni', 'jinglingwangzhinu'],
      [...echoes, 'shenglingmieshi', 'nishixingzhen'],
      [...echoes.slice(2), 'huankongshengzhan', 'wangzhexueni', 'jinglingwangzhinu'],
      ['zhenshinikongbo', 'wangzhexueni', 'zhenshinikongbo', 'jinglingwangzhinu', 'qingtianxiuluo'],
    ].map(pattern =>
      pattern.map(suffix => {
        const id = find(suffix)
        if (!id) throw Error(`约瑟技能缺失 ${suffix}`)
        return id
      }),
    )
  }
  const attack = moves.find(id => catalog.skill(id).category !== 'Status' && catalog.skill(id).rage <= 20) ?? moves[0]
  const finishers = moves.filter(id => catalog.skill(id).category === 'Climax')
  return Array.from({ length: segments }, (_, index) => {
    const signature = find(signatures[num]?.[index] ?? '')
    const normal = moves.filter(
      id =>
        catalog.skill(id).category !== 'Climax' &&
        !id.endsWith('skill_shengmingtongdao') &&
        !(num === 17 && run.step < 10 && id === 'skill_zhifanghudun'),
    )
    const phase = [
      ...new Set([
        signature ?? normal[index % normal.length] ?? attack,
        attack,
        ...(index ? finishers : []),
        ...normal,
      ]),
    ]
    if (num === 301 && index === 0) phase.push(...Array(4).fill(attack))
    return phase
  })
}
