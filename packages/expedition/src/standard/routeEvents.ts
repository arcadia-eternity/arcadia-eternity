import type { EventContext, RoadEvent } from '../world/events'
import { exits, schedule } from '../world/schedule'
import { breaks } from '../world/registry'
import { join, remember } from './growthEvents'
import { pass } from './expeditions'

function canTravel({ camp, current: { run }, region, chapter, world }: EventContext, target: string) {
  return (
    !camp &&
    region === 'water' &&
    chapter < 3 &&
    !run.routeErrand &&
    exits(world, run.seed, run.path!, true).includes(target)
  )
}

const iceMail: RoadEvent = {
  id: 'ice-mail',
  once: 'ice-mail',
  rare: true,
  offer(ctx) {
    if (!canTravel(ctx, 'ice')) return
    const {
      current: { run },
      world,
      chapter,
    } = ctx
    const at = breaks[chapter + 1]
    const level = schedule(world, { ...run, wins: at }, [...run.path!, 'ice'])[0].level
    return {
      title: '冰封的求援信',
      text: '残骸通道里飘来一封结着冰霜的求援信。冰沁氏族正遭到突袭，来信标出了一条航线。',
      options: [
        {
          key: 'rescue',
          label: '留下冰沁航线',
          detail: '下次选区可前往冰沁 · 首战 Lv.' + level,
          apply: c => ({ ...c, run: { ...c.run, routeErrand: { kind: 'ice', chapter: c.run.path!.length } } }),
        },
        pass,
      ],
    }
  },
}

function healOne(c: EventContext['current'], amount: number, member?: string) {
  const target = c.run.team.find(m => m.id === member) ?? c.run.team.find(m => m.hp > 0 && m.hp < 1)
  if (!target) return c
  return {
    ...c,
    run: { ...c.run, team: c.run.team.map(m => (m.id === target.id ? { ...m, hp: Math.min(1, m.hp + amount) } : m)) },
  }
}

const iceArrival: RoadEvent = {
  id: 'ice-mail-arrival',
  once: 'ice-mail-arrival',
  milestone: run => run.routeErrand?.kind === 'ice' && run.wins >= breaks[run.routeErrand.chapter] + 1,
  offer(ctx) {
    const { run } = ctx.current
    if (ctx.camp || run.routeErrand?.kind !== 'ice' || run.wins !== breaks[run.routeErrand.chapter] + 1) return
    const target = run.team.find(m => m.hp > 0 && m.hp < 1)
    return {
      title: '冰沁的求援信',
      text:
        ctx.region === 'ice'
          ? '冰沁氏族已经守住了入口。留在信封里的热源足够让一名队员恢复体力。'
          : '你没有赶上信标指向的航线，向导仍把热源交给了你。',
      options: [
        ...(target
          ? [
              {
                key: target.id,
                label: target.name + ' · 接过热源',
                detail: '恢复 25% 体力',
                apply: (c: typeof ctx.current) => healOne(c, 0.25, target.id),
              },
            ]
          : []),
        pass,
      ],
    }
  },
}

const origin = '草目 · 阿宝的旅行计划'
const traveller: RoadEvent = {
  id: 'traveller',
  once: 'traveller',
  rare: true,
  offer(ctx) {
    if (!canTravel(ctx, 'grass') || !ctx.content.forSpecies('pet_abao')) return
    return {
      title: '阿宝的旅行计划',
      speaker: 'pet_abao',
      text: '阿宝把湿透的图纸摊开，指着水仙溪口。他想去那里找齐制作挂件的材料。',
      options: [
        {
          key: 'travel',
          label: '答应带阿宝去草目',
          detail: '下次选区可去草目 · 到访后可邀请阿宝同行',
          apply: c => ({ ...c, run: { ...c.run, routeErrand: { kind: 'traveller', chapter: c.run.path!.length } } }),
        },
        pass,
      ],
    }
  },
}

const travellerArrival: RoadEvent = {
  id: 'traveller-arrival',
  once: 'traveller-arrival',
  recruits: [{ species: 'pet_abao', source: origin }],
  milestone: run => run.routeErrand?.kind === 'traveller' && run.wins >= breaks[run.routeErrand.chapter] + 1,
  offer(ctx) {
    const {
      current: { run },
      content,
    } = ctx
    if (
      ctx.camp ||
      run.routeErrand?.kind !== 'traveller' ||
      run.wins !== breaks[run.routeErrand.chapter] + 1 ||
      !content.forSpecies('pet_abao')
    )
      return
    if (ctx.region !== 'grass')
      return {
        title: '阿宝的下一站',
        speaker: 'pet_abao',
        text: '阿宝把图纸收进包里，决定搭下一班船去水仙溪口。',
        options: [pass],
      }
    const guest = join(ctx, 'pet_abao', origin, 'join', '邀请阿宝同行')
    return {
      title: '挂件做好了',
      speaker: 'pet_abao',
      text: '阿宝把磨好的石片穿上线。他把挂件递过来，又指了指你的队伍。',
      options: [
        { ...guest, apply: c => remember(guest.apply(c), 'pet_abao', origin) },
        {
          key: 'gift',
          label: '收下挂件',
          detail: '记入阿宝的异闻',
          apply: c => remember(c, 'pet_abao', '水仙溪口 · 阿宝亲手做的挂件'),
        },
      ],
    }
  },
}

export const routeEvents: readonly RoadEvent[] = [iceMail, iceArrival, traveller, travellerArrival]
