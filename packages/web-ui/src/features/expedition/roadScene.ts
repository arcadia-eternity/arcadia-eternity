import { ELEMENT_MAP } from '@arcadia-eternity/const'
import type { Run } from '@arcadia-eternity/expedition'
const wreckPassage = 'wreck-passage'
const waterBattle = 'water-battle'
const altar = 'altar'
const bazaar = 'bazaar'
const cavern = 'cavern'
const garden = 'garden'
const kitchen = 'kitchen'
const lake = 'lake'
const plaza = 'plaza'
const rift = 'rift'
const spring = 'spring'
const temple = 'temple'
const tide = 'tide'
const track = 'track'
const valley = 'valley'
const chef = 'chef'
const hunter = 'hunter'
const fisher = 'fisher'
const npc = {
  斯坦因: 'npc-106_0',
  克拉克: 'npc-6_0',
  巴蒂: 'npc-10_0',
  巴蒂惊讶: 'npc-10_2',
  多罗: 'npc-11_0',
  多罗生气: 'npc-11_3',
  维拉: 'npc-19_0',
  洛水: 'npc-23_0',
  占卜婆婆: 'npc-27_0',
  麦铁: 'npc-34_0',
  汪总管: 'npc-43_0',
  吉吉: 'npc-45_0',
  周扒皮: 'npc-54_0',
  神爪财团老板: 'npc-56_0',
  六番队长: 'npc-136_0',
  萨伯尔兵团长: 'npc-83_0',
  长腿的稻草人: 'npc-475_0',
  梵拉: 'npc-1032_0',
}
const ray = 'ray'
const seahorse = 'seahorse'
const key = 'key'
const egg = 'egg'
const sand = 'sand'
const wish = 'wish'
const oracle = 'oracle'
const shadow = 'shadow'
const dish = 'dish'

type Objective = NonNullable<Run['contract']>['stages'][number]['objective']
export function objectiveText(
  run: { team: readonly Pick<Run['team'][number], 'name' | 'id'>[] },
  objective?: Objective,
) {
  if (!objective) return
  if (objective.kind === 'protect') return '保护' + (run.team.find(m => m.id === objective.member)?.name ?? '委托对象')
  if (objective.kind === 'elements')
    return '使出' + objective.elements.map(id => ELEMENT_MAP[id]?.name ?? id).join('、') + '系招式'
  return objective.kind === 'limit' ? objective.turns + ' 回合内获胜' : '坚持 ' + objective.turns + ' 回合后撤退'
}

