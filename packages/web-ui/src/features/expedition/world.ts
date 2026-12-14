import { GameRng } from '@arcadia-eternity/battle/engine'

export const regions = {
  grass: {
    name: '草目氏族',
    land: 'grass',
    beast: 301,
    exits: ['water', 'fire', 'ground'],
    wild: [
      ['异蘑世界', 12],
      ['朽木桥', 45],
      ['荆棘林', 15],
      ['幻影崖', 19],
      ['异蘑小径', 66],
    ],
    spt: [
      ['巨石洞穴', 17],
      ['水仙溪口', 57],
    ],
  },
  water: {
    name: '水脉氏族',
    land: 'water',
    beast: 302,
    exits: ['grass', 'ice', 'fly', 'fire'],
    wild: [
      ['银脉山脊', 42],
      ['残骸通道', 29],
      ['幻彩珊瑚', 73],
      ['漩涡谷地', 27],
      ['幽静珊瑚穴', 141],
    ],
    spt: [['悲伤残骸', 31]],
  },
  fire: {
    name: '火幻氏族',
    land: 'fire',
    beast: 303,
    exits: ['grass', 'water', 'sand', 'ground'],
    wild: [
      ['焰之森', 50],
      ['赤链山脉', 40],
      ['幻空通道', 33],
      ['灰烬之地', 36],
    ],
    spt: [
      ['魅罗门', 38],
      ['魅罗门', 36],
    ],
  },
  sand: {
    name: '沙爪氏族',
    land: 'desert',
    beast: 305,
    exits: ['fire', 'ground', 'fly'],
    wild: [
      ['黄金之路', 69],
      ['三八跑道线（沙）', 114],
      ['黄金之路', 50],
      ['黄金之路', 211],
    ],
    spt: [['海市蜃楼', 82]],
  },
  ground: {
    name: '地月氏族',
    land: 'ground',
    beast: 306,
    exits: ['sand', 'grass', 'ice', 'fire'],
    wild: [
      ['地铁站', 129],
      ['地道之路', 64],
      ['乌黑矿坑', 89],
      ['地下黑市', 112],
      ['地下黑市', 203],
    ],
    spt: [['黑岩旋梯', 80]],
  },
  ice: {
    name: '冰沁氏族',
    land: 'ice',
    beast: 304,
    exits: ['water', 'ground', 'fly'],
    wild: [
      ['冰之谷', 123],
      ['冰沁宫殿', 125],
      ['冰脊山脉', 230],
      ['冰脊山脉', 129],
    ],
    spt: [['冰晶矿场', 127]],
  },
  fly: {
    name: '飞翼氏族',
    land: 'fly',
    beast: 307,
    exits: ['water', 'ice', 'sand'],
    wild: [
      ['时镜之岛', 213],
      ['汲雨之岛', 209],
      ['羽冠之岛', 199],
    ],
    spt: [['遗忘之岛', 157]],
  },
} as const

export type Region = keyof typeof regions
export const origins: Region[] = ['grass', 'water', 'fire']
export const length = 50
export const crossroads = [9, 19, 29, 39]
export const raidWindows = [1, 6, 11, 16, 21, 26, 31, 36, 41]
export const trials = [
  { soul: 739, site: '神风祭台', land: 'wind', allies: [248, 268, 240] },
  { soul: 740, site: '虫林小径', land: 'grass', allies: [201, 203, 414] },
  { soul: 741, site: '超能广场', land: 'universe', allies: [62, 89, 295] },
]
export const souls = trials.map(trial => trial.soul)
export const starters = [3, 6, 9, 62, 93, 98]
export const finale = [1000, 234, 90, 496]
export const spirits: number[] = Object.values(regions).map(region => region.beast)

export interface Journey {
  seed: string
  path: Region[]
  step: number
  raid: boolean
  raids: number
  soul: number
  diversion?: number
  pursuit: number
}

export function draw(run: Journey, key: string) {
  return new GameRng(JSON.stringify([run.seed, run.path, run.step, key]))
}

export function routes(run: Journey, compass: boolean) {
  const exits: readonly Region[] = regions[run.path[run.path.length - 1]].exits
  const open = exits.filter(id => !run.path.includes(id))
  const choices = draw(run, 'route')
    .shuffle(open.length ? open : [...exits])
    .slice(0, compass ? 4 : 2)
  if (run.path.at(-1) === 'fire' && !run.path.includes('fly') && (compass || run.raids > 0)) choices.push('fly')
  return choices
}

