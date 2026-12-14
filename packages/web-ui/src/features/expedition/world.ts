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
export const length = 15
export const trials = [
  { soul: 739, site: '神风祭台', land: 'wind', allies: [248, 268, 240] },
  { soul: 740, site: '虫林小径', land: 'grass', allies: [201, 203, 414] },
  { soul: 741, site: '超能广场', land: 'universe', allies: [62, 89, 295] },
]
export const souls = trials.map(trial => trial.soul)
export const starters = [3, 6, 9, 62, 93, 98]
export const finale = [1000, 234, 90, 496]
export const spirits = Object.values(regions).map(region => region.beast)

export interface Journey {
  seed: string
  path: Region[]
  step: number
  raid: boolean
  raids: number
  soul: number
  diversion?: number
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

export function encounter(run: Journey) {
  const { step } = run
  const region = regions[run.path[run.path.length - 1]]
  const rng = draw(run, 'encounter')
  const wild = draw({ ...run, step: step - (step % 3) }, 'encounter').shuffle<readonly [string, number]>([
    ...region.wild,
  ])
  if (step % 3 === 1) wild.push(...wild.splice(0, Math.min(1 + Math.floor(step / 5), wild.length - 1)))
  const [site, boss] = region.spt[rng.nextInt(0, region.spt.length - 1)]
  const chapter = Math.floor(step / 3)
  const guards = wild.map(pair => pair[1]).filter(num => num !== boss)
  const scene = (
    title: string,
    location: string,
    enemies: number[],
    bg: string,
    music: number,
    rage: number,
    elite = false,
  ) => ({ title, location, enemies, background: `bg:${bg}`, music: `bgm:BGM_${music}`, rage, elite })
  if (step === 14)
    return scene(
      '精灵王的试炼',
      '能源之潮',
      finale.filter(num => num !== run.diversion),
      'universe',
      1005,
      55,
      true,
    )
  if (step === 13) return scene('能源之树守护者', '微光湖畔', [215, 219, 221, 225], 'grass', 1004, 40, true)
  if (step === 12) {
    const trial = trials.find(entry => entry.soul === run.soul)!
    return scene(
      '魂兽试炼',
      trial.site,
      [trial.soul, ...rng.shuffle([...trial.allies]).slice(0, 2)],
      trial.land,
      1004,
      35,
      true,
    )
  }
  if (step % 3 === 2)
    return scene(
      'SPT · 灵兽试炼',
      site,
      [boss, ...guards.slice(0, Math.max(0, chapter - 1)), region.beast],
      region.land,
      1004,
      20 + chapter * 5,
      true,
    )
  if (step % 3 === 1 && run.raid)
    return scene(
      '萨伦帝国突袭',
      wild[0][0],
      [148, 150, ...guards.slice(0, Math.min(2, chapter))],
      'ingvar',
      1003,
      30,
      true,
    )
  return scene(
    '野外遭遇',
    wild[0][0],
    wild.slice(0, 1 + Math.floor((step + 1) / 5)).map(pair => pair[1]),
    region.land,
    1002,
    20,
  )
}