export interface Scenery {
  place?: string
  // Horizontal focal point (percent) when the fullscreen portrait layout crops the map.
  focusX?: number
  actor?: string
  companions?: readonly string[]
  cast?: readonly string[]
  portraits?: Readonly<Record<string, { facing?: 'left' | 'right'; scale?: number }>>
  prop?: string
  species?: string
  backdrop?: string
  mood?: 'storm' | 'gold' | 'dusk'
}
// Map numbers match the original client's map/config files.
const maps = {
  沙漠之鹰: 'map-350',
  实验室: 'map-20',
  游戏室: 'map-80',
  英格瓦要塞: 'map-81',
  碧玉森林: 'map-101',
  权力之帐: 'map-110',
  异蘑世界: 'map-121',
  朽木桥: 'map-122',
  异蘑小径: 'map-123',
  荆棘林: 'map-131',
  小小葵的梦境: 'map-139',
  乌达的梦境: 'map-223',
  荆棘小道: 'map-132',
  深幽沼泽: 'map-133',
  幻影崖: 'map-141',
  巨石洞穴: 'map-142',
  水仙草界: 'map-151',
  水仙溪口: 'map-152',
  水系主城: 'map-160',
  深水之城: 'map-170',
  银脉山脊: 'map-180',
  残骸入口: 'map-191',
  悲伤残骸: 'map-193',
  彩虹珊瑚湾: 'map-201',
  珊瑚路: 'map-202',
  幻彩珊瑚: 'map-203',
  幽静珊瑚穴: 'map-204',
  狂暴漩涡: 'map-213',
  幽静浅滩: 'map-220',
  蛮神战场: 'map-240',
  赤链山脉: 'map-261',
  烈焰峡谷: 'map-262',
  火焰山: 'map-263',
  魅罗门: 'map-270',
  焰之森: 'map-281',
  幻空通道: 'map-291',
  灰烬之地: 'map-301',
  灰烬岔口: 'map-302',
  沙爪氏族主城: 'map-320',
  淘米市场: 'map-330',
  娜钱莱宫殿: 'map-340',
  黄金之路: 'map-360',
  海市蜃楼: 'map-370',
  沙之迷穴: 'map-380',
  双子之门: 'map-420',
  地铁站: 'map-480',
  地道之路: 'map-510',
  乌黑矿坑: 'map-520',
  黑岩旋梯: 'map-530',
  冰之谷: 'map-540',
  冰沁宫殿: 'map-550',
  冰沁神殿: 'map-590',
  冰晶矿场: 'map-610',
  冰脊山脉: 'map-620',
  冰封之轴: 'map-650',
  飞翼氏族主城: 'map-660',
  时镜之岛: 'map-700',
  遗忘之岛: 'map-710',
  飞翼之核: 'map-720',
  羽冠之岛: 'map-730',
  街心花园: 'map-740',
  汲雨之岛: 'map-760',
  空港: 'map-770',
  三八擂台: 'map-780',
  视界原野: 'map-800',
  脉流之瀑: 'map-810',
  风暴悬崖: 'map-890',
  风刃主城: 'map-900',
  神风祭台: 'map-910',
  流离街: 'map-920',
  御风中枢: 'map-930',
  风涡工房: 'map-940',
  瞳魂风库: 'map-951',
  普兰特山麓: 'map-990',
  暗黑骰子星: 'map-1035',
  爪灵兽祭坛: 'map-1190',
  虫林小径: 'map-1200',
  虫穴地牢: 'map-1220',
  翼灵空岛: 'map-1250',
  天空竞技场: 'map-1300',
  灵能通径: 'map-3828',
  超能广场: 'map-3830',
  虫林仙境: 'map-3838',
  能量之源: 'map-3846',
  影月林: 'map-3847',
  暗影主城: 'map-3848',
  影子密室: 'map-3854',
  姜饼城: 'map-8022',
  禁食山脚: 'map-8031',
  旋云之冠: 'map-8501',
  暴食回廊: 'map-80195',
  贪婪回廊: 'map-80196',
  虚弱大厅: 'map-80197',
  狂暴回廊: 'map-80198',
  妒忌回廊: 'map-80199',
  傲慢大厅: 'map-80200',
}

