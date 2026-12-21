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
const sleep = 'sleep'
const ray = 'ray'
const seahorse = 'seahorse'
const soldier = 'soldier'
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
  actor?: string
  prop?: string
  species?: string
  backdrop?: string
  mood?: 'storm' | 'gold' | 'dusk'
}
const events = new Map<string, Scenery>([
  ['camp', { place: plaza }],
  ['fire-kiln', { backdrop: 'bg:fire', mood: 'gold' }],
  ['airdrop', { backdrop: 'bg:fly' }],
  ['yite-trail', { backdrop: 'bg:ground' }],
  ['imperial-blade', { backdrop: 'bg:ground', mood: 'gold' }],
  ['imperial-blade-finish', { backdrop: 'bg:fire', mood: 'gold' }],
  ['track-champions', { place: track }],
  ['satan-dawn', { place: rift, prop: shadow }],
  ['quest-leads', { place: spring, actor: fisher }],
  ['fire-bait', { backdrop: 'bg:fire' }],
  ['fire-fishing', { backdrop: 'bg:fire' }],
  ['yite-research', { backdrop: 'bg:laboratory', species: 'pet_yite' }],
  ['wooden-bridge', { place: lake, species: 'pet_kadunjiujiu_171' }],
  ['sand-shock', { place: track, species: 'pet_shayite' }],
  ['tree-keeper', { place: tide, prop: oracle, mood: 'gold' }],
  ['seahorse', { place: spring, actor: seahorse }],
  ['friendship', { backdrop: 'bg:grass', species: 'pet_daidaokui' }],
  ['friendship-response', { backdrop: 'bg:grass', species: 'pet_daidaokui' }],
  ['starlight', { place: garden, mood: 'gold' }],
  ['starlight-bloom', { place: garden, mood: 'gold' }],
  ['post', { backdrop: 'bg:fly', species: 'pet_anji' }],
  ['postcard', { backdrop: 'bg:fly', species: 'pet_anji' }],
  ['determination', { place: lake, species: 'pet_ailixisi' }],
  ['prophecy-fragments', { place: valley, prop: oracle }],
  ['prophecy-arrival', { place: altar, prop: oracle }],
  ['ice-mail-arrival', { backdrop: 'bg:ice' }],
  ['traveller-arrival', { place: spring, species: 'pet_abao' }],
  ['ice-mail', { backdrop: 'bg:ice' }],
  ['traveller', { place: valley, species: 'pet_abao' }],
  ['purgatory-invitation', { place: rift, prop: key, mood: 'dusk' }],
  ['trace-grass', { place: altar, mood: 'gold' }],
  ['trace-water', { place: spring }],
  ['trace-fire', { backdrop: 'bg:fire', mood: 'gold' }],
  ['trace-sand', { place: track }],
  ['stone-door', { place: cavern, species: 'pet_shajita', mood: 'gold' }],
  ['trace-ground', { backdrop: 'bg:ground' }],
  ['trace-ice', { backdrop: 'bg:ice' }],
  ['trace-fly', { backdrop: 'bg:fly' }],
  ['trace-wind', { backdrop: 'bg:wind' }],
  ['trace-bug', { place: garden }],
  ['trace-psychic', { backdrop: 'bg:universe', mood: 'dusk' }],
  ['kitchen', { place: kitchen, actor: chef, prop: dish }],
  ['false-guardian', { place: cavern, actor: sleep }],
  ['sand-bottle', { place: track, species: 'pet_luboli', prop: sand }],
  ['bottle', { place: valley, species: 'pet_ruike', prop: wish }],
  ['garden', { place: garden, species: 'pet_bifu' }],
  ['forge', { backdrop: 'bg:laboratory', prop: oracle }],
  ['shelter', { place: spring }],
  ['grass-defense', { place: plaza, actor: sleep, mood: 'storm' }],
  ['water-source', { place: spring, mood: 'storm' }],
  ['thunder-rescue', { place: lake, actor: ray, mood: 'storm' }],
  ['invasion', { place: lake, mood: 'dusk', prop: shadow }],
  ['phoenix-fishing', { place: valley, actor: fisher }],
  ['phoenix-kitchen', { place: kitchen, actor: chef, prop: dish }],
  ['ray', { place: lake, actor: ray, mood: 'storm' }],
  ['kaiser', { backdrop: 'bg:fire', species: 'pet_kaisa', mood: 'gold' }],
  ['bounty', { place: valley, actor: hunter, prop: egg }],
  ['kirin', { place: lake, actor: hunter, prop: egg }],
  ['ingvar', { backdrop: 'bg:ingvar', actor: soldier }],
  ['bazaar', { place: bazaar }],
  ['melody', { place: altar, prop: oracle, mood: 'gold' }],
])