export const spt = Object.values(regions).flatMap(region => region.spt.map(pair => Number(pair[1])))
export const guardians = [215, 219, 221, 225]
export const legendary = [...spirits, ...souls, 90, 234, 496]
export function cost(num: number) {
  if (num === 1000) return 10
  if (legendary.includes(num)) return spirits.includes(num) ? 7 : 8
  if (guardians.includes(num) || [349, 252].includes(num)) return 5
  if (spt.includes(num)) return 4
  return starters.includes(num) ? 3 : 2
}

export function hunt(run: Journey) {
  const chapter = Math.floor(run.step / 10)
  const start = chapter * 10
  const chance = draw({ ...run, step: start }, 'footprints')
  const natural = chance.nextInt(0, 999) < 70
  const clue = !natural && chance.nextInt(0, 99) < 18
  const num = chapter === 4 ? run.soul : regions[run.path.at(-1)!].beast
  const task = (
    {
      301: '有队员在战中回复体力',
      302: '出战队员以半血以下存活',
      303: '单场消耗至少 35 怒气',
      304: '出战队员满血获胜',
      305: '打出暴击或克制伤害',
      306: '使用属性技能获胜',
      307: '三回合内取胜',
      739: '三回合内取胜',
      740: '至少两位队员登场',
      741: '使用属性技能获胜',
    } as Record<number, string>
  )[num]
  const step = start + (chapter === 4 ? 4 : 8)
  return { num, step, task, natural, clue, goal: chapter === 4 ? 1 : 2 }
}

export function encounter(run: Journey) {
  const { step } = run
  const region = regions[run.path[run.path.length - 1]]
  const rng = draw(run, 'encounter')
  const chapter = Math.floor(step / 10)
  const wild = draw({ ...run, step: chapter * 10 }, 'wild').shuffle<readonly [string, number]>([...region.wild])
  wild.push(...wild.splice(0, (step % 10) % wild.length))
  const [site, boss] = region.spt[rng.nextInt(0, region.spt.length - 1)]
  const guards = wild.map(pair => pair[1]).filter(num => num !== boss)
  const scene = (
    title: string,
    location: string,
    enemies: number[],
    bg: string,
    music: number,
    rage: number,
    segments = 1,
  ) => ({
    title,
    location,
    enemies,
    background: `bg:${bg}`,
    music: `bgm:BGM_${music}`,
    rage,
    elite: segments > 1,
    segments,
  })
  if (step === 49) return scene('精灵王的试炼', '能源之潮', [1000], 'universe', 1005, 55, 5)
  if (step === 48) return scene('能源之树守护者', '微光湖畔', guardians, 'grass', 1004, 40, 2)
  if (step === 47) return scene('冥王降临', '能源之潮', [496], 'universe', 1005, 45, 3)
  if (step === 46)
    return scene(
      '王之护卫',
      '微光湖畔',
      [90, 234].filter(num => num !== run.diversion),
      'grass',
      1004,
      35,
      2,
    )
  const trace = hunt(run)
  const rare = step === trace.step && (trace.natural || (trace.clue && run.pursuit >= trace.goal))
  if (run.raid && raidWindows.includes(step))
    return scene(
      '萨伦帝国突袭',
      wild[0][0],
      [148, 150, ...guards.slice(0, Math.min(1, chapter))],
      'ingvar',
      1003,
      20 + chapter * 4,
      2,
    )
  if (step >= 40) {
    const trial = trials.find(entry => entry.soul === run.soul)!
    if (rare) return scene('魂兽试炼', trial.site, [trial.soul], trial.land, 1004, 40, 3)
    const order = [...trial.allies]
    order.push(...order.splice(0, step % order.length))
    return scene(
      step === 45 ? '南半球试炼' : '野外遭遇',
      trial.site,
      order.slice(0, step === 45 ? 3 : 1 + (step % 2)),
      trial.land,
      step === 45 ? 1004 : 1002,
      25,
      step === 45 ? 2 : 1,
    )
  }
  if (rare) return scene('灵兽试炼', site, [region.beast], region.land, 1004, 30, 3)
  if (crossroads.includes(step))
    return scene(
      'SPT 挑战',
      site,
      [boss, ...guards.slice(0, Math.max(0, chapter - 1))],
      region.land,
      1004,
      20 + chapter * 5,
      2,
    )
  const elite = step % 10 === 4
  return scene(
    elite ? '精英遭遇' : '野外遭遇',
    wild[0][0],
    wild.slice(0, elite ? 1 : 1 + Number(step >= 12 && step % 2 !== 0) + Number(step === 37)).map(pair => pair[1]),
    region.land,
    elite ? 1003 : 1002,
    20,
    elite ? 2 : 1,
  )
}