const events = new Map<string, Scenery>([
  ['camp', { place: plaza }],
  ['fire-kiln', { place: maps.烈焰峡谷, mood: 'gold' }],
  ['airdrop', { place: maps.翼灵空岛, species: 'pet_kelipute' }],
  ['yite-trail', { place: maps.乌黑矿坑 }],
  ['imperial-blade', { place: maps.乌黑矿坑, mood: 'gold' }],
  ['imperial-blade-finish', { place: maps.烈焰峡谷, mood: 'gold' }],
  [
    'track-champions',
    { place: track, portraits: { pet_shahuangniao: { facing: 'right' }, pet_juchuimogu: { facing: 'left' } } },
  ],
  ['satan-dawn', { place: rift, prop: shadow }],
  ['quest-leads', { place: maps.水仙溪口, actor: fisher }],
  ['fire-bait', { place: maps.赤链山脉, actor: fisher }],
  ['fire-fishing', { place: maps.赤链山脉, species: 'pet_mika' }],
  [
    'time-traveler-yiluda',
    { place: maps.幻空通道, focusX: 45, portraits: { pet_yida: { scale: 0.56 }, pet_yiluda: { facing: 'right' } } },
  ],
  [
    'phantom-knights',
    { place: maps.时镜之岛, focusX: 32, prop: 'items-400187', portraits: { pet_yida: { scale: 0.56 } } },
  ],
  ['yite-brawl', { place: maps.沙爪氏族主城, focusX: 50, species: 'pet_zhanyite' }],
  ['evolution-limit', { place: maps.实验室, actor: npc.斯坦因 }],
  ['yite-research', { place: maps.实验室, species: 'pet_yite' }],
  ['wooden-bridge', { place: maps.朽木桥, species: 'pet_kadunjiujiu_171' }],
  ['sand-shock', { place: maps.黄金之路, species: 'pet_shayite' }],
  ['tree-keeper', { place: tide, prop: oracle, mood: 'gold' }],
  ['seahorse', { place: maps.水仙草界, actor: npc.维拉, companions: [seahorse] }],
  ['friendship', { place: maps.荆棘林, species: 'pet_daidaokui' }],
  ['friendship-reunion', { place: maps.水仙溪口, species: 'pet_maimaidi' }],
  ['friendship-response', { place: maps.荆棘林, species: 'pet_daidaokui' }],
  ['starlight', { place: garden, mood: 'gold' }],
  ['starlight-bloom', { place: garden, mood: 'gold' }],
  ['post', { place: maps.空港, species: 'pet_anji' }],
  ['postcard', { place: maps.时镜之岛, species: 'pet_anji' }],
  ['determination', { place: lake, species: 'pet_ailixisi' }],
  ['prophecy-fragments', { place: maps.狂暴漩涡, actor: npc.占卜婆婆, prop: oracle }],
  ['prophecy-arrival', { place: altar, prop: oracle }],
  ['ice-mail-arrival', { place: maps.冰脊山脉 }],
  ['traveller-arrival', { place: maps.水仙溪口, species: 'pet_abao' }],
  ['ice-mail', { place: maps.幽静浅滩, actor: npc.多罗生气 }],
  ['traveller', { place: valley, species: 'pet_abao' }],
  ['purgatory-invitation', { place: rift, prop: key, mood: 'dusk' }],
  ['trace-grass', { place: maps.视界原野, actor: npc.长腿的稻草人, mood: 'gold' }],
  ['trace-water', { place: spring, actor: npc.洛水 }],
  ['trace-fire', { place: maps.灰烬岔口, actor: npc.麦铁, mood: 'gold' }],
  ['trace-sand', { place: maps.黄金之路, actor: npc.汪总管 }],
  ['stone-door', { place: maps.沙之迷穴, species: 'pet_shajita', mood: 'gold' }],
  ['trace-ground', { place: maps.地道之路, actor: npc.吉吉 }],
  ['trace-ice', { place: maps.冰沁神殿 }],
  ['trace-fly', { place: maps.飞翼氏族主城, actor: npc.萨伯尔兵团长 }],
  ['trace-wind', { place: maps.流离街 }],
  ['trace-bug', { place: maps.虫林小径 }],
  ['trace-psychic', { place: maps.超能广场, actor: npc.梵拉, mood: 'dusk' }],
  ['trace-shadow', { place: maps.影月林, focusX: 84, mood: 'dusk', prop: shadow }],
  ['kitchen', { place: kitchen, actor: chef, prop: dish }],
  ['false-guardian', { place: maps.朽木桥, actor: npc.多罗, companions: [npc.巴蒂惊讶] }],
  ['sand-bottle', { place: track, focusX: 50, species: 'pet_lulu', prop: sand }],
  ['bottle', { place: valley, species: 'pet_ruike', prop: wish }],
  ['garden', { place: maps.水仙溪口, species: 'pet_bifu' }],
  ['forge', { place: maps.风涡工房, prop: oracle }],
  ['shelter', { place: spring }],
  ['grass-defense', { place: plaza, actor: npc.巴蒂, companions: [npc.多罗], mood: 'storm' }],
  ['water-source', { place: spring, actor: npc.巴蒂惊讶, mood: 'storm' }],
  ['thunder-rescue', { place: maps.时镜之岛, actor: ray, mood: 'storm' }],
  ['invasion', { place: lake, mood: 'dusk', prop: shadow }],
  ['phoenix-fishing', { place: valley, actor: fisher }],
  ['phoenix-kitchen', { place: maps.焰之森, actor: chef, prop: dish }],
  ['ray', { place: maps.时镜之岛, actor: ray, mood: 'storm' }],
  ['thunder-fire', { place: maps.蛮神战场, focusX: 74, mood: 'storm' }],
  ['kaiser', { place: maps.蛮神战场, species: 'pet_kaisa', mood: 'gold' }],
  ['bounty', { place: valley, actor: hunter, prop: egg }],
  ['kirin', { place: lake, actor: hunter, prop: egg }],
  ['ingvar', { place: maps.英格瓦要塞, focusX: 50, actor: npc.六番队长 }],
  ['sand-arena', { place: maps.沙漠之鹰, actor: npc.周扒皮, focusX: 43 }],
  ['bazaar', { place: bazaar, actor: npc.神爪财团老板 }],
  ['melody', { place: altar, prop: oracle, mood: 'gold' }],
])