const backdropByLocation = new Map([
  ['微光湖畔', lake],
  ['残骸通道', wreckPassage],
  ['漩涡谷地', valley],
  ['能源之潮', tide],
  ['忏悔殿宗', temple],
  ['欲望回廊', rift],
])
const guestSceneryByLocation = new Map<string, Scenery>([
  ['实验室', { backdrop: 'bg:laboratory' }],
  ['荆棘小道', { place: garden, mood: 'dusk' }],
  ['荆棘林', { place: garden, mood: 'dusk' }],
  ['脉流之瀑', { place: waterBattle }],
  ['幻彩珊瑚', { backdrop: 'bg:water' }],
  ['珊瑚路', { backdrop: 'bg:water' }],
  ['赤链山脉', { backdrop: 'bg:fire' }],
  ['火焰山', { backdrop: 'bg:fire' }],
  ['神龙火圈', { backdrop: 'bg:fire' }],
  ['冰脊山脉', { backdrop: 'bg:ice' }],
  ['姜饼城', { backdrop: 'bg:ice' }],
  ['空港', { backdrop: 'bg:fly' }],
  ['飞翼氏族主城', { backdrop: 'bg:fly' }],
  ['旋云之冠', { backdrop: 'bg:wind' }],
  ['天空竞技场', { backdrop: 'bg:fly' }],
  ['时空裂隙', { place: rift }],
  ['深渊入口', { place: rift }],
  ['影月林', { place: garden, mood: 'dusk' }],
  ['后花园', { place: garden }],
  ['农场', { place: garden }],
  ['多茨莫商店', { place: bazaar }],
  ['水系主城', { place: plaza }],
])

const backdropByRegion = new Map([
  ['grass', garden],
  ['water', waterBattle],
  ['sand', track],
  ['fire', cavern],
  ['bug', garden],
  ['wind', valley],
])

export function journeyBackdrop(region?: string, location?: string) {
  return (location && backdropByLocation.get(location)) || (region && backdropByRegion.get(region)) || plaza
}

export function eventDialogue(id: string, arrival: boolean): readonly string[] | undefined {
  if (id === 'invasion')
    return arrival ? ['它往树根下去了。追过去的话，留神那些影钩。'] : ['那些倒钩是从影子里长出来的。别让它们碰到湖水。']
  if (id === 'traveller') return ['先去水仙溪口吧。我还差一块能刻字的石片。']
}

export function eventScene(id: string, speaker?: string, location?: string, region?: string): Scenery {
  const scene = events.get(id) ?? (region || id === 'guest-stories' ? { place: journeyBackdrop(region, location) } : {})
  const place = location ? backdropByLocation.get(location) : undefined
  const guestScenery = id === 'guest-stories' && location ? guestSceneryByLocation.get(location) : undefined
  const art = guestScenery ?? (place ? { ...scene, place, backdrop: undefined } : scene)
  return speaker ? { ...art, actor: undefined, species: speaker } : art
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
        [59, '两枚王魄归位。'],
      ]),
      omen: { place: lake, prop: oracle, mood: 'gold' },
      finale: { place: tide, mood: 'gold' },
      lines: new Map([
        [10, '风停了，树梢却响起了第二次心跳。'],
        [20, '枝叶间落下的光点，竟有氏族印记的形状。'],
        [30, '两束光顺着航迹，奔向同一棵树。'],
        [40, '能源之树上，两枚王魄同时苏醒。'],
        [48, '王魄在枝头震颤。树下，一双眼睛正注视着你。'],
        [56, '树冠裂开一线，古老的阶梯浮出云海。'],
        [57, '能源之潮退去，露出了最后一段路。'],
        [58, '四位守护者从树影中走出。'],
        [59, '约瑟抬手，两枚王魄归位。'],
        [60, '王魄化作点点星光，沿着来路飞回了故乡。'],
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