const backdropByLocation = new Map([
  ...Object.entries(maps),
  ['风刃氏族主城', maps.风刃主城],
  ['暗影氏族主城', maps.暗影主城],
  ['信奉广场', plaza],
  ['异蘑谷', cavern],
  ['水源之心', spring],
  ['地下黑市', bazaar],
  ['目灵祭台', altar],
  ['后花园', garden],
  ['三八跑道线', track],
  ['三八跑道线（沙）', track],
  ['三八跑道线（地）', track],
  ['微光湖畔', lake],
  ['残骸通道', wreckPassage],
  ['漩涡谷地', valley],
  ['能源之潮', tide],
  ['忏悔殿宗', temple],
  ['欲望回廊', rift],
])
const guestSceneryByLocation = new Map<string, Scenery>([
  ['神龙火圈', { backdrop: 'bg:fire' }],
  ['时空裂隙', { place: rift }],
  ['深渊入口', { place: rift }],
  ['农场', { place: maps.普兰特山麓 }],
  ['南瓜灯街', { place: maps.流离街, mood: 'dusk' }],
  ['争霸赛会场', { place: maps.天空竞技场 }],
  ['开学典礼', { place: maps.超能广场 }],
  ['赛场外', { place: maps.三八擂台 }],
  ['新兵营', { place: maps.权力之帐 }],
  ['画室', { place: maps.游戏室 }],
  ['精灵训练营', { place: maps.三八擂台 }],
  ['拜访日', { place: track }],
  ['庆典会场', { place: maps.街心花园, mood: 'dusk' }],
  ['许愿台', { place: altar, mood: 'gold' }],
  ['多茨莫商店', { place: bazaar }],
])

const backdropByRegion = new Map([
  ['grass', garden],
  ['water', waterBattle],
  ['sand', track],
  ['bug', garden],
  ['fire', maps.烈焰峡谷],
  ['wind', maps.风暴悬崖],
  ['fly', maps.时镜之岛],
  ['ground', maps.地道之路],
  ['ice', maps.冰脊山脉],
  ['psychic', maps.超能广场],
  ['shadow', maps.影月林],
])

export function journeyBackdrop(region?: string, location?: string) {
  return (location && backdropByLocation.get(location)) || (region && backdropByRegion.get(region)) || plaza
}

function regionalEventScene(id: string, region?: string): Scenery | undefined {
  if (id === 'visiting-merchant') return { place: journeyBackdrop(region), actor: npc.汪总管 }
  if (id === 'lantern-watch')
    return {
      place: journeyBackdrop(region),
      species: 'pet_yingguangdie',
      focusX: 50,
      portraits: { pet_xiaoxiaoemo: { scale: 0.68 } },
      prop: 'items-601523',
      mood: 'dusk',
    }
  if (!region) return
  if (id === 'imperial-blade' || id === 'imperial-blade-finish')
    return { place: region === 'ground' ? maps.乌黑矿坑 : maps.烈焰峡谷, mood: 'gold' }
  if (id === 'traveller-arrival' && region !== 'grass') return { place: maps.淘米市场, species: 'pet_abao' }
  if (id === 'ice-mail-arrival' && region !== 'ice') return { place: journeyBackdrop(region) }
  if (id === 'thunder-rescue')
    return { place: region === 'bug' ? maps.虫穴地牢 : maps.时镜之岛, actor: ray, mood: 'storm' }
}

const pageActors = new Map([
  ['seahorse/whistle', npc.多罗],
  ['ice-mail/pearl', npc.洛水],
  ['thunder-rescue/wire', npc.巴蒂惊讶],
])

export function eventScene(
  id: string,
  speaker?: string,
  location?: string,
  region?: string,
  page?: string,
  context?: {
    team: readonly Pick<Run['team'][number], 'species' | 'hp'>[]
    visit?: Run['visit']
    wins: number
  },
): Scenery {
  if (id === 'ingvar' && page === 'twins') return { place: maps.双子之门, focusX: 50 }
  const scene =
    regionalEventScene(id, region) ??
    events.get(id) ??
    (region || id === 'guest-stories' || id === 'guest-reply' ? { place: journeyBackdrop(region, location) } : {})
  const place = location ? backdropByLocation.get(location) : undefined
  const guestScenery = id === 'guest-stories' && location ? guestSceneryByLocation.get(location) : undefined
  const art = guestScenery ?? (place ? { ...scene, place, backdrop: undefined } : scene)
  if (id === 'guest-stories' && speaker === 'pet_naiputulong' && location === '脉流之瀑')
    return { ...art, focusX: 35, species: speaker, portraits: { pet_naipu: { scale: 0.54 } } }
  const visit = context?.visit
  if (id === 'yite-brawl' && visit?.id === id && visit.wins === context?.wins && visit.result === 'won')
    return { ...art, prop: 'items-400128' }
  const present = (species: string) => context?.team.some(m => m.species === species && m.hp > 0)
  if (id === 'time-traveler-yiluda' && speaker === 'pet_yida')
    return { ...art, species: speaker, portraits: present(speaker) ? undefined : { pet_yida: { scale: 0.56 } } }
  if (id === 'time-traveler-yiluda' && context && speaker === 'pet_yiluda' && !present(speaker) && !present('pet_yida'))
    return { ...art, species: speaker, prop: npc.克拉克 }
  if (id === 'trace-shadow') {
    const form = 'expedition:pet_kaiyi'
    const partners = ['pet_leiyi', 'pet_kaisa']
    if (!speaker) return present(form) ? { ...art, species: form } : art
    const party = present(form) ? [form] : partners.every(present) ? partners : []
    return { ...art, focusX: 50, species: speaker, cast: [...party, speaker] }
  }
  if (id === 'camp' && page === 'night' && speaker) {
    if (location === '小小葵的梦境') return { ...art, cast: [speaker, 'pet_xiaoxiaokui', 'pet_gusi'] }
    if (location === '乌达的梦境') return { ...art, cast: [speaker, 'pet_wuda', 'pet_hema'] }
  }
  if (id === 'yite-trail' && speaker === 'pet_anyite')
    return {
      ...art,
      place: page === 'diamond' ? maps.地铁站 : maps.乌黑矿坑,
      cast: [page === 'diamond' ? 'pet_yite' : 'pet_pipige', speaker],
    }
  if (id === 'stone-door' && speaker === 'pet_shajita') return { ...art, companions: [npc.吉吉] }
  if (speaker) return { ...art, actor: undefined, companions: undefined, species: speaker }
  const actor = page && pageActors.get(id + '/' + page)
  return actor ? { ...art, actor, species: undefined } : art
}

interface Chronicle {
  omen: Scenery
  finale: Scenery
  anonymous: ReadonlyMap<number, string>
  lines: ReadonlyMap<number, string>
}
const stories = new Map<string, Chronicle>([
  [
    'joseph',
    {
      anonymous: new Map([
        [58, '树影在阶梯上交错。'],
        [59, '星阵在树冠展开。'],
      ]),
      omen: { place: lake, prop: oracle, mood: 'gold' },
      finale: { place: tide, mood: 'gold' },
      lines: new Map([
        [10, '风停了，树梢却响起了第二次心跳。'],
        [20, '枝叶间落下的光点，竟有氏族印记的形状。'],
        [30, '两束光顺着航迹，奔向同一棵树。'],
        [40, '能源之树上，星阵缓缓亮起。'],
        [48, '星光在枝头震颤。树下，一双眼睛正注视着你。'],
        [56, '树冠裂开一线，古老的阶梯浮出云海。'],
        [57, '能源之潮退去，露出了最后一段路。'],
        [58, '四位守护者从树影中走出。'],
        [59, '约瑟抬手，星阵在树冠展开。'],
        [60, '星阵化作点点星光，沿着来路飞回了故乡。'],
      ]),
    },
  ],
  [
    'satan',
    {
      anonymous: new Map([
        [40, '裂隙彼端传来了你的名字。'],
        [58, '忏悔殿宗的大门缓缓开启。'],
        [59, '大门轰然合拢。'],
      ]),
      omen: { place: rift, prop: shadow, mood: 'dusk' },
      finale: { place: temple, mood: 'dusk' },
      lines: new Map([
        [10, '篝火旁，多出了一道没有主人的影子。'],
        [20, '裂隙里传来低语，重复着你发出的每一条命令。'],
        [30, '七道刻痕依次亮起，最后一道迟迟没有熄灭。'],
        [40, '裂隙彼端，冥王撒旦宣读了你的名字。'],
        [48, '七扇门后，只听得见同一双翅膀的振动。'],
        [56, '回廊尽头，月光被染成了紫色。'],
        [57, '墙上的七道刻痕，已有三道化作利爪。'],
        [58, '三名守关者挡住了忏悔殿宗的大门。'],
        [59, '大门轰然合拢。冥王展开了双翼。'],
        [60, '宣判声消失了。营火旁只剩下你们自己的影子。'],
      ]),
    },
  ],
])
// A cue is a projection of committed progress. It never advances the trip,
// consumes a gameplay roll, or reveals a finale before the chapter does.
export function storyCue(id: string, wins: number) {
  const story = stories.get(id)
  const line = story?.lines.get(wins)
  if (!story || !line) return
  return { line, anonymous: story.anonymous.get(wins) ?? line, scene: wins >= 56 ? story.finale : story.omen }
}
